"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import { CalendarPlus, X, Check, Loader2 } from "lucide-react";
import type { ChatMessage as ChatMessageType } from "@/types/paloma-os";
import { ToolPipeline } from "./ToolPipeline";
import { MessageFileChips } from "./FileAttachment";

const BACKEND = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

interface ChatMessageProps {
  message: ChatMessageType;
  isLast?: boolean;
  isStreaming?: boolean;
}

export function ChatMessage({ message, isLast, isStreaming }: ChatMessageProps) {
  const showCursor = isLast && isStreaming;
  const isComplete = message.role === "assistant" && message.content && !showCursor;

  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] px-4 py-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20">
          <p className="text-sm text-white whitespace-pre-wrap">{message.content}</p>
          {message.files && <MessageFileChips files={message.files} />}
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <div className="max-w-[85%] min-w-0">
        {message.tools && message.tools.length > 0 && (
          <ToolPipeline tools={message.tools} />
        )}
        {message.content ? (
          <div className="px-4 py-3 rounded-2xl bg-[#0f1729] border border-[#1e3054] transition-all duration-150">
            <div className="text-sm text-white prose prose-invert prose-sm max-w-none prose-p:my-1 prose-headings:my-2 prose-ul:my-1 prose-ol:my-1 prose-li:my-0.5 prose-pre:bg-[#080E1A] prose-pre:border prose-pre:border-[#1e3054] prose-code:text-cyan-300">
              <ReactMarkdown skipHtml>{message.content}</ReactMarkdown>
              {showCursor && <TypingCursor />}
            </div>
            {isComplete && <QuickEventButton messageContent={message.content} />}
          </div>
        ) : showCursor ? (
          <div className="px-4 py-3 rounded-2xl bg-[#0f1729] border border-[#1e3054]">
            <TypingCursor />
          </div>
        ) : null}
      </div>
    </div>
  );
}

// ─── Quick Event Creator ───

function QuickEventButton({ messageContent }: { messageContent: string }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState({
    title: "",
    date: "",
    time: "",
    description: "",
    link: "",
    category: "tarea",
  });

  function extractSuggestion() {
    // Try to extract a title from the first line or a summary
    const firstLine = messageContent.split("\n").find(l => l.trim().length > 5) || "";
    const clean = firstLine.replace(/^[#*\->\s]+/, "").trim();
    const title = clean.length > 60 ? clean.slice(0, 57) + "..." : clean;

    // Try to find a date pattern YYYY-MM-DD
    const dateMatch = messageContent.match(/\d{4}-\d{2}-\d{2}/);

    // Try to find a URL
    const urlMatch = messageContent.match(/https?:\/\/[^\s)]+/);

    setForm({
      title: title || "",
      date: dateMatch?.[0] || "",
      time: "",
      description: "",
      link: urlMatch?.[0] || "",
      category: urlMatch ? "reunion" : "tarea",
    });
  }

  function handleOpen() {
    extractSuggestion();
    setOpen(true);
  }

  async function handleSave() {
    if (!form.title.trim() || !form.date) return;
    setSaving(true);
    try {
      const res = await fetch(`${BACKEND}/api/calendar/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (res.ok) {
        setSaved(true);
        setTimeout(() => { setOpen(false); setSaved(false); }, 1500);
      }
    } finally {
      setSaving(false);
    }
  }

  if (saved) {
    return (
      <div className="mt-2 pt-2 border-t border-[#1e3054]/50 flex items-center gap-1.5">
        <Check size={12} className="text-emerald-400" />
        <span className="text-[10px] text-emerald-400 font-bold">Evento creado</span>
      </div>
    );
  }

  if (!open) {
    return (
      <div className="mt-2 pt-2 border-t border-[#1e3054]/50">
        <button
          onClick={handleOpen}
          className="flex items-center gap-1.5 text-[10px] text-slate-500 hover:text-cyan-400 transition-colors group"
        >
          <CalendarPlus size={12} className="group-hover:text-cyan-400" />
          <span className="font-bold">Agendar evento</span>
        </button>
      </div>
    );
  }

  return (
    <div className="mt-2 pt-2 border-t border-[#1e3054]/50 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Nuevo evento</span>
        <button onClick={() => setOpen(false)} className="p-0.5 hover:bg-white/5 rounded">
          <X size={12} className="text-slate-600" />
        </button>
      </div>

      <input
        type="text"
        placeholder="Titulo *"
        value={form.title}
        onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
        className="w-full px-3 py-1.5 rounded-lg bg-[#080E1A] border border-[#1e3054] text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/40"
      />

      <div className="flex gap-2">
        <input
          type="date"
          value={form.date}
          onChange={e => setForm(p => ({ ...p, date: e.target.value }))}
          className="flex-1 px-3 py-1.5 rounded-lg bg-[#080E1A] border border-[#1e3054] text-xs text-white focus:outline-none focus:border-cyan-500/40"
        />
        <input
          type="time"
          value={form.time}
          onChange={e => setForm(p => ({ ...p, time: e.target.value }))}
          className="w-24 px-3 py-1.5 rounded-lg bg-[#080E1A] border border-[#1e3054] text-xs text-white focus:outline-none focus:border-cyan-500/40"
        />
        <select
          value={form.category}
          onChange={e => setForm(p => ({ ...p, category: e.target.value }))}
          className="w-24 px-2 py-1.5 rounded-lg bg-[#080E1A] border border-[#1e3054] text-xs text-white focus:outline-none cursor-pointer"
        >
          <option value="reunion">Reunion</option>
          <option value="tarea">Tarea</option>
          <option value="hito">Hito</option>
          <option value="otro">Otro</option>
        </select>
      </div>

      <input
        type="url"
        placeholder="Link (Zoom, Meet...)"
        value={form.link}
        onChange={e => setForm(p => ({ ...p, link: e.target.value }))}
        className="w-full px-3 py-1.5 rounded-lg bg-[#080E1A] border border-[#1e3054] text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/40"
      />

      <div className="flex justify-end gap-2">
        <button
          onClick={() => setOpen(false)}
          className="px-3 py-1.5 text-[10px] font-bold text-slate-500 hover:text-white rounded-lg transition-colors"
        >
          Cancelar
        </button>
        <button
          onClick={handleSave}
          disabled={saving || !form.title.trim() || !form.date}
          className="flex items-center gap-1 px-3 py-1.5 bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/30 text-cyan-400 text-[10px] font-black rounded-lg transition-colors disabled:opacity-30"
        >
          {saving ? <Loader2 size={10} className="animate-spin" /> : <CalendarPlus size={10} />}
          Crear
        </button>
      </div>
    </div>
  );
}

function TypingCursor() {
  return (
    <span className="inline-flex items-center ml-1 align-middle">
      <span
        className="inline-block w-[3px] h-[18px] rounded-full bg-cyan-400"
        style={{
          animation: "typing-blink 0.8s ease-in-out infinite",
        }}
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
