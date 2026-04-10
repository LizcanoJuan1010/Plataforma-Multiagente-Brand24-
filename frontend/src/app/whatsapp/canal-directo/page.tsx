"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { MessageComposer } from "@/components/whatsapp/MessageComposer";
import { sendWhatsAppMessageAction, getMessageHistoryAction } from "@/lib/whatsappActions";
import { Search, User, Clock, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";

export default function CanalDirectoPage() {
  const searchParams = useSearchParams();
  const [phone, setPhone] = useState(searchParams.get("phone") || "");
  const [name, setName] = useState(searchParams.get("name") || "");
  const [searchQuery, setSearchQuery] = useState("");
  const [messages, setMessages] = useState<Array<{ id: string; content: string; fromMe: boolean; timestamp: string }>>([]);

  useEffect(() => {
    if (phone) loadHistory();
  }, [phone]);

  const loadHistory = async () => {
    try {
      const history = await getMessageHistoryAction(phone);
      if (Array.isArray(history)) {
        setMessages((history as Record<string, unknown>[]).map((m) => ({
          id: (m.key as Record<string, string>)?.id || String(Math.random()),
          content: (m.message as Record<string, string>)?.conversation || (m.message as Record<string, Record<string, string>>)?.extendedTextMessage?.text || "",
          fromMe: (m.key as Record<string, boolean>)?.fromMe || false,
          timestamp: String(m.messageTimestamp || ""),
        })).filter((m: { content: string }) => m.content));
      }
    } catch {
      // ignore
    }
  };

  const handleSend = async (message: string) => {
    if (!phone) {
      toast.error("Selecciona un contacto primero");
      return;
    }
    try {
      const result = await sendWhatsAppMessageAction(phone, message);
      if (result.success) {
        toast.success("Mensaje enviado");
        setMessages(prev => [...prev, {
          id: String(Date.now()),
          content: message,
          fromMe: true,
          timestamp: new Date().toISOString(),
        }]);
      } else {
        toast.error(`Mensaje bloqueado: ${result.complianceStatus}`);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Error enviando mensaje");
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-black text-campaign-text dark:text-white">Canal Directo</h1>
        <p className="text-xs text-campaign-text-sec dark:text-slate-400 mt-1">
          Comunicacion directa con actores politicos
        </p>
      </div>

      {/* Contact selector */}
      <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
        <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 flex items-center mb-4">
          <span className="w-8 h-[2px] bg-campaign-primary dark:bg-[#4A7AE5] mr-3 rounded-full"></span>
          Contacto
        </h3>
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-campaign-text-sec/50" />
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Numero con codigo de pais (ej: 573001234567)"
              className="w-full pl-10 pr-4 py-3 bg-gray-50/50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] rounded-2xl text-sm text-campaign-text dark:text-white placeholder-campaign-text-sec/50 dark:placeholder-slate-500 focus:ring-4 focus:ring-campaign-primary/10 dark:focus:ring-[#4A7AE5]/20 transition-all"
            />
          </div>
          <div className="relative flex-1">
            <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-campaign-text-sec/50" />
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nombre del contacto"
              className="w-full pl-10 pr-4 py-3 bg-gray-50/50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] rounded-2xl text-sm text-campaign-text dark:text-white placeholder-campaign-text-sec/50 dark:placeholder-slate-500 focus:ring-4 focus:ring-campaign-primary/10 dark:focus:ring-[#4A7AE5]/20 transition-all"
            />
          </div>
        </div>
      </div>

      {/* Message history */}
      {messages.length > 0 && (
        <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
          <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 flex items-center mb-4">
            <span className="w-8 h-[2px] bg-campaign-primary dark:bg-[#4A7AE5] mr-3 rounded-full"></span>
            Historial
          </h3>
          <div className="space-y-3 max-h-80 overflow-y-auto">
            {messages.map((msg) => (
              <div key={msg.id} className={`flex ${msg.fromMe ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[75%] px-4 py-3 rounded-2xl text-sm ${
                  msg.fromMe
                    ? "bg-[#25D366]/10 text-campaign-text dark:text-white border border-[#25D366]/20"
                    : "bg-gray-50 dark:bg-[#0f1729] text-campaign-text dark:text-white border border-gray-100 dark:border-[#1e3054]"
                }`}>
                  <p>{msg.content}</p>
                  <div className="flex items-center gap-1 mt-1">
                    <Clock size={10} className="text-campaign-text-sec/50" />
                    <span className="text-[10px] text-campaign-text-sec/50">
                      {msg.timestamp ? new Date(isNaN(Number(msg.timestamp)) ? msg.timestamp : Number(msg.timestamp) * 1000).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }) : ""}
                    </span>
                    {msg.fromMe && <CheckCircle2 size={10} className="text-[#25D366]" />}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Composer */}
      <MessageComposer
        onSend={handleSend}
        placeholder={name ? `Mensaje para ${name}...` : "Escribe tu mensaje..."}
        recipientName={name}
        disabled={!phone}
      />
    </div>
  );
}
