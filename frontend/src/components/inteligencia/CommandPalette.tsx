"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search, AlertTriangle, Network, Users, TrendingUp, Newspaper, ArrowRight,
  Building2, MessageCircle, Calendar, Sparkles, FileText, Briefcase,
} from "lucide-react";

interface Cmd {
  id: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  run: () => void;
  keywords?: string;
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  // Keyboard shortcut cmd/ctrl+k
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
        setQ("");
        setIdx(0);
      }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 50);
  }, [open]);

  const go = (path: string) => {
    setOpen(false);
    router.push(path);
  };

  const cmds: Cmd[] = [
    { id: "dashboard", label: "Dashboard principal", icon: <TrendingUp size={14} />, run: () => go("/dashboard"), keywords: "home inicio" },
    { id: "alertas", label: "Centro de alertas", hint: "/alertas", icon: <AlertTriangle size={14} />, run: () => go("/alertas") },
    { id: "briefing", label: "Briefing del día", hint: "/briefing", icon: <Newspaper size={14} />, run: () => go("/briefing"), keywords: "diario hoy resumen" },
    { id: "contactos", label: "Contactos críticos", hint: "/agentes-control/contactos-criticos", icon: <Network size={14} />, run: () => go("/agentes-control/contactos-criticos"), keywords: "pulpo nit entidades" },
    { id: "comparar", label: "Comparar candidatos", hint: "/inteligencia/comparar", icon: <Users size={14} />, run: () => go("/inteligencia/comparar") },
    { id: "monitor-fiscal", label: "Monitor fiscal", hint: "/agentes-control/monitor-fiscal", icon: <Briefcase size={14} />, run: () => go("/agentes-control/monitor-fiscal") },
    { id: "anomalias", label: "Anomalías fiscales", hint: "/agentes-control/anomalias-fiscales", icon: <AlertTriangle size={14} />, run: () => go("/agentes-control/anomalias-fiscales") },
    { id: "candidatos", label: "Inteligencia de candidatos", hint: "/inteligencia", icon: <Users size={14} />, run: () => go("/inteligencia"), keywords: "perfiles" },
    { id: "calendario", label: "Calendario", hint: "/calendario", icon: <Calendar size={14} />, run: () => go("/calendario") },
    { id: "chat", label: "Chat orquestador", hint: "/inteligencia/chat", icon: <MessageCircle size={14} />, run: () => go("/inteligencia/chat") },
    { id: "astrologia", label: "Astrología", hint: "/astrologia", icon: <Sparkles size={14} />, run: () => go("/astrologia") },
    { id: "redes-sociales", label: "Redes sociales", hint: "/redes-sociales", icon: <MessageCircle size={14} />, run: () => go("/redes-sociales") },
    { id: "comentarios", label: "Comentarios", hint: "/comentarios", icon: <MessageCircle size={14} />, run: () => go("/comentarios") },
    { id: "agentes-juridicos", label: "Agentes jurídicos", hint: "/agentes-juridicos", icon: <FileText size={14} />, run: () => go("/agentes-juridicos") },
    { id: "tickets", label: "Tickets", hint: "/tickets", icon: <Building2 size={14} />, run: () => go("/tickets") },
    { id: "salud", label: "Salud 360", hint: "/salud", icon: <Sparkles size={14} />, run: () => go("/salud") },
  ];

  const filtered = q.trim()
    ? cmds.filter(c => {
        const needle = q.toLowerCase();
        return c.label.toLowerCase().includes(needle) ||
               c.id.toLowerCase().includes(needle) ||
               (c.keywords || "").toLowerCase().includes(needle) ||
               (c.hint || "").toLowerCase().includes(needle);
      })
    : cmds;

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-start justify-center pt-[10vh] px-3"
      onClick={() => setOpen(false)}>
      <div className="bg-[#0f172a] border border-cyan-500/30 rounded-2xl w-full max-w-xl shadow-2xl shadow-cyan-500/10 overflow-hidden"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-800">
          <Search size={16} className="text-cyan-400" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => { setQ(e.target.value); setIdx(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setIdx(Math.min(filtered.length - 1, idx + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setIdx(Math.max(0, idx - 1)); }
              else if (e.key === "Enter") { e.preventDefault(); filtered[idx]?.run(); }
            }}
            placeholder="Saltar a… (alertas, presupuesto, comparar, etc.)"
            className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 outline-none"
          />
          <kbd className="text-[10px] font-mono bg-slate-800 text-slate-400 px-1.5 py-0.5 rounded">ESC</kbd>
        </div>

        <div className="max-h-[50vh] overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <p className="text-xs text-slate-500 italic p-4 text-center">Sin resultados.</p>
          ) : (
            filtered.map((c, i) => (
              <button
                key={c.id}
                onClick={c.run}
                onMouseEnter={() => setIdx(i)}
                className={`w-full flex items-center gap-3 px-4 py-2 text-left transition-colors ${
                  i === idx ? "bg-cyan-500/10 text-cyan-100" : "text-slate-300 hover:bg-slate-800/50"
                }`}
              >
                <span className={i === idx ? "text-cyan-300" : "text-slate-500"}>{c.icon}</span>
                <span className="flex-1 text-sm">{c.label}</span>
                {c.hint && <code className="text-[10px] text-slate-500 hidden sm:inline">{c.hint}</code>}
                <ArrowRight size={12} className={i === idx ? "text-cyan-300" : "text-transparent"} />
              </button>
            ))
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-800 flex items-center gap-3 text-[10px] text-slate-500">
          <span><kbd className="font-mono bg-slate-800 px-1 rounded">↑↓</kbd> navegar</span>
          <span><kbd className="font-mono bg-slate-800 px-1 rounded">↵</kbd> abrir</span>
          <span className="ml-auto opacity-60">cmd+K</span>
        </div>
      </div>
    </div>
  );
}
