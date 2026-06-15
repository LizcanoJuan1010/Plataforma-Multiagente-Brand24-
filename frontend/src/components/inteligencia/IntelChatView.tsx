"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import {
  Send,
  Plus,
  Clock,
  Zap,
  Paperclip,
  X,
  ChevronDown,
  ChevronUp,
  Check,
  Filter,
  Brain,
  BookOpen,
  Sparkles,
  BarChart3,
  Shield,
  Scale,
  Megaphone,
  Palette,
  Search,
} from "lucide-react";
import { MarkdownRenderer } from "@/components/paloma-os/MarkdownRenderer";
import { GeneratedFileAttachment } from "@/components/paloma-os/GeneratedFileAttachment";
import type { AgentStep, ToolExecution, ChatMessage as ChatMessageType } from "@/types/paloma-os";
import { useOrchestratorChat } from "@/hooks/useOrchestratorChat";
import { useFileUpload } from "@/hooks/useFileUpload";
import { ThinkingIndicator } from "@/components/paloma-os/ThinkingIndicator";
import { PlanProgressBar } from "@/components/paloma-os/PlanProgressBar";
import { HistoryPanel } from "@/components/paloma-os/HistoryPanel";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import {
  FilePreviewList,
  DropZone,
  MessageFileChips,
} from "@/components/paloma-os/FileAttachment";

// ═══════════════════════════════════════════════════════════
//  PROFILES — Roles profesionales con skills y KB
// ═══════════════════════════════════════════════════════════

interface ProfileDef {
  id: string;
  name: string;
  emoji: string;
  color: string;
  role: string;
  skills: string[];
  divisions: string[];
  kb: string[];
  // §3.1 — Recomienda activar Modo profundo (thinking) cuando el usuario
  // selecciona EXCLUSIVAMENTE este perfil y el toggle está apagado. UX es no
  // intrusiva: solo un hint visual junto al botón Brain.
  recommendsThinking?: boolean;
}

const PROFILES: ProfileDef[] = [
  {
    id: "experto_ia",
    name: "Experto IA",
    emoji: "🧪",
    color: "#A855F7",
    role: "Orquestador inteligente objetivo. Responde de forma TECNICA, NEUTRAL y directa sin sesgo politico. Analiza datos, investiga con fuentes verificables y estructura respuestas claras. Si la tarea requiere politica, la aborda desde un analisis profesional. Coordina multiples agentes para tareas complejas: primero investiga, luego crea.",
    skills: ["Analisis objetivo", "Investigacion tecnica", "Coordinacion multi-agente", "RAG y documentos", "Respuestas estructuradas", "Sin sesgo politico"],
    divisions: ["soporte_war_room", "producto_estrategia", "contexto_relaciones"],
    kb: ["guia_plataforma.txt", "contexto_colombia_2026.txt", "info_practica.txt"],
  },
  {
    id: "creador_contenido",
    name: "Creador de Contenido",
    emoji: "✍️",
    color: "#EC4899",
    role: "Especialista en creacion de contenido multimedia. Redacta posts para redes sociales, genera imagenes con IA (generate_image), crea storyboards de video (generate_video_scenes), escribe guiones, disena conceptos creativos para pauta digital y adapta mensajes al tono de cada plataforma (TikTok, Instagram, YouTube, Twitter, WhatsApp).",
    skills: ["Redaccion para redes", "Generacion de imagenes IA", "Storyboards de video", "Guiones y libretos", "Pauta digital creativa", "Adaptacion por plataforma", "Thumbnails y portadas", "Comunicados de prensa"],
    divisions: ["contexto_relaciones", "paid_media"],
    kb: ["voz_paloma.txt", "perfil_paloma.txt", "faq_ciudadano.txt"],
  },
  {
    id: "estratega_politico",
    name: "Estratega Politico",
    emoji: "🏛️",
    color: "#8B5CF6",
    role: "Director de estrategia de campana electoral. Analiza tendencias de opinion publica, monitorea redes sociales, define estrategia diaria de comunicacion, coordina agenda y genera briefings ejecutivos. Conoce el perfil del candidato, sus posiciones y la coyuntura.",
    skills: ["Estrategia diaria", "Analisis de tendencias", "Briefing ejecutivo", "Monitoreo de redes", "Agenda y calendario", "Coordinacion de agentes"],
    divisions: ["producto_estrategia", "soporte_war_room"],
    kb: ["perfil_paloma.txt", "voz_paloma.txt", "contexto_colombia_2026.txt", "objeciones_y_defensas.txt"],
    recommendsThinking: true,
  },
  {
    id: "investigador",
    name: "Investigador OSINT",
    emoji: "🔬",
    color: "#06B6D4",
    role: "Investigador de inteligencia de fuentes abiertas. Realiza investigaciones multi-paso: busca en web, scraping de paginas, Google Trends, analiza entrevistas de YouTube, perfila actores politicos y genera reportes con datos cruzados de multiples fuentes.",
    skills: ["Investigacion profunda", "Web scraping (Firecrawl)", "Google Trends", "Perfilamiento OSINT", "Analisis de entrevistas", "Reportes con fuentes", "Verificacion de hechos"],
    divisions: ["soporte_war_room", "contexto_relaciones"],
    kb: ["contexto_colombia_2026.txt", "perfil_paloma.txt"],
    recommendsThinking: true,
  },
  {
    id: "analista_crisis",
    name: "Analista de Crisis",
    emoji: "🛡️",
    color: "#EF4444",
    role: "Especialista en gestion de crisis reputacional. Predice ataques con ventanas de 30min-72h, verifica hechos como abogado del diablo, gestiona fake news y coordina respuesta a incidentes. Monitorea ataques virales en redes sociales en tiempo real.",
    skills: ["Prediccion de crisis", "Fact-checking", "Respuesta a fake news", "Control de danos", "Monitoreo de ataques virales", "Comunicacion de crisis"],
    divisions: ["crisis_testing", "soporte_war_room"],
    kb: ["perfil_paloma.txt", "objeciones_y_defensas.txt", "contexto_colombia_2026.txt"],
    recommendsThinking: true,
  },
  {
    id: "abogado_electoral",
    name: "Abogado Electoral",
    emoji: "⚖️",
    color: "#3B82F6",
    role: "Jurista electoral colombiano. Monitorea legislacion, verifica compliance de contenido contra regulaciones CNE y Ley 996, detecta riesgos legales, busca fuentes juridicas y prepara comunicaciones legales para el equipo de la campana.",
    skills: ["Compliance CNE", "Ley 996", "Fuentes juridicas", "Riesgos legales", "Comunicaciones legales", "Contratos SECOP"],
    divisions: ["juridico_legal", "soporte_war_room"],
    kb: ["marco_juridico_electoral.txt", "contexto_colombia_2026.txt"],
    recommendsThinking: true,
  },
  {
    id: "analista_financiero",
    name: "Analista Financiero",
    emoji: "💰",
    color: "#059669",
    role: "Analista de control fiscal y contractual. Monitorea contratos publicos en SECOP II, detecta irregularidades y anomalias, genera alertas por niveles de riesgo, cruza datos de contratistas y prepara reportes fiscales.",
    skills: ["Contratos SECOP II", "Deteccion de anomalias", "Alertas de riesgo", "Cruce de contratistas", "Reportes fiscales", "datos.gov.co"],
    divisions: ["soporte_war_room"],
    kb: [],
    recommendsThinking: true,
  },
  {
    id: "medico_integral",
    name: "Medico Integral",
    emoji: "🏥",
    color: "#10B981",
    role: "Sistema medico con 9 especialidades: medicina interna, farmacologia, nutricion, medicina integrativa, prevencion, analisis del sector salud colombiano y navegacion del sistema (EPS, PBS, MIPRES).",
    skills: ["Consulta medica", "Interacciones medicamentosas", "Nutricion clinica", "Medicina preventiva", "Sistema salud colombiano", "Medicina integrativa"],
    divisions: [],
    kb: [],
  },
  {
    id: "astrologo",
    name: "Astrologo",
    emoji: "✨",
    color: "#F59E0B",
    role: "Astrologo profesional con 7 especialidades: carta natal (Urania), transitos (Kronos), sinastria (Eros), consejo diario (Helios), astrologia mundana (Gaia) y horaria (Pythia). Enfoque arquetipico junguiano.",
    skills: ["Carta natal", "Transitos", "Sinastria", "Consejo diario", "Astrologia mundana", "Astrologia horaria"],
    divisions: [],
    kb: [],
  },
  {
    id: "asistente_general",
    name: "Asistente General",
    emoji: "🤖",
    color: "#6B7280",
    role: "Asistente de la plataforma PalomaOS. Guia al usuario paso a paso, explica funcionalidades, responde preguntas sobre como usar el sistema y genera resumenes ejecutivos.",
    skills: ["Guia de plataforma", "Soporte al usuario", "Preguntas generales", "Resumen ejecutivo"],
    divisions: ["soporte_war_room"],
    kb: ["guia_plataforma.txt", "info_practica.txt", "faq_ciudadano.txt"],
  },
];

const ALL_PROFILE_IDS = PROFILES.map((p) => p.id);

// RAG categories for document filtering
const RAG_CATS = [
  { id: "general", name: "General", emoji: "📄" },
  { id: "guias_clinicas", name: "Guias Clinicas", emoji: "📘" },
  { id: "protocolos", name: "Protocolos", emoji: "📋" },
  { id: "medicamentos", name: "Medicamentos", emoji: "💊" },
  { id: "legislacion", name: "Legislacion", emoji: "📜" },
  { id: "investigacion", name: "Investigacion", emoji: "🔬" },
  { id: "formatos", name: "Formatos", emoji: "📑" },
];

// Generation capabilities
const GEN_CAPS = [
  { id: "generate_image", name: "Generar Imagenes", emoji: "🖼️", description: "Crea imagenes con IA (Flux, DALL-E)" },
  { id: "generate_video", name: "Generar Video", emoji: "🎬", description: "Crea clips y videos con IA" },
];
const ALL_GEN_IDS = GEN_CAPS.map((g) => g.id);

interface ChatFilters {
  profiles: string[];
  ragCategories: string[];
  generation: string[];
}

const ALL_RAG_IDS = RAG_CATS.map((r) => r.id);

const defaultFilters = (): ChatFilters => ({
  profiles: [...ALL_PROFILE_IDS],
  ragCategories: [...ALL_RAG_IDS],
  generation: [...ALL_GEN_IDS],
});

const isFiltered = (f: ChatFilters) =>
  f.profiles.length < ALL_PROFILE_IDS.length ||
  f.ragCategories.length < ALL_RAG_IDS.length ||
  f.generation.length < ALL_GEN_IDS.length;

// Derive divisions and KB from active profiles
function getActiveDivisions(f: ChatFilters): string[] {
  const divs = new Set<string>();
  for (const p of PROFILES) {
    if (f.profiles.includes(p.id)) p.divisions.forEach((d) => divs.add(d));
  }
  return Array.from(divs);
}

function getActiveKB(f: ChatFilters): string[] {
  const kbs = new Set<string>();
  for (const p of PROFILES) {
    if (f.profiles.includes(p.id)) p.kb.forEach((k) => kbs.add(k));
  }
  return Array.from(kbs);
}

function getActiveRoles(f: ChatFilters): string[] {
  return PROFILES.filter((p) => f.profiles.includes(p.id)).map((p) => `[${p.name}]: ${p.role}`);
}

// ═══════════════════════════════════════════════════════════
//  TOOL ICONS
// ═══════════════════════════════════════════════════════════

const TOOL_ICONS: Record<string, string> = {
  web_search: "M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z",
  read_file: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
  google_trends: "M3 17l6-6 4 4 8-8M17 7h4v4",
  generate_chart: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
  save_memory: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2",
  search_news: "M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2",
  analyze_actor: "M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z",
  social_search: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z",
  firecrawl_scrape: "M12 21a9.004 9.004 0 008.716-6.747M12 21a9.004 9.004 0 01-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3",
  detect_anomalies: "M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z",
  search_contracts: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
  search_legal_sources: "M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3",
};

const DEFAULT_TOOL_ICON = "M13 10V3L4 14h7v7l9-11h-7z";

// ═══════════════════════════════════════════════════════════
//  TOOL ITEM (animated)
// ═══════════════════════════════════════════════════════════

function ToolItem({ tool, index }: { tool: ToolExecution; index: number }) {
  const [vis, setVis] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setVis(true), index * 80);
    return () => clearTimeout(t);
  }, [index]);

  return (
    <div
      className={`flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs transition-all duration-300 ${
        vis ? "opacity-100 translate-x-0" : "opacity-0 -translate-x-3"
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

// ═══════════════════════════════════════════════════════════
//  AGENT PIPELINE CARD
// ═══════════════════════════════════════════════════════════

function AgentCard({ step, isLast, isStreaming, userId }: { step: AgentStep; isLast: boolean; isStreaming: boolean; userId: string }) {
  const [vis, setVis] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const showCursor = step.status === "active" && isStreaming;

  useEffect(() => {
    const t = setTimeout(() => setVis(true), 100);
    return () => clearTimeout(t);
  }, []);

  // Auto-collapse intermediate completed agents
  useEffect(() => {
    if (!isLast && step.status === "completed") setExpanded(false);
  }, [isLast, step.status]);

  return (
    <div className={`transition-all duration-500 ease-out ${vis ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"}`}>
      <div className="rounded-xl border overflow-hidden min-w-0" style={{ borderColor: `${step.agent_color}30`, backgroundColor: `${step.agent_color}08` }}>
        {/* Header */}
        <button
          onClick={() => setExpanded(!expanded)}
          className="w-full flex items-center gap-3 px-4 py-3 border-b min-w-0"
          style={{ borderColor: `${step.agent_color}20` }}
        >
          <div className="w-8 h-8 rounded-lg flex items-center justify-center text-lg shrink-0" style={{ backgroundColor: `${step.agent_color}20` }}>
            {step.agent_emoji}
          </div>
          <div className="min-w-0 flex-1 text-left">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-white truncate">{step.agent_name}</span>
              {step.status === "active" && <span className="w-2 h-2 rounded-full animate-pulse shrink-0" style={{ backgroundColor: step.agent_color }} />}
              {step.status === "completed" && (
                <svg className="w-4 h-4 text-green-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              )}
              {step.status === "pending" && <span className="text-[10px] text-slate-500 font-medium px-1.5 py-0.5 rounded bg-slate-800 shrink-0">en espera</span>}
            </div>
            <p className="text-[11px] text-slate-400 truncate">{step.task}</p>
          </div>
          <svg className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>

        {expanded && (
          <>
            {/* Tools */}
            {step.tools.length > 0 && (
              <div className="px-4 py-2 space-y-1.5">
                {step.tools.map((tool, i) => <ToolItem key={`${tool.name}-${i}`} tool={tool} index={i} />)}
              </div>
            )}

            {/* Response */}
            {step.response && (
              <div className="px-4 py-3 border-t min-w-0 overflow-hidden" style={{ borderColor: `${step.agent_color}15` }}>
                <div className="chat-prose chat-message-content min-w-0 overflow-hidden">
                  <MarkdownRenderer>{step.response}</MarkdownRenderer>
                  {showCursor && <TypingCursor />}
                </div>
              </div>
            )}

            {/* Documentos .docx generados — chips de descarga */}
            {step.generatedFiles && step.generatedFiles.length > 0 && (
              <div className="flex flex-wrap gap-2 px-4 py-3 border-t" style={{ borderColor: `${step.agent_color}15` }}>
                {step.generatedFiles.map((f) => (
                  <GeneratedFileAttachment key={f.file_id} attachment={f} userId={userId} />
                ))}
              </div>
            )}

            {/* Active no response */}
            {step.status === "active" && !step.response && step.tools.length === 0 && (
              <div className="px-4 py-3">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <div className="w-3 h-3 border-[1.5px] border-cyan-400 border-t-transparent rounded-full animate-spin" />
                  <span>Procesando...</span>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Connector */}
      {!isLast && step.status === "completed" && (
        <div className="flex justify-center py-1">
          <div className="w-px h-4 border-l-2 border-dashed border-slate-700" />
        </div>
      )}
    </div>
  );
}

function TypingCursor() {
  return (
    <span className="inline-flex items-center ml-1 align-middle">
      <span className="inline-block w-[3px] h-[18px] rounded-full bg-cyan-400" style={{ animation: "typing-blink 0.8s ease-in-out infinite" }} />
      <style jsx>{`@keyframes typing-blink { 0%, 100% { opacity: 1; } 50% { opacity: 0.15; } }`}</style>
    </span>
  );
}

// ═══════════════════════════════════════════════════════════
//  FEEDBACK BAR (§4.1) — 👍/👎 + comentario opcional bajo cada respuesta
// ═══════════════════════════════════════════════════════════

function FeedbackBar({ jobId, userId }: { jobId: string; userId: string }) {
  const [rating, setRating] = useState<"up" | "down" | null>(null);
  const [showCommentBox, setShowCommentBox] = useState(false);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [saved, setSaved] = useState(false);

  const submit = async (r: "up" | "down", text?: string) => {
    if (sending) return;
    setSending(true);
    try {
      const res = await fetch(`${getSSEBaseUrl()}/api/chat/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ job_id: jobId, user_id: userId, rating: r, comment: text }),
      });
      if (res.ok) {
        setRating(r);
        setSaved(true);
        if (!text) setShowCommentBox(r === "down"); // pedir comentario solo en 👎
      }
    } catch { /* no-fail UI */ }
    finally { setSending(false); }
  };

  if (saved && !showCommentBox) {
    return (
      <div className="flex items-center gap-2 pl-2 text-[11px] text-slate-500">
        <span>{rating === "up" ? "👍" : "👎"}</span>
        <span>Gracias por tu feedback</span>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2 pl-2 pt-1">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => submit("up")}
          disabled={sending || rating !== null}
          title="Esta respuesta fue útil"
          className={`w-7 h-7 rounded-md flex items-center justify-center text-xs transition-colors ${
            rating === "up"
              ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
              : "text-slate-500 hover:text-emerald-300 hover:bg-emerald-500/10 border border-transparent"
          }`}
        >
          👍
        </button>
        <button
          type="button"
          onClick={() => submit("down")}
          disabled={sending || rating !== null}
          title="Esta respuesta no fue útil"
          className={`w-7 h-7 rounded-md flex items-center justify-center text-xs transition-colors ${
            rating === "down"
              ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
              : "text-slate-500 hover:text-rose-300 hover:bg-rose-500/10 border border-transparent"
          }`}
        >
          👎
        </button>
      </div>
      {showCommentBox && (
        <div className="flex flex-1 gap-2 items-start">
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="¿Qué falló o qué esperabas? (opcional)"
            rows={1}
            className="flex-1 min-w-0 bg-[#080E1A] border border-rose-500/30 rounded-lg px-2 py-1 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-rose-400/50 resize-none max-h-24"
            disabled={sending}
          />
          <button
            type="button"
            onClick={async () => {
              if (rating) {
                await submit(rating, comment.trim() || undefined);
                setShowCommentBox(false);
              }
            }}
            disabled={sending}
            className="text-xs px-2 py-1 rounded-md bg-rose-500/20 text-rose-200 border border-rose-500/40 hover:bg-rose-500/30 disabled:opacity-50"
          >
            Enviar
          </button>
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
//  PLUS MENU (file upload + filters)
// ═══════════════════════════════════════════════════════════

function PlusMenu({
  onFiles,
  disabled,
  canAttach,
  filters,
  onFilters,
}: {
  onFiles: (f: FileList) => void;
  disabled: boolean;
  canAttach: boolean;
  filters: ChatFilters;
  onFilters: (f: ChatFilters) => void;
}) {
  const [open, setOpen] = useState(false);
  const [showProfiles, setShowProfiles] = useState(false);
  const [showRag, setShowRag] = useState(false);
  const [showGen, setShowGen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);

  const toggleProfile = (id: string) => {
    const cur = filters.profiles;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    if (next.length === 0) return;
    onFilters({ ...filters, profiles: next });
  };

  const toggleRag = (id: string) => {
    const cur = filters.ragCategories;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    if (next.length === 0) return;
    onFilters({ ...filters, ragCategories: next });
  };

  const toggleGen = (id: string) => {
    const cur = filters.generation;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    onFilters({ ...filters, generation: next });
  };

  const allProfiles = filters.profiles.length === ALL_PROFILE_IDS.length;
  const allRag = filters.ragCategories.length === ALL_RAG_IDS.length;
  const allGen = filters.generation.length === ALL_GEN_IDS.length;
  const filtered = isFiltered(filters);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => !disabled && setOpen(!open)}
        disabled={disabled}
        className={`shrink-0 w-10 h-10 rounded-xl flex items-center justify-center transition-all duration-200 ${
          open
            ? "bg-cyan-500/20 text-cyan-400 border border-cyan-500/40"
            : filtered
            ? "bg-violet-500/15 text-violet-400 border border-violet-500/30 hover:bg-violet-500/25"
            : "text-slate-400 hover:text-cyan-400 hover:bg-cyan-500/10 border border-transparent"
        } disabled:opacity-30`}
      >
        <Plus size={18} className={open ? "rotate-45 transition-transform" : "transition-transform"} />
      </button>

      {filtered && !open && (
        <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-violet-500 text-[9px] text-white flex items-center justify-center font-bold border border-[#0B1120]">
          <Filter size={8} />
        </span>
      )}

      <input ref={fileRef} type="file" multiple accept=".pdf,.docx,.doc,.txt,.csv,.md,.png,.jpg,.jpeg,.webp,.gif,.xlsx,.xls,.pptx,.ppt" className="hidden" onChange={(e) => { if (e.target.files?.length) { onFiles(e.target.files); e.target.value = ""; } setOpen(false); }} />

      {open && (
        <div className="absolute bottom-12 left-0 w-[320px] max-h-[75vh] overflow-y-auto bg-[#0d1526] border border-[#1e3054] rounded-2xl shadow-2xl shadow-black/40 z-50">
          {/* Upload */}
          <button onClick={() => { fileRef.current?.click(); }} disabled={!canAttach} className="w-full flex items-center gap-3 px-4 py-3 text-sm text-slate-300 hover:bg-white/5 hover:text-white transition-colors disabled:opacity-40 border-b border-[#1e3054]">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/10 flex items-center justify-center"><Paperclip size={14} className="text-cyan-400" /></div>
            <div className="text-left">
              <p className="font-medium">Subir archivo</p>
              <p className="text-[10px] text-slate-500">PDF, DOC, imagenes, CSV</p>
            </div>
          </button>

          {/* ── Perfiles (collapsible) ── */}
          <button
            onClick={() => setShowProfiles(!showProfiles)}
            className="w-full px-4 py-2.5 flex items-center justify-between border-b border-[#1e3054]/50 hover:bg-white/[0.02] transition-colors"
          >
            <div className="flex items-center gap-2">
              <Brain size={13} className="text-violet-400" />
              <span className="text-[11px] font-semibold text-slate-300">Perfiles</span>
              {!allProfiles && <span className="text-[9px] px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300">{filters.profiles.length}</span>}
              {allProfiles && <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-700 text-slate-400">Todos</span>}
            </div>
            <ChevronDown size={14} className={`text-slate-500 transition-transform ${showProfiles ? "rotate-180" : ""}`} />
          </button>
          {showProfiles && (
            <div className="px-3 py-2 space-y-0.5 border-b border-[#1e3054]/50">
              <button
                onClick={(e) => { e.stopPropagation(); onFilters({ ...filters, profiles: allProfiles ? [ALL_PROFILE_IDS[0]] : [...ALL_PROFILE_IDS] }); }}
                className="w-full text-left px-2.5 py-1 text-[10px] text-slate-500 hover:text-cyan-400 transition-colors"
              >
                {allProfiles ? "Limpiar seleccion" : "Seleccionar todos"}
              </button>
              {PROFILES.map((p) => {
                const on = filters.profiles.includes(p.id);
                return (
                  <button
                    key={p.id}
                    onClick={() => toggleProfile(p.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs transition-all ${
                      on ? "bg-white/5 text-white" : "text-slate-500 hover:text-slate-300 hover:bg-white/[0.02]"
                    }`}
                  >
                    <div
                      className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                        on ? "border-transparent" : "border-slate-600"
                      }`}
                      style={on ? { backgroundColor: p.color } : {}}
                    >
                      {on && <Check size={9} className="text-white" />}
                    </div>
                    <span className="text-sm shrink-0">{p.emoji}</span>
                    <div className="flex-1 text-left min-w-0">
                      <span className="font-semibold truncate block text-[11px]">{p.name}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* ── RAG Documentos (collapsible) ── */}
          <button
            onClick={() => setShowRag(!showRag)}
            className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-white/[0.02] transition-colors"
          >
            <div className="flex items-center gap-2">
              <BookOpen size={13} className="text-emerald-400" />
              <span className="text-[11px] font-semibold text-slate-300">Documentos RAG</span>
              {!allRag && <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">{filters.ragCategories.length}</span>}
              {allRag && <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-700 text-slate-400">Todas</span>}
            </div>
            <ChevronDown size={14} className={`text-slate-500 transition-transform ${showRag ? "rotate-180" : ""}`} />
          </button>
          {showRag && (
            <div className="px-3 py-2 space-y-0.5">
              <button
                onClick={(e) => { e.stopPropagation(); onFilters({ ...filters, ragCategories: allRag ? [ALL_RAG_IDS[0]] : [...ALL_RAG_IDS] }); }}
                className="w-full text-left px-2.5 py-1 text-[10px] text-slate-500 hover:text-cyan-400 transition-colors"
              >
                {allRag ? "Limpiar seleccion" : "Seleccionar todas"}
              </button>
              {RAG_CATS.map((r) => {
                const on = filters.ragCategories.includes(r.id);
                return (
                  <button
                    key={r.id}
                    onClick={() => toggleRag(r.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs transition-all ${
                      on ? "bg-white/5 text-white" : "text-slate-500 hover:text-slate-300 hover:bg-white/[0.02]"
                    }`}
                  >
                    <div className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-colors ${on ? "bg-emerald-500 border-emerald-500" : "border-slate-600"}`}>
                      {on && <Check size={9} className="text-white" />}
                    </div>
                    <span className="text-sm shrink-0">{r.emoji}</span>
                    <span className="font-medium truncate text-[11px]">{r.name}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* ── Generacion (collapsible) ── */}
          <button
            onClick={() => setShowGen(!showGen)}
            className="w-full px-4 py-2.5 flex items-center justify-between border-t border-[#1e3054] hover:bg-white/[0.02] transition-colors"
          >
            <div className="flex items-center gap-2">
              <Sparkles size={13} className="text-amber-400" />
              <span className="text-[11px] font-semibold text-slate-300">Generacion</span>
              {filters.generation.length > 0 && (
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                  {filters.generation.length === ALL_GEN_IDS.length ? "Activo" : filters.generation.length}
                </span>
              )}
            </div>
            <ChevronDown size={14} className={`text-slate-500 transition-transform ${showGen ? "rotate-180" : ""}`} />
          </button>
          {showGen && (
            <div className="px-3 py-2 space-y-1 border-t border-[#1e3054]/30">
              {GEN_CAPS.map((g) => {
                const on = filters.generation.includes(g.id);
                return (
                  <button
                    key={g.id}
                    onClick={() => toggleGen(g.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs transition-all ${
                      on ? "bg-amber-500/5 text-white border border-amber-500/15" : "text-slate-500 hover:text-slate-300 hover:bg-white/[0.02] border border-transparent"
                    }`}
                  >
                    <div className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-colors ${on ? "bg-amber-500 border-amber-500" : "border-slate-600"}`}>
                      {on && <Check size={9} className="text-white" />}
                    </div>
                    <span className="text-sm shrink-0">{g.emoji}</span>
                    <div className="flex-1 text-left min-w-0">
                      <span className="font-semibold truncate block text-[11px]">{g.name}</span>
                      <span className="text-[10px] text-slate-600 block truncate">{g.description}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Reset */}
          {filtered && (
            <div className="px-4 py-2 border-t border-[#1e3054] bg-violet-500/5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-violet-400 font-medium">Filtros activos</span>
                <button onClick={() => onFilters(defaultFilters())} className="text-[10px] text-slate-500 hover:text-white transition-colors flex items-center gap-1">
                  <X size={10} /> Restablecer
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
//  QUICK ACTIONS — contextualized to modules
// ═══════════════════════════════════════════════════════════

const QUICK_ACTIONS = [
  { emoji: "📊", text: "Investiga tendencias", category: "intel" },
  { emoji: "✍️", text: "Crea contenido", category: "comunicacion" },
  { emoji: "🎬", text: "Planea un video", category: "comunicacion" },
  { emoji: "🔍", text: "Analiza un actor politico", category: "intel" },
  { emoji: "🛡️", text: "Detecta una crisis potencial", category: "crisis" },
  { emoji: "⚖️", text: "Revisa compliance electoral", category: "legal" },
  { emoji: "📡", text: "Escanea redes sociales", category: "redes" },
  { emoji: "📋", text: "Genera un resumen ejecutivo", category: "war_room" },
];

// ═══════════════════════════════════════════════════════════
//  MAIN COMPONENT
// ═══════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════
//  AGENT ACTIVITY PANEL — live summary below header
// ═══════════════════════════════════════════════════════════

function AgentActivityPanel({ steps, isStreaming }: { steps: AgentStep[]; isStreaming: boolean }) {
  const [expanded, setExpanded] = useState(true);

  if (steps.length === 0 && !isStreaming) return null;

  const completed = steps.filter((s) => s.status === "completed").length;
  const active = steps.find((s) => s.status === "active");
  const total = steps.length;
  const allDone = completed === total && total > 0 && !isStreaming;
  const progress = total > 0 ? Math.round((completed / total) * 100) : 0;

  return (
    <div className="shrink-0 border-b border-[#1e3054] bg-[#080E1A]/80 backdrop-blur-sm min-w-0 overflow-hidden">
      <div className="max-w-3xl mx-auto px-4 sm:px-5">
        {/* Summary bar — always visible */}
        <button
          onClick={() => setExpanded(!expanded)}
          className="w-full flex items-center gap-3 py-2.5 min-w-0"
        >
          {/* Status indicator */}
          <div className="relative shrink-0">
            {allDone ? (
              <div className="w-7 h-7 rounded-lg bg-emerald-500/15 flex items-center justify-center">
                <svg className="w-4 h-4 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </div>
            ) : (
              <div className="w-7 h-7 rounded-lg bg-cyan-500/10 flex items-center justify-center">
                <div className="w-3.5 h-3.5 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
              </div>
            )}
          </div>

          {/* Text */}
          <div className="flex-1 min-w-0 text-left">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold text-white truncate">
                {allDone
                  ? `${total} agente${total > 1 ? "s" : ""} completado${total > 1 ? "s" : ""}`
                  : active
                  ? active.agent_name
                  : "Preparando agentes..."}
              </span>
              {!allDone && active && (
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse shrink-0" />
              )}
            </div>
            {!allDone && active && (
              <p className="text-[10px] text-slate-500 truncate">{active.task}</p>
            )}
          </div>

          {/* Agent avatars */}
          <div className="flex items-center -space-x-1.5 shrink-0">
            {steps.map((s, i) => (
              <div
                key={s.agent_id + i}
                className={`w-6 h-6 rounded-md flex items-center justify-center text-[10px] border-2 border-[#080E1A] transition-all duration-300 ${
                  s.status === "completed"
                    ? "bg-emerald-500/20"
                    : s.status === "active"
                    ? "bg-cyan-500/20 scale-110 z-10"
                    : "bg-slate-800/80"
                }`}
                title={s.agent_name}
              >
                {s.agent_emoji}
              </div>
            ))}
          </div>

          {/* Progress + chevron */}
          <div className="flex items-center gap-2 shrink-0">
            <span className={`text-[10px] font-bold ${allDone ? "text-emerald-400" : "text-cyan-400"}`}>
              {completed}/{total}
            </span>
            <ChevronDown size={14} className={`text-slate-500 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
          </div>
        </button>

        {/* Progress bar */}
        <div className="h-[2px] -mx-4 sm:-mx-5 bg-slate-800 overflow-hidden">
          <div
            className={`h-full transition-all duration-700 ease-out ${allDone ? "bg-emerald-500" : "bg-gradient-to-r from-cyan-500 to-violet-500"}`}
            style={{ width: `${allDone ? 100 : progress}%` }}
          />
        </div>

        {/* Expanded details */}
        {expanded && (
          <div className="py-2.5 space-y-1.5 animate-in slide-in-from-top-1 duration-200">
            {steps.map((s, i) => {
              const isDone = s.status === "completed";
              const isActive = s.status === "active";
              const isPending = s.status === "pending";
              const activeTools = s.tools.filter((t) => t.status === "running");
              const doneTools = s.tools.filter((t) => t.status === "done");

              return (
                <div
                  key={s.agent_id + i}
                  className={`flex items-start gap-2.5 px-3 py-2 rounded-lg transition-all duration-300 ${
                    isActive ? "bg-cyan-500/5 border border-cyan-500/15" :
                    isDone ? "bg-emerald-500/[0.03] border border-emerald-500/10" :
                    "bg-slate-800/20 border border-transparent"
                  }`}
                >
                  {/* Status icon */}
                  <div className="shrink-0 mt-0.5">
                    {isDone ? (
                      <svg className="w-4 h-4 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    ) : isActive ? (
                      <div className="w-4 h-4 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <div className="w-4 h-4 rounded-full border-2 border-slate-600" />
                    )}
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs shrink-0">{s.agent_emoji}</span>
                      <span className={`text-[11px] font-semibold truncate ${isDone ? "text-emerald-300" : isActive ? "text-white" : "text-slate-500"}`}>
                        {s.agent_name}
                      </span>
                      {isActive && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse shrink-0" />}
                    </div>
                    <p className={`text-[10px] truncate mt-0.5 ${isDone ? "text-slate-500" : isActive ? "text-slate-400" : "text-slate-600"}`}>
                      {s.task}
                    </p>

                    {/* Active tools */}
                    {isActive && activeTools.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {activeTools.map((t, ti) => (
                          <span key={ti} className="text-[9px] px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 flex items-center gap-1">
                            <div className="w-2 h-2 border border-cyan-400 border-t-transparent rounded-full animate-spin" />
                            {t.label}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Done tools count */}
                    {isDone && doneTools.length > 0 && (
                      <div className="flex items-center gap-1 mt-1">
                        <span className="text-[9px] text-slate-600">
                          {doneTools.length} herramienta{doneTools.length > 1 ? "s" : ""} usada{doneTools.length > 1 ? "s" : ""}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
//  MAIN COMPONENT
// ═══════════════════════════════════════════════════════════

export function IntelChatView() {
  const [input, setInput] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [filters, setFilters] = useState<ChatFilters>(defaultFilters);
  const [thinking, setThinking] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const userScrolled = useRef(false);
  const savedRef = useRef(false);
  const { user } = useAuth();
  const userId = user?.id || "default";

  // Hidratar toggle thinking desde localStorage (persistente por usuario).
  // Default OFF; solo se prende explícitamente. Se guarda al cambiar.
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = window.localStorage.getItem(`paloma_thinking_${userId}`);
      if (saved === "true") setThinking(true);
    } catch { /* localStorage disabled */ }
  }, [userId]);

  const toggleThinking = useCallback(() => {
    setThinking((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(`paloma_thinking_${userId}`, next ? "true" : "false");
      } catch { /* ignore */ }
      return next;
    });
  }, [userId]);

  // §3.1 — Sugerimos activar Modo profundo cuando el usuario está enfocado
  // EXCLUSIVAMENTE en un perfil analítico (estratega/investigador/crisis/abogado/
  // financiero) y aún no lo ha activado. Hint visual no intrusivo en el botón Brain.
  const recommendsThinking = useMemo(() => {
    if (filters.profiles.length === 0 || filters.profiles.length === ALL_PROFILE_IDS.length) {
      return false;  // todos los perfiles activos = no es enfoque analítico
    }
    return filters.profiles.every((pid) => {
      const p = PROFILES.find((x) => x.id === pid);
      return Boolean(p?.recommendsThinking);
    });
  }, [filters.profiles]);

  const {
    messages, isStreaming, thinkingText, thinkingState,
    agentSteps, orchestrationStartTime,
    sendMessage, clearMessages, setMessages,
  } = useOrchestratorChat({ userId });

  const {
    files: uploadedFiles, addFiles, removeFile, clearFiles,
    getFileIds, getFileAttachments, hasFiles, isUploading, canAttachMore, handlePaste,
  } = useFileUpload();

  // ── Auto-save conversation ──
  useEffect(() => {
    if (isStreaming) { savedRef.current = false; return; }
    const hasContent = messages.some((m) => m.role === "assistant" && m.content);
    if (!hasContent || savedRef.current) return;
    savedRef.current = true;
    (async () => {
      try {
        const payload = messages.map((m) => ({
          role: m.role, content: m.content,
          agent_steps: m.agentSteps?.map((s) => ({ agent_id: s.agent_id, agent_name: s.agent_name, agent_emoji: s.agent_emoji, task: s.task, response: s.response })) || null,
        }));
        const body: { messages: typeof payload; conv_id?: string } = { messages: payload };
        if (activeConvId) body.conv_id = activeConvId;  // Continuación → upsert sobre el mismo doc.
        const res = await fetch(`${getSSEBaseUrl()}/api/conversations/orchestrator`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (res.ok) { const d = await res.json(); setActiveConvId(d.id); }
      } catch {}
    })();
  }, [isStreaming, messages]);

  // ── Load conversation ──
  const loadConv = useCallback(async (id: string) => {
    try {
      const res = await fetch(`${getSSEBaseUrl()}/api/conversations/orchestrator/${id}`);
      if (!res.ok) return;
      const conv = await res.json();
      if (!conv.messages?.length) return;
      const restored: ChatMessageType[] = conv.messages.map((m: any) => ({
        role: m.role, content: m.content || "",
        agentSteps: m.agent_steps?.map((s: any) => ({
          agent_id: s.agent_id, agent_name: s.agent_name, agent_color: s.agent_color || "#3B82F6",
          agent_emoji: s.agent_emoji || "🤖", task: s.task || "", status: "completed" as const, tools: [], response: s.response || "",
        })),
      }));
      clearMessages();
      setTimeout(() => { setMessages(restored); setActiveConvId(id); savedRef.current = true; setShowHistory(false); userScrolled.current = false; }, 50);
    } catch {}
  }, [clearMessages, setMessages]);

  const newConv = useCallback(() => { clearMessages(); setActiveConvId(null); savedRef.current = false; }, [clearMessages]);

  // ── Auto-scroll ──
  useEffect(() => {
    if (!userScrolled.current) endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, thinkingText, agentSteps]);

  const onScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    userScrolled.current = el.scrollHeight - el.scrollTop - el.clientHeight >= 80;
  };

  // ── Deep-link `?q=` ── auto-envío del prompt y limpieza del query string.
  // Se ejecuta UNA VEZ por mount (no por cambio de query) para evitar loops
  // cuando el usuario navega dentro del chat.
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const deepLinkFiredRef = useRef(false);
  useEffect(() => {
    if (deepLinkFiredRef.current) return;
    const q = searchParams?.get("q");
    if (!q) return;
    deepLinkFiredRef.current = true;
    // Damos un microtick para que el orchestratorChat termine de inicializar.
    setTimeout(() => {
      sendMessage(q, [], [], { generation: filters.generation }, { thinking });
      // Limpiar el query param para no re-disparar si el usuario refresca.
      router.replace(pathname || "/inteligencia/chat");
    }, 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Send ──
  const handleSend = () => {
    const text = input.trim();
    if (!text || isStreaming || isUploading) return;
    const fileIds = getFileIds();
    const fileAttachments = getFileAttachments();
    setInput("");
    userScrolled.current = false;
    // Derive divisions, KB, roles and capabilities from active filters
    const hasProfileFilter = filters.profiles.length < ALL_PROFILE_IDS.length;
    const hasRagFilter = filters.ragCategories.length < ALL_RAG_IDS.length;
    const hasGenFilter = filters.generation.length < ALL_GEN_IDS.length;
    if (hasProfileFilter || hasRagFilter || hasGenFilter) {
      const derivedFilters = {
        agentDivisions: hasProfileFilter ? getActiveDivisions(filters) : undefined,
        knowledgeBases: hasProfileFilter ? getActiveKB(filters) : undefined,
        roles: hasProfileFilter ? getActiveRoles(filters) : undefined,
        ragCategories: hasRagFilter ? filters.ragCategories : undefined,
        generation: filters.generation,
      };
      sendMessage(text, fileIds, fileAttachments, derivedFilters, { thinking });
    } else {
      // All selected — pass generation capabilities anyway
      sendMessage(text, fileIds, fileAttachments, { generation: filters.generation }, { thinking });
    }
    clearFiles();
  };

  const onKey = (e: React.KeyboardEvent) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); } };

  return (
    <DropZone onDrop={addFiles} disabled={isStreaming || !canAttachMore}>
      {/* ── Header ── */}
      <div className="shrink-0 border-b border-[#1e3054] bg-[#0B1120] min-w-0">
        <div className="max-w-3xl mx-auto flex items-center justify-between px-4 sm:px-5 py-3 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-gradient-to-br from-cyan-500/20 to-violet-500/20 border border-cyan-500/30">
              <Brain size={16} className="text-cyan-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white truncate">Chat Principal</h2>
              <p className="text-[10px] text-slate-500 truncate">Inteligencia con agentes especializados</p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {messages.length > 0 && (
              <button onClick={newConv} className="p-2 rounded-lg text-slate-500 hover:text-cyan-400 hover:bg-cyan-500/10 transition-colors" title="Nueva conversacion">
                <Plus size={16} />
              </button>
            )}
            <button onClick={() => setShowHistory(!showHistory)} className={`p-2 rounded-lg transition-colors ${showHistory ? "bg-cyan-500/20 text-cyan-400" : "text-slate-500 hover:text-white hover:bg-white/5"}`} title="Historial">
              <Clock size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* ── Agent Activity Panel ── */}
      <AgentActivityPanel steps={agentSteps} isStreaming={isStreaming} />

      {/* ── Messages ── */}
      <div ref={containerRef} onScroll={onScroll} className="flex-1 overflow-y-auto overflow-x-hidden min-w-0">
        <div className="max-w-3xl mx-auto w-full px-4 sm:px-5 py-4 space-y-4 min-w-0">

          {/* Empty state */}
          {messages.length === 0 && !isStreaming && (
            <div className="flex items-center justify-center min-h-[60vh]">
              <div className="text-center w-full max-w-sm mx-auto">
                <div className="w-14 h-14 rounded-2xl mx-auto mb-4 flex items-center justify-center bg-gradient-to-br from-cyan-500/10 to-violet-500/10 border border-cyan-500/20">
                  <Brain size={24} className="text-cyan-400" />
                </div>
                <p className="text-base text-white font-bold mb-1">Chat Principal</p>
                <p className="text-xs text-slate-500 mb-5">
                  Centro de inteligencia con todos los agentes y modulos conectados
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {QUICK_ACTIONS.map((q) => (
                    <button
                      key={q.text}
                      onClick={() => setInput(q.text)}
                      className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#0f1729] border border-[#1e3054] text-[11px] text-slate-400 hover:text-white hover:border-cyan-500/30 transition-all text-left"
                    >
                      <span className="shrink-0">{q.emoji}</span>
                      <span className="line-clamp-1">{q.text}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Messages */}
          {messages.map((msg, i) => {
            if (msg.role === "user") {
              return (
                <div key={i} className="flex justify-end min-w-0">
                  <div className="max-w-[85%] px-4 py-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 min-w-0">
                    <p className="text-sm text-white whitespace-pre-wrap break-words">{msg.content}</p>
                    {msg.files && <MessageFileChips files={msg.files} />}
                  </div>
                </div>
              );
            }

            const steps = msg.agentSteps || [];
            const isCurrent = i === messages.length - 1 && isStreaming;
            if (steps.length === 0 && !msg.content) return null;

            return (
              <div key={i} className="space-y-2 min-w-0">
                <PlanProgressBar steps={steps} startTime={null} />
                {steps.map((step, si) => (
                  <AgentCard key={`${step.agent_id}-${si}`} step={step} isLast={si === steps.length - 1} isStreaming={isCurrent} userId={userId} />
                ))}
                {!isCurrent && msg.jobId && (
                  <FeedbackBar jobId={msg.jobId} userId={userId} />
                )}
              </div>
            );
          })}

          {/* Live pipeline */}
          {isStreaming && agentSteps.length > 0 && messages.length > 0 && !messages[messages.length - 1]?.agentSteps?.length && (
            <div className="space-y-2 min-w-0">
              <PlanProgressBar steps={agentSteps} startTime={orchestrationStartTime} />
              {agentSteps.map((step, si) => (
                <AgentCard key={`live-${step.agent_id}-${si}`} step={step} isLast={si === agentSteps.length - 1} isStreaming={true} userId={userId} />
              ))}
            </div>
          )}

          {/* Thinking */}
          {isStreaming && (
            thinkingText ? (
              <ThinkingIndicator text={thinkingText} state={thinkingState} reasoning={thinking} />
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

          <div ref={endRef} />
        </div>
      </div>

      {/* ── Input ── */}
      <div className="shrink-0 px-4 sm:px-5 py-3 border-t border-[#1e3054] bg-[#0B1120] min-w-0">
        <div className="max-w-3xl mx-auto space-y-2 min-w-0">
          {hasFiles && <FilePreviewList files={uploadedFiles} onRemove={removeFile} />}

          <div className="flex items-end gap-2 min-w-0">
            <PlusMenu onFiles={addFiles} disabled={isStreaming} canAttach={canAttachMore} filters={filters} onFilters={setFilters} />
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKey}
              onPaste={handlePaste}
              placeholder="Pregunta lo que necesites..."
              rows={1}
              className="flex-1 min-w-0 bg-[#080E1A] border border-[#1e3054] rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500/50 resize-none max-h-32"
              style={{ minHeight: "44px" }}
            />
            <button
              onClick={toggleThinking}
              disabled={isStreaming}
              title={thinking
                ? "Modo razonamiento ACTIVO — el agente piensa antes de responder (más lento, más inteligente). Click para desactivar."
                : (recommendsThinking
                    ? "Recomendado para este perfil: activa razonamiento profundo para análisis de mayor calidad."
                    : "Activar modo razonamiento — respuestas más profundas, mayor latencia y costo.")}
              aria-pressed={thinking}
              className={`relative shrink-0 w-10 h-10 rounded-xl flex items-center justify-center transition-all border ${
                thinking
                  ? "bg-violet-500/20 border-violet-400/60 text-violet-300 shadow-[0_0_12px_rgba(139,92,246,0.35)]"
                  : recommendsThinking
                    ? "bg-violet-500/5 border-violet-500/40 text-violet-400 hover:text-violet-300 hover:border-violet-400/60 animate-[pulse_2.2s_ease-in-out_infinite]"
                    : "bg-[#080E1A] border-[#1e3054] text-slate-500 hover:text-violet-300 hover:border-violet-500/40"
              } disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              <Brain size={16} className={thinking ? "animate-pulse" : ""} />
              {recommendsThinking && !thinking && (
                <span
                  className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-violet-400 shadow-[0_0_6px_rgba(139,92,246,0.7)]"
                  aria-hidden
                />
              )}
            </button>
            <button onClick={handleSend} disabled={!input.trim() || isStreaming || isUploading} className="shrink-0 w-10 h-10 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-700 disabled:text-slate-500 text-white flex items-center justify-center transition-colors">
              <Send size={16} />
            </button>
          </div>

          {/* Active filter chips */}
          {(thinking || isFiltered(filters)) && (
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              {thinking && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-500/15 text-violet-300 border border-violet-500/30 flex items-center gap-1">
                  <Brain size={9} className="animate-pulse" />
                  Modo profundo
                </span>
              )}
              {filters.profiles.length < ALL_PROFILE_IDS.length && (
                <>
                  <span className="text-[10px] text-violet-400 font-medium">Perfiles:</span>
                  {PROFILES.filter((p) => filters.profiles.includes(p.id)).map((p) => (
                    <span key={p.id} className="text-[10px] px-1.5 py-0.5 rounded-full border flex items-center gap-1" style={{ backgroundColor: p.color + "10", borderColor: p.color + "30", color: p.color }}>
                      {p.emoji} {p.name}
                    </span>
                  ))}
                </>
              )}
              {filters.ragCategories.length < ALL_RAG_IDS.length && (
                <>
                  <span className="text-[10px] text-emerald-400 font-medium">RAG:</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                    {filters.ragCategories.length} categorias
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* History */}
      {showHistory && (
        <HistoryPanel onClose={() => setShowHistory(false)} onLoadConversation={loadConv} activeConversationId={activeConvId} />
      )}
    </DropZone>
  );
}
