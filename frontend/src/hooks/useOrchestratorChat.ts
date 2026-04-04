"use client";

import { useState, useRef, useCallback } from "react";
import type {
  ChatMessage,
  AgentStep,
  ToolExecution,
  ToolStartPayload,
  ToolResultPayload,
  PlanPayload,
  AgentActivatedPayload,
  AgentCompletedPayload,
  FileAttachment,
} from "@/types/paloma-os";
import { getSSEBaseUrl } from "@/lib/sseUrl";

interface UseOrchestratorChatOptions {
  historyLimit?: number;
  endpoint?: string;
  userId?: string;
}

export function useOrchestratorChat({ historyLimit = 20, endpoint = "/api/chat/orchestrator/stream", userId }: UseOrchestratorChatOptions = {}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [thinkingText, setThinkingText] = useState("");
  const [agentSteps, setAgentSteps] = useState<AgentStep[]>([]);
  const [activeStepIndex, setActiveStepIndex] = useState(-1);

  const messagesRef = useRef<ChatMessage[]>([]);
  const stepsRef = useRef<AgentStep[]>([]);
  const activeIdxRef = useRef(-1);
  const rafRef = useRef<number | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  const flushState = useCallback(() => {
    const steps = [...stepsRef.current];
    setAgentSteps(steps);
    setActiveStepIndex(activeIdxRef.current);

    // Update last assistant message with current steps
    const msgs = [...messagesRef.current];
    const last = msgs[msgs.length - 1];
    if (last && last.role === "assistant") {
      // Combine all step responses into content
      const combinedContent = steps
        .filter((s) => s.response)
        .map((s) => s.response)
        .join("\n\n");
      msgs[msgs.length - 1] = {
        ...last,
        content: combinedContent,
        agentSteps: steps,
      };
      messagesRef.current = msgs;
      setMessages(msgs);
    }
    rafRef.current = null;
  }, []);

  const scheduleFlush = useCallback(() => {
    if (!rafRef.current) {
      rafRef.current = requestAnimationFrame(flushState);
    }
  }, [flushState]);

  const updateActiveStep = useCallback(
    (updater: (step: AgentStep) => AgentStep) => {
      const idx = activeIdxRef.current;
      if (idx < 0 || idx >= stepsRef.current.length) return;
      const steps = [...stepsRef.current];
      steps[idx] = updater(steps[idx]);
      stepsRef.current = steps;
      scheduleFlush();
    },
    [scheduleFlush]
  );

  const sendMessage = useCallback(
    async (text: string, fileIds: string[] = [], fileAttachments: FileAttachment[] = []) => {
      if (!text.trim() || isStreaming) return;

      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }

      const userMsg: ChatMessage = {
        role: "user",
        content: text,
        files: fileAttachments.length > 0 ? fileAttachments : undefined,
      };
      const assistantMsg: ChatMessage = {
        role: "assistant",
        content: "",
        agentSteps: [],
      };
      const newMessages = [...messagesRef.current, userMsg, assistantMsg];
      messagesRef.current = newMessages;
      stepsRef.current = [];
      activeIdxRef.current = -1;
      setMessages(newMessages);
      setIsStreaming(true);
      setThinkingText("");
      setAgentSteps([]);
      setActiveStepIndex(-1);

      const history = messagesRef.current
        .slice(0, -2)
        .slice(-historyLimit)
        .map((m) => ({ role: m.role, content: m.content }));

      const params = new URLSearchParams({
        message: text,
        history: JSON.stringify(history),
      });
      if (userId) {
        params.set("user_id", userId);
      }
      if (fileIds.length > 0) {
        params.set("file_ids", JSON.stringify(fileIds));
      }

      // Inject device geolocation + timezone if available
      if ("geolocation" in navigator) {
        try {
          const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
            navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 3000, maximumAge: 300000 })
          );
          params.set("lat", pos.coords.latitude.toFixed(4));
          params.set("lng", pos.coords.longitude.toFixed(4));
        } catch { /* geolocation denied or timed out — continue without */ }
      }
      params.set("tz", Intl.DateTimeFormat().resolvedOptions().timeZone);

      const es = new EventSource(
        `${getSSEBaseUrl()}${endpoint}?${params}`
      );
      eventSourceRef.current = es;

      es.addEventListener("thinking", (e) => {
        setThinkingText((e as MessageEvent).data);
      });

      es.addEventListener("plan", (e) => {
        const planData: PlanPayload[] = JSON.parse((e as MessageEvent).data);
        const steps: AgentStep[] = planData.map((p) => ({
          agent_id: p.agent_id,
          agent_name: p.agent_name,
          agent_color: p.agent_color,
          agent_emoji: p.agent_emoji,
          task: p.task,
          status: "pending",
          tools: [],
          response: "",
        }));
        stepsRef.current = steps;
        setAgentSteps(steps);
        setThinkingText("");
      });

      es.addEventListener("agent_activated", (e) => {
        const data: AgentActivatedPayload = JSON.parse(
          (e as MessageEvent).data
        );
        const idx = stepsRef.current.findIndex(
          (s) => s.agent_id === data.agent_id && s.status === "pending"
        );
        if (idx >= 0) {
          const steps = [...stepsRef.current];
          steps[idx] = { ...steps[idx], status: "active" };
          stepsRef.current = steps;
          activeIdxRef.current = idx;
          setAgentSteps(steps);
          setActiveStepIndex(idx);
        }
        setThinkingText("");
      });

      es.addEventListener("tool_start", (e) => {
        const data: ToolStartPayload = JSON.parse((e as MessageEvent).data);
        const tool: ToolExecution = {
          name: data.name,
          label: data.label,
          args: data.args,
          status: "running",
          preview: "",
          chars: 0,
        };
        updateActiveStep((step) => ({
          ...step,
          tools: [...step.tools, tool],
        }));
        setThinkingText("");
      });

      es.addEventListener("tool_result", (e) => {
        const data: ToolResultPayload = JSON.parse((e as MessageEvent).data);
        updateActiveStep((step) => ({
          ...step,
          tools: step.tools.map((t) =>
            t.name === data.name && t.status === "running"
              ? {
                  ...t,
                  status: "done" as const,
                  preview: data.preview,
                  chars: data.chars,
                }
              : t
          ),
        }));
      });

      es.addEventListener("token", (e) => {
        const token = (e as MessageEvent).data;
        const idx = activeIdxRef.current;
        if (idx >= 0 && idx < stepsRef.current.length) {
          const steps = [...stepsRef.current];
          steps[idx] = {
            ...steps[idx],
            response: steps[idx].response + token,
          };
          stepsRef.current = steps;
        }
        setThinkingText("");
        scheduleFlush();
      });

      es.addEventListener("agent_completed", (e) => {
        const data: AgentCompletedPayload = JSON.parse(
          (e as MessageEvent).data
        );
        const idx = stepsRef.current.findIndex(
          (s) => s.agent_id === data.agent_id && s.status === "active"
        );
        if (idx >= 0) {
          const steps = [...stepsRef.current];
          steps[idx] = { ...steps[idx], status: "completed" };
          stepsRef.current = steps;
          scheduleFlush();
        }
      });

      es.addEventListener("done", () => {
        es.close();
        eventSourceRef.current = null;
        if (rafRef.current) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        // Mark all remaining active steps as completed
        const steps = stepsRef.current.map((s) =>
          s.status === "active" ? { ...s, status: "completed" as const } : s
        );
        stepsRef.current = steps;
        flushState();
        setIsStreaming(false);
        setThinkingText("");
      });

      es.onerror = () => {
        es.close();
        eventSourceRef.current = null;
        if (rafRef.current) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        // If no steps have responses, add error to a fallback step
        if (stepsRef.current.length === 0) {
          stepsRef.current = [
            {
              agent_id: "error",
              agent_name: "Error",
              agent_color: "#EF4444",
              agent_emoji: "\u26A0\uFE0F",
              task: "",
              status: "completed",
              tools: [],
              response:
                "Error: no se pudo conectar con el orquestador. Verifica tu configuracion.",
            },
          ];
        }
        flushState();
        setIsStreaming(false);
        setThinkingText("");
      };
    },
    [isStreaming, historyLimit, endpoint, userId, flushState, scheduleFlush, updateActiveStep]
  );

  const clearMessages = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    messagesRef.current = [];
    stepsRef.current = [];
    activeIdxRef.current = -1;
    setMessages([]);
    setIsStreaming(false);
    setThinkingText("");
    setAgentSteps([]);
    setActiveStepIndex(-1);
  }, []);

  return {
    messages,
    isStreaming,
    thinkingText,
    agentSteps,
    activeStepIndex,
    sendMessage,
    clearMessages,
  };
}
