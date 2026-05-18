"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Send, Brain, Trash2, Bot, Clock } from "lucide-react";
import type { SelectedAgent, ChatMessage as ChatMessageType } from "@/types/paloma-os";
import { useSSEChat } from "@/hooks/useSSEChat";
import { useFileUpload } from "@/hooks/useFileUpload";
import { useAuth } from "@/contexts/AuthContext";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import { ChatMessage } from "./ChatMessage";
import { ThinkingIndicator } from "./ThinkingIndicator";
import { MemoryPanel } from "./MemoryPanel";
import { HistoryPanel } from "./HistoryPanel";
import {
  FileAttachmentButton,
  FilePreviewList,
  DropZone,
} from "./FileAttachment";

interface ChatViewProps {
  selectedAgent: SelectedAgent | null;
  initialMessage?: string;
}

export function ChatView({ selectedAgent, initialMessage }: ChatViewProps) {
  const [inputText, setInputText] = useState("");
  const [showMemory, setShowMemory] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const userScrolledRef = useRef(false);
  const { user } = useAuth();
  const userId = user?.id || "default";

  const {
    messages,
    isStreaming,
    thinkingText,
    sendMessage,
    clearMessages,
    setMessages,
  } = useSSEChat({
    agentId: selectedAgent?.id || "",
  });

  const {
    files: uploadedFiles,
    addFiles,
    removeFile,
    clearFiles,
    getFileIds,
    getFileAttachments,
    handlePaste,
    hasFiles,
    isUploading,
    canAttachMore,
  } = useFileUpload();

  // Auto-scroll unless user scrolled up
  useEffect(() => {
    if (!userScrolledRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, thinkingText]);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    userScrolledRef.current = !atBottom;
  };

  const handleSend = () => {
    const text = inputText.trim();
    if (!text || !selectedAgent || isStreaming || isUploading) return;
    const fileIds = getFileIds();
    const fileAttachments = getFileAttachments();
    setInputText("");
    userScrolledRef.current = false;
    sendMessage(text, fileIds, fileAttachments);
    clearFiles();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // Reset on agent change
  useEffect(() => {
    clearMessages();
    clearFiles();
    setShowMemory(false);
    setShowHistory(false);
    setActiveConvId(null);
    setInputText("");
    userScrolledRef.current = false;
  }, [selectedAgent?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-save conversación tras cada respuesta del agente. Idempotente:
  // si ya hay activeConvId hace upsert sobre el mismo doc; si no, crea uno.
  const savedRef = useRef(false);
  useEffect(() => {
    if (isStreaming) { savedRef.current = false; return; }
    if (!selectedAgent || messages.length === 0) return;
    const hasContent = messages.some((m) => m.role === "assistant" && m.content);
    if (!hasContent || savedRef.current) return;
    savedRef.current = true;
    (async () => {
      try {
        const payload = messages.map((m) => ({ role: m.role, content: m.content }));
        const body: { messages: typeof payload; conv_id?: string; user_id: string } = {
          messages: payload, user_id: userId,
        };
        if (activeConvId) body.conv_id = activeConvId;
        const res = await fetch(
          `${getSSEBaseUrl()}/api/conversations/${encodeURIComponent(selectedAgent.id)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          },
        );
        if (res.ok) { const d = await res.json(); setActiveConvId(d.id); }
      } catch { /* no-fail */ }
    })();
  }, [isStreaming, messages, selectedAgent, activeConvId, userId]);

  // Cargar conversación previa desde el HistoryPanel
  const loadConv = useCallback(async (id: string) => {
    if (!selectedAgent) return;
    try {
      const res = await fetch(
        `${getSSEBaseUrl()}/api/conversations/${encodeURIComponent(selectedAgent.id)}/${id}?user_id=${encodeURIComponent(userId)}`,
      );
      if (!res.ok) return;
      const conv = await res.json();
      if (!conv.messages?.length) return;
      const restored: ChatMessageType[] = conv.messages.map((m: { role: "user" | "assistant"; content?: string }) => ({
        role: m.role, content: m.content || "",
      }));
      clearMessages();
      setTimeout(() => {
        setMessages(restored);
        setActiveConvId(id);
        savedRef.current = true;
        setShowHistory(false);
        userScrolledRef.current = false;
      }, 50);
    } catch { /* no-fail */ }
  }, [selectedAgent, userId, clearMessages, setMessages]);

  // Pre-fill input from URL param (e.g. from "Responder" button in menciones)
  useEffect(() => {
    if (initialMessage && selectedAgent) {
      setInputText(initialMessage);
    }
  }, [initialMessage, selectedAgent?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!selectedAgent) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#080E1A]">
        <div className="text-center">
          <Bot size={48} className="mx-auto text-slate-700 mb-4" />
          <p className="text-slate-500 font-bold">Selecciona un agente</p>
          <p className="text-xs text-slate-600 mt-1">para iniciar una conversacion</p>
        </div>
      </div>
    );
  }

  return (
    <DropZone onDrop={addFiles} disabled={isStreaming || !canAttachMore}>
      {/* Header */}
      <div className="shrink-0 border-b border-[#1e3054] bg-[#0B1120]">
        <div className="max-w-3xl mx-auto flex items-center justify-between px-5 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${selectedAgent.color}20` }}
            >
              <div
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: selectedAgent.color }}
              />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white truncate">{selectedAgent.name}</h2>
              <p className="text-[10px] text-slate-500 truncate">{selectedAgent.divisionName}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowMemory(!showMemory)}
              className={`p-2 rounded-lg transition-colors ${
                showMemory ? "bg-cyan-500/20 text-cyan-400" : "text-slate-500 hover:text-white hover:bg-white/5"
              }`}
              title="Memoria del agente"
            >
              <Brain size={16} />
            </button>
            <button
              onClick={() => setShowHistory(!showHistory)}
              className={`p-2 rounded-lg transition-colors ${
                showHistory ? "bg-cyan-500/20 text-cyan-400" : "text-slate-500 hover:text-white hover:bg-white/5"
              }`}
              title="Historial de conversaciones"
            >
              <Clock size={16} />
            </button>
            {messages.length > 0 && (
              <button
                onClick={() => { clearMessages(); setActiveConvId(null); savedRef.current = false; }}
                className="p-2 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                title="Limpiar chat"
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Messages */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto"
      >
      <div className="max-w-3xl mx-auto w-full px-5 py-4 space-y-4">
        {messages.length === 0 && !isStreaming && (
          <div className="flex items-center justify-center h-full">
            <div className="text-center max-w-sm">
              <div
                className="w-14 h-14 rounded-2xl mx-auto mb-4 flex items-center justify-center"
                style={{ backgroundColor: `${selectedAgent.color}15` }}
              >
                <div
                  className="w-4 h-4 rounded-full"
                  style={{ backgroundColor: selectedAgent.color }}
                />
              </div>
              <p className="text-sm text-white font-bold mb-1">{selectedAgent.name}</p>
              <p className="text-xs text-slate-500">{selectedAgent.description}</p>
            </div>
          </div>
        )}
        {messages.map((msg, i) => (
          <ChatMessage
            key={i}
            message={msg}
            isLast={i === messages.length - 1}
            isStreaming={isStreaming}
          />
        ))}
        {thinkingText && <ThinkingIndicator text={thinkingText} />}
        <div ref={messagesEndRef} />
      </div>
      </div>

      {/* Input */}
      <div className="shrink-0 border-t border-[#1e3054] bg-[#0B1120]">
        <div className="max-w-3xl mx-auto px-5 py-3 space-y-2">
          {/* File previews */}
          {hasFiles && (
            <FilePreviewList files={uploadedFiles} onRemove={removeFile} />
          )}

          {/* Input row */}
          <div className="flex items-end gap-2">
            <FileAttachmentButton
              onFilesSelected={addFiles}
              disabled={isStreaming}
              canAttachMore={canAttachMore}
            />
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder={`Pregunta a ${selectedAgent.name}...`}
              rows={1}
              className="flex-1 bg-[#080E1A] border border-[#1e3054] rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500/50 resize-none max-h-32"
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
        </div>
      </div>

      {/* Memory Panel (overlay) */}
      {showMemory && selectedAgent && (
        <MemoryPanel agentId={selectedAgent.id} userId={user?.id} onClose={() => setShowMemory(false)} />
      )}

      {/* History Panel (overlay) — historial de conversaciones por agente */}
      {showHistory && selectedAgent && (
        <HistoryPanel
          onClose={() => setShowHistory(false)}
          onLoadConversation={loadConv}
          activeConversationId={activeConvId}
          agentId={selectedAgent.id}
          userId={userId}
        />
      )}
    </DropZone>
  );
}
