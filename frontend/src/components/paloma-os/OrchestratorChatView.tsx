"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Send, Zap, Clock, Plus } from "lucide-react";
import { MarkdownRenderer } from "./MarkdownRenderer";
import type { AgentStep, ToolExecution, ChatMessage as ChatMessageType } from "@/types/paloma-os";
import { useOrchestratorChat } from "@/hooks/useOrchestratorChat";
import { useFileUpload } from "@/hooks/useFileUpload";
import { ThinkingIndicator } from "./ThinkingIndicator";
import { PlanProgressBar } from "./PlanProgressBar";
import { HistoryPanel } from "./HistoryPanel";
import { GeneratedFileAttachment } from "./GeneratedFileAttachment";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import {
  FilePreviewList,
  DropZone,
  MessageFileChips,
} from "./FileAttachment";
import { ChatPlusMenu, getDefaultFilters, hasActiveFilters, DIVISIONS, KNOWLEDGE_BASES } from "./ChatPlusMenu";
import type { ChatFilters } from "./ChatPlusMenu";

// ─── Tool Icons (from ToolPipeline.tsx) ───

const TOOL_ICONS: Record<string, string> = {
  web_search: "M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z",
  read_file: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
  google_trends: "M3 17l6-6 4 4 8-8M17 7h4v4",
  google_trends_related: "M7 7h10v10M7 17L17 7M3 21l4-4",
  google_trending: "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z",
  generate_chart: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
  save_memory: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2",
  search_news: "M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2",
  analyze_actor: "M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z",
  create_alert: "M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9",
  social_search: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z",
  social_get_stats: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
  create_draft_post: "M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z",
  get_content_calendar: "M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z",
  create_video_brief: "M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z",
  get_weekly_plan: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01",
  firecrawl_scrape: "M12 21a9.004 9.004 0 008.716-6.747M12 21a9.004 9.004 0 01-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 017.843 4.582M12 3a8.997 8.997 0 00-7.843 4.582",
  firecrawl_search: "M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z",
  firecrawl_extract: "M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4",
  search_contracts: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
  detect_anomalies: "M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z",
  search_legal_sources: "M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3",
  get_strategy_directives: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2",
  publish_strategy: "M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12",
};

const DEFAULT_TOOL_ICON = "M13 10V3L4 14h7v7l9-11h-7z";

// ─── Animated Tool Item ───

function AnimatedToolItem({ tool, index }: { tool: ToolExecution; index: number }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), index * 80);
    return () => clearTimeout(timer);
  }, [index]);

  return (
    <div
      className={`flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs transition-all duration-300 ${
        visible ? "opacity-100 translate-x-0" : "opacity-0 -translate-x-3"
      } ${
        tool.status === "running"
          ? "bg-cyan-500/5 border border-cyan-500/20"
          : "bg-green-500/5 border border-green-500/15"
      }`}
    >
      <div className="shrink-0">
        {tool.status === "running" ? (
          <div className="w-3.5 h-3.5 border-[1.5px] border-cyan-400 border-t-transparent rounded-full animate-spin" />
        ) : (
          <svg className="w-3.5 h-3.5 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
        )}
      </div>
      <svg className="w-3 h-3 text-slate-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d={TOOL_ICONS[tool.name] || DEFAULT_TOOL_ICON} />
      </svg>
      <span className="font-medium text-slate-300">{tool.label}</span>
      {tool.status === "done" && tool.chars > 0 && (
        <span className="text-slate-600 ml-auto">{tool.chars.toLocaleString()} chars</span>
      )}
    </div>
  );
}

// ─── Agent Pipeline Card ───

function AgentPipelineCard({
  step,
  isLast,
  isStreaming,
  userId,
}: {
  step: AgentStep;
  isLast: boolean;
  isStreaming: boolean;
  userId: string;
}) {
  const [visible, setVisible] = useState(false);
  const showCursor = step.status === "active" && isStreaming;

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 100);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div
      className={`transition-all duration-500 ease-out ${
        visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"
      }`}
    >
      <div
        className="rounded-xl border overflow-hidden min-w-0"
        style={{
          borderColor: `${step.agent_color}30`,
          backgroundColor: `${step.agent_color}08`,
        }}
      >
        {/* Agent Header */}
        <div
          className="flex items-center gap-3 px-4 py-3 border-b"
          style={{ borderColor: `${step.agent_color}20` }}
        >
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center text-lg shrink-0"
            style={{ backgroundColor: `${step.agent_color}20` }}
          >
            {step.agent_emoji}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-white">{step.agent_name}</span>
              {step.status === "active" && (
                <span
                  className="w-2 h-2 rounded-full animate-pulse"
                  style={{ backgroundColor: step.agent_color }}
                />
              )}
              {step.status === "completed" && (
                <svg className="w-4 h-4 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              )}
              {step.status === "pending" && (
                <span className="text-[10px] text-slate-500 font-medium px-1.5 py-0.5 rounded bg-slate-800">
                  en espera
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 truncate">{step.task}</p>
          </div>
        </div>

        {/* Tools */}
        {step.tools.length > 0 && (
          <div className="px-4 py-2 space-y-1.5">
            {step.tools.map((tool, i) => (
              <AnimatedToolItem key={`${tool.name}-${i}`} tool={tool} index={i} />
            ))}
          </div>
        )}

        {/* Response */}
        {step.response && (
          <div className="px-4 py-3 border-t min-w-0 overflow-hidden" style={{ borderColor: `${step.agent_color}15` }}>
            {!isLast && step.status === "completed" ? (
              <CollapsibleResponse
                response={step.response}
                agentColor={step.agent_color}
                agentName={step.agent_name}
                agentEmoji={step.agent_emoji}
                tools={step.tools}
              />
            ) : (
              <div className="chat-prose chat-message-content min-w-0 overflow-hidden">
                <MarkdownRenderer>{step.response}</MarkdownRenderer>
                {showCursor && <TypingCursor />}
              </div>
            )}
          </div>
        )}

        {/* Documentos generados (.docx descargables) */}
        {step.generatedFiles && step.generatedFiles.length > 0 && (
          <div className="px-4 pb-3 space-y-2">
            {step.generatedFiles.map((f) => (
              <GeneratedFileAttachment key={f.file_id} attachment={f} userId={userId} />
            ))}
          </div>
        )}

        {/* Active but no response yet */}
        {step.status === "active" && !step.response && step.tools.length === 0 && (
          <div className="px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <div className="w-3 h-3 border-[1.5px] border-cyan-400 border-t-transparent rounded-full animate-spin" />
              <span>Procesando...</span>
            </div>
          </div>
        )}
      </div>

      {/* Connector line to next agent */}
      {!isLast && step.status === "completed" && (
        <div className="flex justify-center py-1">
          <div className="w-px h-6 border-l-2 border-dashed border-slate-700" />
        </div>
      )}
    </div>
  );
}

// ─── Collapsible Response (for intermediate agents) ───

function extractSummary(content: string): string {
  const lines = content.split("\n").filter((l) => l.trim().length > 0);
  const firstContent = lines.find(
    (l) => !l.startsWith("#") && !l.startsWith("---") && l.length > 20
  );
  if (firstContent) {
    const cleaned = firstContent.replace(/\*\*/g, "").replace(/[#*_~`]/g, "");
    return cleaned.length > 150 ? cleaned.slice(0, 147) + "..." : cleaned;
  }
  return "Respuesta del agente";
}

function CollapsibleResponse({
  response,
  agentColor,
  agentName,
  agentEmoji,
  tools,
}: {
  response: string;
  agentColor: string;
  agentName: string;
  agentEmoji: string;
  tools: ToolExecution[];
}) {
  const [expanded, setExpanded] = useState(false);
  const summary = useMemo(() => extractSummary(response), [response]);
  const completedTools = tools.filter((t) => t.status === "done").length;

  return (
    <div>
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center gap-2 text-left group"
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-emerald-400">completado</span>
            {completedTools > 0 && (
              <span className="text-[10px] text-slate-500 bg-slate-800 px-1.5 py-0.5 rounded">
                {completedTools} herramienta{completedTools !== 1 ? "s" : ""}
              </span>
            )}
          </div>
          {!expanded && (
            <p className="text-xs text-slate-400 mt-1 line-clamp-2">{summary}</p>
          )}
        </div>
        <svg
          className={`w-4 h-4 text-slate-500 transition-transform shrink-0 ${expanded ? "rotate-180" : ""}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {expanded && (
        <div className="mt-3 pt-3 border-t min-w-0 overflow-hidden" style={{ borderColor: `${agentColor}15` }}>
          <div className="chat-prose chat-message-content min-w-0 overflow-hidden">
            <MarkdownRenderer>{response}</MarkdownRenderer>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Typing Cursor ───

function TypingCursor() {
  return (
    <span className="inline-flex items-center ml-1 align-middle">
      <span
        className="inline-block w-[3px] h-[18px] rounded-full bg-cyan-400"
        style={{ animation: "typing-blink 0.8s ease-in-out infinite" }}
      />
      <style jsx>{`
        @keyframes typing-blink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.15; }
        }
      `}</style>
    </span>
  );
}

// ─── Main Component ───

interface OrchestratorChatViewProps {
  initialMessage?: string;
}

export function OrchestratorChatView({ initialMessage }: OrchestratorChatViewProps) {
  const [inputText, setInputText] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [chatFilters, setChatFilters] = useState<ChatFilters>(getDefaultFilters());
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const userScrolledRef = useRef(false);
  const { user } = useAuth();
  const userId = user?.id || "default";
  const savedConvRef = useRef(false);

  const {
    messages,
    isStreaming,
    thinkingText,
    thinkingState,
    agentSteps,
    orchestrationStartTime,
    sendMessage,
    clearMessages,
    setMessages,
  } = useOrchestratorChat({ userId });

  const {
    files: uploadedFiles,
    addFiles,
    removeFile,
    clearFiles,
    getFileIds,
    getFileAttachments,
    hasFiles,
    isUploading,
    canAttachMore,
    handlePaste,
  } = useFileUpload();

  // ─── Auto-save conversation when streaming finishes ───
  useEffect(() => {
    if (isStreaming) {
      savedConvRef.current = false;
      return;
    }
    // Only save if we have messages and haven't saved this response yet
    const hasContent = messages.some((m) => m.role === "assistant" && m.content);
    if (!hasContent || savedConvRef.current) return;
    savedConvRef.current = true;

    const saveConv = async () => {
      try {
        const payload = messages.map((m) => ({
          role: m.role,
          content: m.content,
          agent_steps: m.agentSteps?.map((s) => ({
            agent_id: s.agent_id,
            agent_name: s.agent_name,
            agent_emoji: s.agent_emoji,
            task: s.task,
            response: s.response,
          })) || null,
        }));
        const body: { messages: typeof payload; conv_id?: string } = { messages: payload };
        // Si hay conversación activa (chat continuo o cargado de historial), enviar
        // el id para que el backend haga upsert en vez de crear duplicado.
        if (activeConversationId) body.conv_id = activeConversationId;
        const res = await fetch(`${getSSEBaseUrl()}/api/conversations/orchestrator`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (res.ok) {
          const data = await res.json();
          setActiveConversationId(data.id);
        }
      } catch (e) {
        console.error("Error saving conversation:", e);
      }
    };
    saveConv();
  }, [isStreaming, messages]);

  // ─── Load conversation from history ───
  const handleLoadConversation = useCallback(async (convId: string) => {
    try {
      const res = await fetch(`${getSSEBaseUrl()}/api/conversations/orchestrator/${convId}`);
      if (!res.ok) return;
      const conv = await res.json();
      if (!conv.messages || conv.messages.length === 0) return;

      // Reconstruct ChatMessage objects from stored data
      const restored: ChatMessageType[] = (conv.messages as Record<string, unknown>[]).map((m) => ({
        role: m.role as "user" | "assistant",
        content: (m.content as string) || "",
        agentSteps: m.agent_steps
          ? (m.agent_steps as Record<string, unknown>[]).map((s) => ({
              agent_id: s.agent_id as string,
              agent_name: s.agent_name as string,
              agent_color: s.agent_color as string || "#3B82F6",
              agent_emoji: s.agent_emoji as string || "🤖",
              task: s.task as string || "",
              status: "completed" as const,
              tools: [],
              response: s.response as string || "",
            }))
          : undefined,
      }));

      clearMessages();
      // Small delay to let the clear take effect
      setTimeout(() => {
        setMessages(restored);
        setActiveConversationId(convId);
        savedConvRef.current = true; // Don't re-save a loaded conversation
        setShowHistory(false);
        userScrolledRef.current = false;
      }, 50);
    } catch (e) {
      console.error("Error loading conversation:", e);
    }
  }, [clearMessages, setMessages]);

  // ─── New conversation ───
  const handleNewConversation = useCallback(() => {
    clearMessages();
    setActiveConversationId(null);
    savedConvRef.current = false;
  }, [clearMessages]);

  useEffect(() => {
    if (!userScrolledRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, thinkingText, agentSteps]);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    userScrolledRef.current = !atBottom;
  };

  const handleSend = () => {
    const text = inputText.trim();
    if (!text || isStreaming || isUploading) return;
    const fileIds = getFileIds();
    const fileAttachments = getFileAttachments();
    setInputText("");
    userScrolledRef.current = false;
    // Pass filters only if user has customized them
    const activeFilterPayload = hasActiveFilters(chatFilters) ? chatFilters : undefined;
    sendMessage(text, fileIds, fileAttachments, activeFilterPayload);
    clearFiles();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // Pre-fill from URL param
  useEffect(() => {
    if (initialMessage) {
      setInputText(initialMessage);
    }
  }, [initialMessage]);

  return (
    <DropZone onDrop={addFiles} disabled={isStreaming || !canAttachMore}>
      {/* Header */}
      <div className="shrink-0 border-b border-[#1e3054] bg-[#0B1120] min-w-0">
        <div className="max-w-3xl mx-auto flex items-center justify-between px-4 sm:px-5 py-3 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 bg-gradient-to-br from-cyan-500/20 to-violet-500/20 border border-cyan-500/30">
              <Zap size={14} className="text-cyan-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white truncate">Condor AI</h2>
              <p className="text-[10px] text-slate-500 truncate">
                Chat inteligente con agentes especializados
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {messages.length > 0 && (
              <button
                onClick={handleNewConversation}
                className="p-2 rounded-lg text-slate-500 hover:text-cyan-400 hover:bg-cyan-500/10 transition-colors"
                title="Nueva conversacion"
              >
                <Plus size={16} />
              </button>
            )}
            <button
              onClick={() => setShowHistory(!showHistory)}
              className={`p-2 rounded-lg transition-colors ${
                showHistory ? "bg-cyan-500/20 text-cyan-400" : "text-slate-500 hover:text-white hover:bg-white/5"
              }`}
              title="Historial de conversaciones"
            >
              <Clock size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Messages */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto overflow-x-hidden min-w-0"
      >
      <div className="max-w-3xl mx-auto w-full px-4 sm:px-5 py-4 space-y-5 min-w-0">
        {messages.length === 0 && !isStreaming && (
          <div className="flex items-center justify-center h-full">
            <div className="text-center max-w-md">
              <div className="w-16 h-16 rounded-2xl mx-auto mb-5 flex items-center justify-center bg-gradient-to-br from-cyan-500/10 to-violet-500/10 border border-cyan-500/20">
                <Zap size={28} className="text-cyan-400" />
              </div>
              <p className="text-base text-white font-bold mb-2">Chat con Agentes IA</p>
              <p className="text-sm text-slate-500 mb-6">
                Escribe lo que necesites y Condor AI activara los agentes especializados para ayudarte
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {[
                  { emoji: "📊", text: "Investiga tendencias" },
                  { emoji: "✍️", text: "Crea contenido" },
                  { emoji: "🎬", text: "Planea un video" },
                  { emoji: "🔍", text: "Analiza un actor politico" },
                ].map((s) => (
                  <button
                    key={s.text}
                    onClick={() => setInputText(s.text)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0f1729] border border-[#1e3054] text-xs text-slate-400 hover:text-white hover:border-cyan-500/30 transition-all"
                  >
                    <span>{s.emoji}</span>
                    <span>{s.text}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {messages.map((msg, i) => {
          if (msg.role === "user") {
            return (
              <div key={i} className="flex justify-end min-w-0">
                <div className="max-w-[80%] px-4 py-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 min-w-0">
                  <p className="text-sm text-white whitespace-pre-wrap break-words">{msg.content}</p>
                  {msg.files && <MessageFileChips files={msg.files} />}
                </div>
              </div>
            );
          }

          // Assistant message - show pipeline
          const steps = msg.agentSteps || [];
          const isCurrentResponse = i === messages.length - 1 && isStreaming;

          if (steps.length === 0 && !msg.content) return null;

          return (
            <div key={i} className="space-y-2">
              <PlanProgressBar steps={steps} startTime={null} />
              {steps.map((step, si) => (
                <AgentPipelineCard
                  key={`${step.agent_id}-${si}`}
                  step={step}
                  isLast={si === steps.length - 1}
                  isStreaming={isCurrentResponse}
                  userId={userId}
                />
              ))}
            </div>
          );
        })}

        {/* Live pipeline for current streaming response */}
        {isStreaming && agentSteps.length > 0 && messages.length > 0 && !messages[messages.length - 1]?.agentSteps?.length && (
          <div className="space-y-2">
            <PlanProgressBar steps={agentSteps} startTime={orchestrationStartTime} />
            {agentSteps.map((step, si) => (
              <AgentPipelineCard
                key={`live-${step.agent_id}-${si}`}
                step={step}
                isLast={si === agentSteps.length - 1}
                isStreaming={true}
                userId={userId}
              />
            ))}
          </div>
        )}

        {/* Thinking / Loading indicator — always visible while streaming */}
        {isStreaming && (
          thinkingText ? (
            <ThinkingIndicator text={thinkingText} state={thinkingState} />
          ) : (
            <div className="flex items-center gap-3 px-4 py-3 text-sm">
              <div className="flex gap-1 shrink-0">
                <span className="w-2 h-2 bg-cyan-400 rounded-full animate-bounce [animation-delay:0ms]" />
                <span className="w-2 h-2 bg-cyan-400 rounded-full animate-bounce [animation-delay:150ms]" />
                <span className="w-2 h-2 bg-cyan-400 rounded-full animate-bounce [animation-delay:300ms]" />
              </div>
              <span className="text-slate-400 italic">Generando respuesta...</span>
            </div>
          )
        )}
        <div ref={messagesEndRef} />
      </div>
      </div>

      {/* Input */}
      <div className="shrink-0 px-4 sm:px-5 py-3 pb-3 border-t border-[#1e3054] bg-[#0B1120] min-w-0">
        <div className="max-w-3xl mx-auto space-y-2 min-w-0">
          {/* File previews */}
          {hasFiles && (
            <FilePreviewList files={uploadedFiles} onRemove={removeFile} />
          )}

          {/* Input row */}
          <div className="flex items-end gap-2 min-w-0">
            <ChatPlusMenu
              onFilesSelected={addFiles}
              disabled={isStreaming}
              canAttachMore={canAttachMore}
              filters={chatFilters}
              onFiltersChange={setChatFilters}
            />
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder="Pregunta lo que necesites..."
              rows={1}
              className="flex-1 min-w-0 bg-[#080E1A] border border-[#1e3054] rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500/50 resize-none max-h-32"
              style={{ minHeight: "44px" }}
            />
            <button
              onClick={handleSend}
              disabled={!inputText.trim() || isStreaming || isUploading}
              className="shrink-0 w-10 h-10 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-700 disabled:text-slate-500 text-white flex items-center justify-center transition-colors"
            >
              <Send size={16} />
            </button>
          </div>

          {/* Active filter chips */}
          {hasActiveFilters(chatFilters) && (
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              <span className="text-[10px] text-violet-400 font-medium">Filtros:</span>
              {chatFilters.agentDivisions.length < DIVISIONS.length && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-300 border border-violet-500/20">
                  {chatFilters.agentDivisions.length} divisiones
                </span>
              )}
              {chatFilters.knowledgeBases.length < KNOWLEDGE_BASES.length && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                  {chatFilters.knowledgeBases.length} fuentes KB
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* History Panel (overlay) */}
      {showHistory && (
        <HistoryPanel
          onClose={() => setShowHistory(false)}
          onLoadConversation={handleLoadConversation}
          activeConversationId={activeConversationId}
        />
      )}
    </DropZone>
  );
}
