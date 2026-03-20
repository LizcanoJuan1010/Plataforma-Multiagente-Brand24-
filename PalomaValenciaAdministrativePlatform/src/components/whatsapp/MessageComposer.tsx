"use client";

import { useState, useRef, useCallback } from "react";
import { Send, Loader2 } from "lucide-react";
import { ComplianceBadge } from "./ComplianceBadge";
import { checkComplianceAction } from "@/lib/whatsappActions";
import type { ComplianceResult } from "@/types/whatsapp";

interface MessageComposerProps {
  onSend: (message: string) => Promise<void>;
  placeholder?: string;
  disabled?: boolean;
  recipientName?: string;
}

export function MessageComposer({ onSend, placeholder = "Escribe tu mensaje...", disabled = false, recipientName }: MessageComposerProps) {
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [compliance, setCompliance] = useState<ComplianceResult & { status: "idle" | "checking" | "done" }>({
    verdict: "APROBADO",
    reason: "",
    suggestions: "",
    status: "idle",
  });
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(null);

  const checkCompliance = useCallback(async (text: string) => {
    if (text.length < 10) {
      setCompliance({ verdict: "APROBADO", reason: "", suggestions: "", status: "idle" });
      return;
    }
    setCompliance(prev => ({ ...prev, status: "checking" }));
    try {
      const result = await checkComplianceAction(text);
      setCompliance({ ...result, status: "done" });
    } catch {
      setCompliance({ verdict: "APROBADO", reason: "", suggestions: "", status: "idle" });
    }
  }, []);

  const handleChange = (text: string) => {
    setMessage(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => checkCompliance(text), 1500);
  };

  const handleSend = async () => {
    if (!message.trim() || sending || disabled) return;
    if (compliance.status === "done" && compliance.verdict === "RECHAZADO") return;

    setSending(true);
    try {
      await onSend(message.trim());
      setMessage("");
      setCompliance({ verdict: "APROBADO", reason: "", suggestions: "", status: "idle" });
    } catch {
      // Error handled by parent
    } finally {
      setSending(false);
    }
  };

  const canSend = message.trim().length > 0 && !sending && !disabled &&
    !(compliance.status === "done" && compliance.verdict === "RECHAZADO");

  return (
    <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6 space-y-4">
      {recipientName && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-campaign-text-sec dark:text-slate-400 font-bold">Para:</span>
          <span className="text-sm font-black text-campaign-text dark:text-white">{recipientName}</span>
        </div>
      )}

      <div className="relative">
        <textarea
          value={message}
          onChange={(e) => handleChange(e.target.value)}
          placeholder={placeholder}
          disabled={disabled || sending}
          rows={4}
          maxLength={65536}
          className="w-full bg-gray-50/50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] rounded-2xl px-4 py-3 text-sm text-campaign-text dark:text-white placeholder-campaign-text-sec/50 dark:placeholder-slate-500 focus:ring-4 focus:ring-campaign-primary/10 dark:focus:ring-[#4A7AE5]/20 focus:border-campaign-primary dark:focus:border-[#4A7AE5] transition-all resize-none"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
        />
        <div className="absolute bottom-3 right-3 flex items-center gap-2">
          <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">{message.length}/65536</span>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <ComplianceBadge
          verdict={compliance.status === "idle" ? "idle" : compliance.status === "checking" ? "checking" : compliance.verdict}
          reason={compliance.reason}
          suggestions={compliance.suggestions}
          compact
        />

        <button
          onClick={handleSend}
          disabled={!canSend}
          className={`flex items-center gap-2 px-6 py-3 rounded-2xl font-black text-sm transition-all ${
            canSend
              ? "bg-gradient-to-r from-[#25D366] to-[#128C7E] text-white hover:shadow-lg hover:scale-[1.02]"
              : "bg-gray-100 dark:bg-[#1c2a47] text-gray-400 dark:text-slate-600 cursor-not-allowed"
          }`}
        >
          {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          Enviar
        </button>
      </div>

      {compliance.status === "done" && compliance.verdict !== "APROBADO" && (
        <ComplianceBadge
          verdict={compliance.verdict}
          reason={compliance.reason}
          suggestions={compliance.suggestions}
        />
      )}
    </div>
  );
}
