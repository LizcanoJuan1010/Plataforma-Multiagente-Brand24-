"use client";

import { useState, useRef, useCallback } from "react";
import type {
  ChatMessage,
  FileAttachment,
  ToolExecution,
  ToolStartPayload,
  ToolResultPayload,
} from "@/types/paloma-os";
import { getSSEBaseUrl } from "@/lib/sseUrl";

interface UseSSEChatOptions {
  agentId: string;
  historyLimit?: number;
}

export function useSSEChat({ agentId, historyLimit = 20 }: UseSSEChatOptions) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [thinkingText, setThinkingText] = useState("");
  const [toolPipeline, setToolPipeline] = useState<ToolExecution[]>([]);

  const messagesRef = useRef<ChatMessage[]>([]);
  const contentRef = useRef("");
  const toolsRef = useRef<ToolExecution[]>([]);
  const rafRef = useRef<number | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  const flushContent = useCallback(() => {
    const msgs = [...messagesRef.current];
    const last = msgs[msgs.length - 1];
    if (last && last.role === "assistant") {
      msgs[msgs.length - 1] = {
        ...last,
        content: contentRef.current,
        tools: [...toolsRef.current],
      };
      messagesRef.current = msgs;
      setMessages(msgs);
    }
    rafRef.current = null;
  }, []);

  const scheduleFlush = useCallback(() => {
    if (!rafRef.current) {
      rafRef.current = requestAnimationFrame(flushContent);
    }
  }, [flushContent]);

  const sendMessage = useCallback(
    (text: string, fileIds: string[] = [], fileAttachments: FileAttachment[] = []) => {
      if (!text.trim() || !agentId || isStreaming) return;

      // Close any existing stream
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }

      // Add user message
      const userMsg: ChatMessage = {
        role: "user",
        content: text,
        files: fileAttachments.length > 0 ? fileAttachments : undefined,
      };
      const assistantMsg: ChatMessage = { role: "assistant", content: "", tools: [] };
      const newMessages = [...messagesRef.current, userMsg, assistantMsg];
      messagesRef.current = newMessages;
      contentRef.current = "";
      toolsRef.current = [];
      setMessages(newMessages);
      setIsStreaming(true);
      setThinkingText("");
      setToolPipeline([]);

      // Build history, truncated to fit URL limits (~8KB max for EventSource GET)
      const MAX_HISTORY_CHARS = 4000;
      const rawHistory = messagesRef.current
        .slice(0, -2)
        .slice(-historyLimit)
        .map((m) => ({ role: m.role, content: m.content || "" }));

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
        agent_id: agentId,
        message: text,
        history: JSON.stringify(history),
      });
      if (fileIds.length > 0) {
        params.set("file_ids", JSON.stringify(fileIds));
      }

      const es = new EventSource(`${getSSEBaseUrl()}/api/chat/stream?${params}`);
      eventSourceRef.current = es;

      es.addEventListener("thinking", (e) => {
        const raw = (e as MessageEvent).data;
        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed.message === "string") {
            setThinkingText(parsed.message);
          } else {
            setThinkingText(raw);
          }
        } catch {
          setThinkingText(raw);
        }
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
        toolsRef.current = [...toolsRef.current, tool];
        setToolPipeline([...toolsRef.current]);
        setThinkingText("");
        scheduleFlush();
      });

      es.addEventListener("tool_result", (e) => {
        const data: ToolResultPayload = JSON.parse((e as MessageEvent).data);
        toolsRef.current = toolsRef.current.map((t) =>
          (data.call_id && t.call_id === data.call_id) ||
          (!data.call_id && t.name === data.name && t.status === "running")
            ? { ...t, status: "done" as const, preview: data.preview, chars: data.chars }
            : t
        );
        setToolPipeline([...toolsRef.current]);
        scheduleFlush();
      });

      es.addEventListener("token", (e) => {
        contentRef.current += (e as MessageEvent).data;
        setThinkingText("");
        scheduleFlush();
      });

      es.addEventListener("quality_refined", (e) => {
        contentRef.current = (e as MessageEvent).data;
        setThinkingText("");
        scheduleFlush();
      });

      es.addEventListener("done", () => {
        es.close();
        eventSourceRef.current = null;
        // Final flush
        if (rafRef.current) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        flushContent();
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
        if (!contentRef.current) {
          contentRef.current =
            "Error: no se pudo conectar con el agente. Verifica tu configuracion.";
        }
        flushContent();
        setIsStreaming(false);
        setThinkingText("");
      };
    },
    [agentId, isStreaming, historyLimit, flushContent, scheduleFlush]
  );

  const clearMessages = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    messagesRef.current = [];
    contentRef.current = "";
    toolsRef.current = [];
    setMessages([]);
    setIsStreaming(false);
    setThinkingText("");
    setToolPipeline([]);
  }, []);

  return {
    messages,
    isStreaming,
    thinkingText,
    toolPipeline,
    sendMessage,
    clearMessages,
    setMessages: (msgs: ChatMessage[]) => {
      messagesRef.current = msgs;
      setMessages(msgs);
    },
  };
}
