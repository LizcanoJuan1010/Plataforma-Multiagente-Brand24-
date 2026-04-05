"use client";

import { useState, useEffect, useCallback } from "react";
import { X, Clock, Trash2, MessageSquare, Search, Loader2 } from "lucide-react";
import { getSSEBaseUrl } from "@/lib/sseUrl";

interface ConversationMeta {
  id: string;
  agent_id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
}

interface HistoryPanelProps {
  onClose: () => void;
  onLoadConversation: (conversationId: string) => void;
  activeConversationId?: string | null;
}

export function HistoryPanel({ onClose, onLoadConversation, activeConversationId }: HistoryPanelProps) {
  const [conversations, setConversations] = useState<ConversationMeta[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchConversations = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`${getSSEBaseUrl()}/api/conversations/orchestrator?limit=50`);
      if (res.ok) {
        const data = await res.json();
        setConversations(data);
      }
    } catch (e) {
      console.error("Error fetching conversations:", e);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  const handleDelete = async (convId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Eliminar esta conversacion?")) return;
    setDeletingId(convId);
    try {
      const res = await fetch(`${getSSEBaseUrl()}/api/conversations/orchestrator/${convId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setConversations((prev) => prev.filter((c) => c.id !== convId));
      }
    } catch (e) {
      console.error("Error deleting conversation:", e);
    } finally {
      setDeletingId(null);
    }
  };

  const formatDate = (isoStr: string) => {
    try {
      const date = new Date(isoStr);
      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      const diffMins = Math.floor(diffMs / 60000);
      const diffHours = Math.floor(diffMs / 3600000);
      const diffDays = Math.floor(diffMs / 86400000);

      if (diffMins < 1) return "ahora";
      if (diffMins < 60) return `hace ${diffMins}m`;
      if (diffHours < 24) return `hace ${diffHours}h`;
      if (diffDays < 7) return `hace ${diffDays}d`;
      return date.toLocaleDateString("es-CO", { day: "numeric", month: "short" });
    } catch {
      return "";
    }
  };

  const filtered = searchQuery.trim()
    ? conversations.filter((c) =>
        c.title.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : conversations;

  // Group by date
  const grouped = groupByDate(filtered);

  return (
    <div className="absolute inset-y-0 right-0 w-80 bg-[#0B1120] border-l border-[#1e3054] flex flex-col z-10">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-[#1e3054]">
        <div className="flex items-center gap-2">
          <Clock size={16} className="text-cyan-400" />
          <span className="text-sm font-bold text-white">Historial</span>
          {!isLoading && (
            <span className="text-xs text-slate-500">({conversations.length})</span>
          )}
        </div>
        <button onClick={onClose} className="text-slate-500 hover:text-white transition-colors">
          <X size={16} />
        </button>
      </div>

      {/* Search */}
      <div className="p-3 border-b border-[#1e3054]">
        <div className="flex items-center gap-2 bg-[#080E1A] border border-[#1e3054] rounded-lg px-3 py-2">
          <Search size={14} className="text-slate-500 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar conversacion..."
            className="flex-1 bg-transparent text-xs text-white placeholder-slate-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Conversation list */}
      <div className="flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 size={20} className="text-slate-500 animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-4">
            <MessageSquare size={24} className="text-slate-700 mb-3" />
            <p className="text-xs text-slate-500 text-center">
              {searchQuery ? "Sin resultados" : "No hay conversaciones guardadas"}
            </p>
          </div>
        ) : (
          Object.entries(grouped).map(([label, convs]) => (
            <div key={label}>
              <div className="px-4 py-2 sticky top-0 bg-[#0B1120]/95 backdrop-blur-sm">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  {label}
                </span>
              </div>
              {convs.map((conv) => (
                <div
                  key={conv.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onLoadConversation(conv.id)}
                  onKeyDown={(e) => { if (e.key === "Enter") onLoadConversation(conv.id); }}
                  className={`w-full text-left px-4 py-3 hover:bg-white/[0.03] transition-colors group cursor-pointer ${
                    activeConversationId === conv.id
                      ? "bg-cyan-500/[0.08] border-r-2 border-cyan-400"
                      : ""
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-white truncate font-medium leading-tight">
                        {conv.title}
                      </p>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-[10px] text-slate-500">
                          {conv.message_count} msgs
                        </span>
                        <span className="text-[10px] text-slate-600">
                          {formatDate(conv.updated_at)}
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={(e) => handleDelete(conv.id, e)}
                      disabled={deletingId === conv.id}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded text-slate-600 hover:text-red-400 hover:bg-red-500/10 transition-all shrink-0"
                      title="Eliminar"
                    >
                      {deletingId === conv.id ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Trash2 size={12} />
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// Group conversations by relative date
function groupByDate(conversations: ConversationMeta[]): Record<string, ConversationMeta[]> {
  const groups: Record<string, ConversationMeta[]> = {};
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterdayStart = new Date(todayStart.getTime() - 86400000);
  const weekStart = new Date(todayStart.getTime() - 7 * 86400000);

  for (const conv of conversations) {
    const date = new Date(conv.updated_at);
    let label: string;
    if (date >= todayStart) {
      label = "Hoy";
    } else if (date >= yesterdayStart) {
      label = "Ayer";
    } else if (date >= weekStart) {
      label = "Esta semana";
    } else {
      label = date.toLocaleDateString("es-CO", { month: "long", year: "numeric" });
    }
    if (!groups[label]) groups[label] = [];
    groups[label].push(conv);
  }
  return groups;
}
