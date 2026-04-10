"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Bot, User, Clock, ToggleLeft, ToggleRight, MessageSquare, Radio } from "lucide-react";
import { getInboundMessagesAction, takeOverConversationAction, releaseConversationAction } from "@/lib/whatsappActions";
import { useSession } from "next-auth/react";
import type { ChatbotConversation } from "@/types/whatsapp";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import { apiUrl } from "@/lib/apiBase";

export default function ChatbotPage() {
  const { data: session } = useSession();
  const [conversations, setConversations] = useState<Record<string, ChatbotConversation>>({});
  const [selectedPhone, setSelectedPhone] = useState("");
  const [messages, setMessages] = useState<Array<{ timestamp: string; direction: string; content: string; agent_id?: string; human_override?: boolean }>>([]);
  const [connected, setConnected] = useState(false);
  const isJefe = session?.user?.role === "Jefe_Campana";
  const selectedPhoneRef = useRef(selectedPhone);
  selectedPhoneRef.current = selectedPhone;

  // Initial load + SSE for real-time updates
  useEffect(() => {
    loadConversations();

    const es = new EventSource(`${getSSEBaseUrl()}/api/whatsapp/inbound`);

    es.addEventListener("message", (e) => {
      try {
        const msg = JSON.parse(e.data);
        // Refresh conversation list on any new message
        loadConversations();
        // If the message belongs to the selected conversation, append it
        const phone = msg.sender || msg.phone || "";
        if (phone && phone === selectedPhoneRef.current) {
          setMessages((prev) => [...prev, {
            timestamp: msg.timestamp || new Date().toISOString(),
            direction: msg.direction || "inbound",
            content: msg.content || msg.body || "",
            agent_id: msg.agent_id,
          }]);
        }
      } catch { /* ignore parse errors */ }
    });

    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);

    return () => es.close();
  }, []);

  const loadConversations = async () => {
    const data = await getInboundMessagesAction();
    if (data && typeof data === "object") {
      setConversations(data as Record<string, ChatbotConversation>);
    }
  };

  const loadMessages = async (phone: string) => {
    setSelectedPhone(phone);
    try {
      const res = await fetch(apiUrl(`/api/whatsapp/chatbot/conversation/${phone}`));
      if (res.ok) {
        const data = await res.json();
        setMessages(Array.isArray(data) ? data : []);
      }
    } catch {
      setMessages([]);
    }
  };

  const handleTakeover = async (phone: string) => {
    if (!isJefe) return;
    await takeOverConversationAction(phone);
    loadConversations();
  };

  const handleRelease = async (phone: string) => {
    await releaseConversationAction(phone);
    loadConversations();
  };

  const conversationList = Object.values(conversations);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black text-campaign-text dark:text-white flex items-center gap-2">
            <Bot size={20} className="text-[#25D366]" />
            Chatbot Ciudadano
          </h1>
          <p className="text-xs text-campaign-text-sec dark:text-slate-400 mt-1">
            Conversaciones automaticas con ciudadanos via WhatsApp
          </p>
        </div>
        <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold ${
          connected ? "bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400" : "bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400"
        }`}>
          <Radio size={12} className={connected ? "animate-pulse" : ""} />
          {connected ? "En vivo" : "Desconectado"}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Conversation list */}
        <div className="lg:col-span-2 bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] overflow-hidden">
          <div className="p-4 border-b border-gray-100 dark:border-[#1e3054]">
            <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500">
              Conversaciones ({conversationList.length})
            </h3>
          </div>
          <div className="max-h-[60vh] sm:max-h-[600px] overflow-y-auto divide-y divide-gray-50 dark:divide-[#1e3054]">
            {conversationList.length === 0 ? (
              <div className="p-8 text-center">
                <MessageSquare size={32} className="mx-auto text-campaign-text-sec/30 mb-3" />
                <p className="text-sm text-campaign-text-sec dark:text-slate-400">Sin conversaciones</p>
                <p className="text-xs text-campaign-text-sec/50 dark:text-slate-500 mt-1">
                  Los mensajes de ciudadanos apareceran aqui
                </p>
              </div>
            ) : conversationList.map((conv) => (
              <button
                key={conv.phone}
                onClick={() => loadMessages(conv.phone)}
                className={`w-full text-left p-4 hover:bg-gray-50 dark:hover:bg-[#1c2a47] transition-colors ${
                  selectedPhone === conv.phone ? "bg-gray-50 dark:bg-[#1c2a47]" : ""
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <User size={14} className="text-campaign-text-sec" />
                    <span className="text-sm font-bold text-campaign-text dark:text-white">{conv.phone}</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-campaign-primary/10 text-campaign-primary dark:text-[#4A7AE5] font-bold">
                    {conv.messageCount} msgs
                  </span>
                </div>
                {conv.lastMessage && (
                  <p className="text-xs text-campaign-text-sec dark:text-slate-400 line-clamp-1">
                    {conv.lastMessage.content || ""}
                  </p>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Conversation detail */}
        <div className="lg:col-span-3 bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] overflow-hidden flex flex-col">
          {selectedPhone ? (
            <>
              {/* Header with takeover toggle */}
              <div className="p-4 border-b border-gray-100 dark:border-[#1e3054] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <User size={16} className="text-campaign-text-sec" />
                  <span className="font-bold text-campaign-text dark:text-white">{selectedPhone}</span>
                </div>
                {isJefe && (
                  <button
                    onClick={() => conversations[selectedPhone]?.humanOverride ? handleRelease(selectedPhone) : handleTakeover(selectedPhone)}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      conversations[selectedPhone]?.humanOverride
                        ? "bg-orange-50 dark:bg-orange-900/20 text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-900/30"
                        : "bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400 border border-green-200 dark:border-green-900/30"
                    }`}
                  >
                    {conversations[selectedPhone]?.humanOverride ? (
                      <><ToggleRight size={14} /> Modo Humano</>
                    ) : (
                      <><ToggleLeft size={14} /> Modo IA</>
                    )}
                  </button>
                )}
              </div>

              {/* Messages */}
              <div className="flex-1 p-4 space-y-3 max-h-[60vh] sm:max-h-[500px] overflow-y-auto">
                {messages.map((msg, i) => (
                  <div key={`${msg.timestamp}-${msg.direction}-${i}`} className={`flex ${msg.direction === "outbound" ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[75%] px-4 py-3 rounded-2xl text-sm ${
                      msg.direction === "outbound"
                        ? "bg-[#25D366]/10 border border-[#25D366]/20"
                        : msg.direction === "blocked"
                        ? "bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-900/30"
                        : "bg-gray-50 dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054]"
                    }`}>
                      <p className="text-campaign-text dark:text-white">{msg.content}</p>
                      <div className="flex items-center gap-2 mt-1">
                        <Clock size={10} className="text-campaign-text-sec/50" />
                        <span className="text-[10px] text-campaign-text-sec/50">
                          {new Date(msg.timestamp).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}
                        </span>
                        {msg.agent_id && (
                          <span className="text-[10px] px-1.5 py-0.5 bg-[#25D366]/10 text-[#25D366] rounded-full">
                            {msg.agent_id}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex items-center justify-center h-full min-h-[400px]">
              <div className="text-center">
                <Bot size={48} className="mx-auto text-campaign-text-sec/20 mb-4" />
                <p className="text-campaign-text-sec dark:text-slate-400 font-bold">Selecciona una conversacion</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
