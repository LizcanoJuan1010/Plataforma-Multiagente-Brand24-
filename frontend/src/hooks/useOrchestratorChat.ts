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
// Generic filter interface — supports both ChatPlusMenu and profile-based filters
interface GenericFilters {
  agentDivisions?: string[];
  knowledgeBases?: string[];
  roles?: string[];
  ragCategories?: string[];
  generation?: string[];
}
import { getSSEBaseUrl } from "@/lib/sseUrl";

interface UseOrchestratorChatOptions {
  historyLimit?: number;
  endpoint?: string;
  userId?: string;
}

export interface ThinkingState {
  message: string;
  type: "classifying" | "tool_calling" | "generating" | "general";
  round?: number;
  maxRounds?: number;
}

export function useOrchestratorChat({ historyLimit = 20, endpoint = "/api/chat/orchestrator/stream", userId }: UseOrchestratorChatOptions = {}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [thinkingText, setThinkingText] = useState("");
  const [thinkingState, setThinkingState] = useState<ThinkingState | null>(null);
  const [agentSteps, setAgentSteps] = useState<AgentStep[]>([]);
  const [activeStepIndex, setActiveStepIndex] = useState(-1);
  const [orchestrationStartTime, setOrchestrationStartTime] = useState<number | null>(null);

  const messagesRef = useRef<ChatMessage[]>([]);
  const stepsRef = useRef<AgentStep[]>([]);
  const activeIdxRef = useRef(-1);
  const rafRef = useRef<number | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const thinkingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tokenLoggedRef = useRef(false);

  const clearThinking = useCallback(() => {
    setThinkingText("");
    setThinkingState(null);
    if (thinkingTimeoutRef.current) {
      clearTimeout(thinkingTimeoutRef.current);
      thinkingTimeoutRef.current = null;
    }
  }, []);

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
      rafRef.current = requestAnimationFrame(() => {
        flushState();
        // Schedule another flush to keep UI updating while tokens arrive
        rafRef.current = null;
      });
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
    async (text: string, fileIds: string[] = [], fileAttachments: FileAttachment[] = [], filters?: GenericFilters) => {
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
      setThinkingText("Analizando tu mensaje...");
      setThinkingState({ message: "Analizando tu mensaje...", type: "classifying" });
      setAgentSteps([]);
      setActiveStepIndex(-1);
      setOrchestrationStartTime(null);
      tokenLoggedRef.current = false;

      // Truncate history to fit URL limits (~8KB max for EventSource GET)
      const MAX_HISTORY_CHARS = 4000;
      const rawHistory = messagesRef.current
        .slice(0, -2)
        .slice(-historyLimit)
        .map((m) => ({ role: m.role, content: m.content || "" }));

      // Keep most recent messages, truncate oldest to fit budget
      let totalChars = 0;
      const history: { role: string; content: string }[] = [];
      for (let i = rawHistory.length - 1; i >= 0; i--) {
        const msg = rawHistory[i];
        const len = msg.content.length;
        if (totalChars + len > MAX_HISTORY_CHARS) {
          const remaining = MAX_HISTORY_CHARS - totalChars;
          if (remaining > 200) {
            history.unshift({ role: msg.role, content: msg.content.slice(0, remaining) + "..." });
          }
          break;
        }
        history.unshift(msg);
        totalChars += len;
      }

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

      // Timezone (sync, sin bloqueo)
      params.set("tz", Intl.DateTimeFormat().resolvedOptions().timeZone);

      // Filtros de agentes, base de conocimiento, roles y RAG
      if (filters) {
        if (filters.agentDivisions?.length) params.set("agent_divisions", JSON.stringify(filters.agentDivisions));
        if (filters.knowledgeBases?.length) params.set("kb_filter", JSON.stringify(filters.knowledgeBases));
        if (filters.roles?.length) params.set("roles_context", JSON.stringify(filters.roles));
        if (filters.ragCategories?.length) params.set("rag_categories", JSON.stringify(filters.ragCategories));
        if (filters.generation?.length) params.set("generation_caps", JSON.stringify(filters.generation));
      }

      // Abrir SSE inmediatamente sin esperar geolocation
      const es = new EventSource(
        `${getSSEBaseUrl()}${endpoint}?${params}`
      );
      eventSourceRef.current = es;

      // Geolocation en background (no bloquea el streaming)
      if ("geolocation" in navigator) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            // Se usará en el próximo mensaje
          },
          () => { /* denied */ },
          { timeout: 3000, maximumAge: 300000 }
        );
      }

      es.onopen = () => {
        console.log("[SSE] Connection opened");
      };

      es.addEventListener("thinking", (e) => {
        const raw = (e as MessageEvent).data;

        // Parse structured thinking data (new format) or plain text (legacy)
        let message = raw;
        let type: ThinkingState["type"] = "general";
        let round: number | undefined;
        let maxRounds: number | undefined;

        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed.message === "string") {
            message = parsed.message;
            type = parsed.type || "general";
            round = parsed.round;
            maxRounds = parsed.max_rounds;
          }
        } catch {
          // Legacy plain text format — use as-is
        }

        setThinkingText(message);
        setThinkingState({ message, type, round, maxRounds });

        // Auto-cleanup: if no token arrives within 30s, clear thinking
        if (thinkingTimeoutRef.current) clearTimeout(thinkingTimeoutRef.current);
        thinkingTimeoutRef.current = setTimeout(() => {
          setThinkingText("");
          setThinkingState(null);
        }, 30000);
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
        setOrchestrationStartTime(Date.now());
        clearThinking();
        flushState();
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
          flushState();
        }
        clearThinking();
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
          call_id: data.call_id,
        };
        updateActiveStep((step) => ({
          ...step,
          tools: [...step.tools, tool],
        }));
        clearThinking();
      });

      es.addEventListener("tool_result", (e) => {
        const data: ToolResultPayload = JSON.parse((e as MessageEvent).data);
        updateActiveStep((step) => ({
          ...step,
          tools: step.tools.map((t) =>
            // Match by call_id if available, fallback to name+status
            (data.call_id && t.call_id === data.call_id) ||
            (!data.call_id && t.name === data.name && t.status === "running")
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

      let tokenCount = 0;
      es.addEventListener("token", (e) => {
        const token = (e as MessageEvent).data;
        tokenCount++;
        const idx = activeIdxRef.current;
        if (idx >= 0 && idx < stepsRef.current.length) {
          const steps = [...stepsRef.current];
          steps[idx] = {
            ...steps[idx],
            response: steps[idx].response + token,
          };
          stepsRef.current = steps;
        }
        // Always clear thinking when tokens arrive
        clearThinking();
        // Flush every few tokens to show progressive rendering
        if (tokenCount % 3 === 0 || tokenCount <= 5) {
          flushState();
        } else {
          scheduleFlush();
        }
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

      es.addEventListener("quality_refined", (e) => {
        const improved = (e as MessageEvent).data;
        const idx = activeIdxRef.current;
        if (idx >= 0 && idx < stepsRef.current.length) {
          const steps = [...stepsRef.current];
          steps[idx] = {
            ...steps[idx],
            response: improved,
          };
          stepsRef.current = steps;
        }
        scheduleFlush();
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
        clearThinking();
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
        clearThinking();
      };
    },
    [isStreaming, historyLimit, endpoint, userId, flushState, scheduleFlush, updateActiveStep, clearThinking]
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
    setThinkingState(null);
    setAgentSteps([]);
    setActiveStepIndex(-1);
    setOrchestrationStartTime(null);
    if (thinkingTimeoutRef.current) {
      clearTimeout(thinkingTimeoutRef.current);
      thinkingTimeoutRef.current = null;
    }
  }, []);

  const setMessagesExternal = useCallback((msgs: ChatMessage[]) => {
    messagesRef.current = msgs;
    setMessages(msgs);
    // Also restore agent steps from the last assistant message
    const lastAssistant = [...msgs].reverse().find((m) => m.role === "assistant");
    if (lastAssistant?.agentSteps) {
      stepsRef.current = lastAssistant.agentSteps;
      setAgentSteps(lastAssistant.agentSteps);
    }
  }, []);

  return {
    messages,
    isStreaming,
    thinkingText,
    thinkingState,
    agentSteps,
    activeStepIndex,
    orchestrationStartTime,
    sendMessage,
    clearMessages,
    setMessages: setMessagesExternal,
  };
}
