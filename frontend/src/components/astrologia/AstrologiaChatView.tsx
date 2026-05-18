"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Send, Trash2, Sparkles, Plus, Clock, Brain, FileText, Download } from "lucide-react";
import { MarkdownRenderer } from "../paloma-os/MarkdownRenderer";
import type { AgentStep, ToolExecution, ChatMessage as ChatMessageType } from "@/types/paloma-os";
import { useOrchestratorChat } from "@/hooks/useOrchestratorChat";
import { useFileUpload } from "@/hooks/useFileUpload";
import { HistoryPanel } from "../paloma-os/HistoryPanel";
import { AstroMemoryPanel } from "./AstroMemoryPanel";
import { AstrologyReport } from "./comparison/AstrologyReport";
import { ChatMessagesPdfExportModal } from "./ChatMessagesPdfExportModal";
import type { BirthProfileMinimal } from "./comparison/types";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import {
  FileAttachmentButton,
  FilePreviewList,
  DropZone,
  MessageFileChips,
} from "../paloma-os/FileAttachment";

// ─── Tool Icons ───

const TOOL_ICONS: Record<string, string> = {
  web_search: "M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z",
  save_memory: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2",
  ephemeris_natal: "M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z",
  ephemeris_transits: "M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z",
  ephemeris_synastry: "M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z",
  ephemeris_horary: "M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  ephemeris_daily: "M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z",
};

const DEFAULT_TOOL_ICON = "M13 10V3L4 14h7v7l9-11h-7z";

// ─── Cosmic Loading Messages ───

const COSMIC_MESSAGES = [
  "🔭 Consultando las estrellas...",
  "🌙 Analizando las fases lunares...",
  "🪐 Leyendo los planetas...",
  "✨ Interpretando los astros...",
  "🌌 Descifrando el cosmos...",
  "📜 Filosofando sobre tu destino...",
  "🔮 Vislumbrando el futuro...",
  "⭐ Conectando las constelaciones...",
];

const AGENT_MESSAGES: Record<string, string[]> = {
  urania: ["⭐ Trazando tu carta natal...", "🏠 Calculando las casas astrales...", "🪐 Posicionando los planetas..."],
  kronos: ["⏳ Analizando los tránsitos planetarios...", "🔄 Mapeando las progresiones...", "📅 Calculando ciclos cósmicos..."],
  eros: ["💕 Analizando la compatibilidad astral...", "💫 Comparando cartas natales...", "🔗 Evaluando sinastría..."],
  helios: ["☀️ Leyendo la energía del día...", "🌅 Consultando el clima cósmico...", "📊 Evaluando tránsitos actuales..."],
  gaia: ["🌍 Analizando astrología mundial...", "🌐 Observando ciclos colectivos...", "🔄 Leyendo tendencias globales..."],
  pythia: ["🎴 Consultando el momento exacto...", "⏰ Calculando el mejor timing...", "🔮 Analizando la pregunta horaria..."],
  hermes_astro: ["🔮 Orquestando la consulta...", "📋 Clasificando tu intención...", "🧠 Activando agentes especializados..."],
};

function useCyclicMessage(messages: string[], active: boolean, intervalMs = 3000) {
  const [index, setIndex] = useState(0);
  const [fade, setFade] = useState(true);

  useEffect(() => {
    if (!active) { setIndex(0); setFade(true); return; }
    const timer = setInterval(() => {
      setFade(false);
      setTimeout(() => {
        setIndex((i) => (i + 1) % messages.length);
        setFade(true);
      }, 300);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [active, messages.length, intervalMs]);

  return { message: messages[index], fade };
}

// ─── Cosmic Spinner ───

const ZODIAC_SYMBOLS = ["♈", "♉", "♊", "♋", "♌", "♍", "♎", "♏", "♐", "♑", "♒", "♓"];
const PLANET_SYMBOLS = ["☉", "☽", "☿", "♀", "♂", "♃", "♄", "⛢", "♆", "♇"];

function CosmicSpinner({ size = "sm" }: { size?: "sm" | "md" }) {
  const [symbolIdx, setSymbolIdx] = useState(0);
  const symbols = size === "md" ? ZODIAC_SYMBOLS : PLANET_SYMBOLS;
  const dim = size === "md" ? "w-5 h-5 text-sm" : "w-3.5 h-3.5 text-[10px]";

  useEffect(() => {
    const timer = setInterval(() => setSymbolIdx((i) => (i + 1) % symbols.length), 400);
    return () => clearInterval(timer);
  }, [symbols.length]);

  return (
    <div className={`${dim} relative flex items-center justify-center`}>
      {/* Rotating ring */}
      <div className="absolute inset-0 rounded-full border border-purple-500/30 animate-[spin_3s_linear_infinite]" />
      <div className="absolute inset-0 rounded-full border border-transparent border-t-purple-400 animate-[spin_1.5s_linear_infinite]" />
      {/* Cycling symbol */}
      <span className="relative text-purple-300 animate-pulse leading-none">
        {symbols[symbolIdx]}
      </span>
    </div>
  );
}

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
          ? "bg-purple-500/5 border border-purple-500/20"
          : "bg-green-500/5 border border-green-500/15"
      }`}
    >
      <div className="shrink-0">
        {tool.status === "running" ? (
          <CosmicSpinner size="sm" />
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
}: {
  step: AgentStep;
  isLast: boolean;
  isStreaming: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const showCursor = step.status === "active" && isStreaming;
  const agentMsgs = AGENT_MESSAGES[step.agent_id] || COSMIC_MESSAGES;
  const isWaiting = step.status === "active" && !step.response && step.tools.length === 0;
  const { message: cosmicMsg, fade: cosmicFade } = useCyclicMessage(agentMsgs, isWaiting);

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
        className="rounded-xl border overflow-hidden"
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
          <div className="px-4 py-3 border-t" style={{ borderColor: `${step.agent_color}15` }}>
            {!isLast && step.status === "completed" ? (
              <CollapsibleResponse response={step.response} agentColor={step.agent_color} />
            ) : (
              <div className="text-sm text-white prose prose-invert prose-sm max-w-none prose-p:my-1 prose-headings:my-2 prose-ul:my-1 prose-ol:my-1 prose-li:my-0.5">
                <MarkdownRenderer accentColor="purple">{step.response}</MarkdownRenderer>
                {showCursor && <TypingCursor />}
              </div>
            )}
          </div>
        )}

        {/* Active but no response yet */}
        {isWaiting && (
          <div className="px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-purple-300">
              <CosmicSpinner size="sm" />
              <span className={`transition-opacity duration-300 ${cosmicFade ? "opacity-100" : "opacity-0"}`}>
                {cosmicMsg}
              </span>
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

// ─── Collapsible Response ───

function stripMarkdown(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, "")       // code blocks
    .replace(/`([^`]+)`/g, "$1")           // inline code
    .replace(/\*\*(.+?)\*\*/g, "$1")       // bold
    .replace(/(?<!\*)\*([^*]+?)\*(?!\*)/g, "$1") // italic
    .replace(/^#{1,6}\s+/gm, "")           // headers
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1") // links
    .replace(/^[\s]*[-*+]\s+/gm, "- ")     // normalize bullets
    .replace(/\n{2,}/g, " ")               // collapse blank lines
    .replace(/\n/g, " ")                   // remaining newlines
    .replace(/\s{2,}/g, " ")               // collapse spaces
    .trim();
}

function CollapsibleResponse({ response, agentColor }: { response: string; agentColor: string }) {
  const [expanded, setExpanded] = useState(false);
  const preview = stripMarkdown(response).slice(0, 200);
  const isLong = response.length > 200;

  if (expanded) {
    return (
      <div>
        <div className="text-sm text-white prose prose-invert prose-sm max-w-none prose-p:my-1 prose-headings:my-2 prose-ul:my-1 prose-ol:my-1 prose-li:my-0.5">
          <MarkdownRenderer accentColor="purple">{response}</MarkdownRenderer>
        </div>
        <button
          onClick={() => setExpanded(false)}
          className="mt-2 text-[10px] font-bold transition-colors"
          style={{ color: agentColor }}
        >
          Ver menos
        </button>
      </div>
    );
  }

  return (
    <div>
      <p className="text-xs text-slate-400 leading-relaxed">
        {preview}
        {isLong && "..."}
      </p>
      {isLong && (
        <button
          onClick={() => setExpanded(true)}
          className="mt-1 text-[10px] font-bold transition-colors"
          style={{ color: agentColor }}
        >
          Ver respuesta completa
        </button>
      )}
    </div>
  );
}

// ─── Typing Cursor ───

function TypingCursor() {
  return (
    <span className="inline-flex items-center ml-1 align-middle">
      <span
        className="inline-block w-[3px] h-[18px] rounded-full bg-purple-400"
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

// ─── Plan Header ───

function PlanHeader({ steps }: { steps: AgentStep[] }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 50);
    return () => clearTimeout(timer);
  }, []);

  if (steps.length <= 1) return null;

  const completedCount = steps.filter((s) => s.status === "completed").length;

  return (
    <div
      className={`flex items-center gap-2 mb-3 transition-all duration-400 ${
        visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-2"
      }`}
    >
      <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-purple-500/10 border border-purple-500/20">
        <Sparkles size={11} className="text-purple-400" />
        <span className="text-[11px] font-bold text-purple-300">
          Plan: {steps.length} agentes
        </span>
      </div>
      <div className="flex items-center gap-1">
        {steps.map((s, i) => (
          <div key={s.agent_id} className="flex items-center gap-1">
            <span
              className={`text-sm transition-all duration-300 ${
                s.status === "pending" ? "grayscale opacity-40" : ""
              }`}
            >
              {s.agent_emoji}
            </span>
            {i < steps.length - 1 && (
              <svg className="w-3 h-3 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            )}
          </div>
        ))}
      </div>
      {completedCount > 0 && completedCount < steps.length && (
        <span className="text-[10px] text-slate-500 ml-auto">
          {completedCount}/{steps.length}
        </span>
      )}
    </div>
  );
}


// ─── Main Component ───

interface AstrologiaChatViewProps {
  userId?: string;
  // Multi-sujeto: el oráculo cargará el perfil natal del subject_id activo.
  subjectId?: string;
  // Nombre del sujeto activo — se persiste en metadata de la conversación
  // para que el HistoryPanel pueda mostrar a quién se analizó.
  subjectName?: string;
  // MULTI-COMPARACIÓN: cuando viene una lista de subject_ids (≥2), el chat
  // entra en modo comparativo. El backend recibe `?subject_ids=csv` e inyecta
  // un bloque [PERFILES_EN_COMPARACION] que dispara al agente Eros a llamar
  // `ephemeris_compare_subjects` sin pedir datos al usuario.
  // Cuando este prop viene definido y tiene ≥2 ids, ignoramos `subjectId`.
  subjectIds?: string[];
  // pinAgent fuerza al orquestador a usar un agente específico (ej: "urania" en
  // la pestaña Carta natal). El backend lo recibe como query y lo prefija al
  // mensaje para que Hermes lo respete.
  pinAgent?: string;
  // Tipo de análisis comparativo (solo aplica en modo multi). Se manda al
  // backend como `?relationship_type=` y se inyecta como contexto adicional
  // para que Eros adapte la lectura (amoroso, familiar, negocios, etc.).
  relationshipType?: "general" | "amoroso" | "familiar" | "amistad" | "negocios" | "karmico";
  inputPlaceholder?: string;
  // Oculta el diagrama de orquestación + suggested chips del estado vacío
  // (útil cuando el chat va embebido junto al SVG en la tab "Carta natal").
  compactEmptyState?: boolean;
  // Cuando una conversación cargada del historial pertenece a otro sujeto, el
  // chat puede pedir al padre que cambie el sujeto activo. Si no se pasa, el
  // historial igual se carga pero el sujeto activo no cambia automáticamente.
  onSelectSubject?: (subjectId: string) => void;
  // Oculta los botones Plus/Clock del header — útil cuando el chat va embebido
  // (ej. tab Carta natal) y el historial ya vive en otro lado.
  hideHistoryControls?: boolean;
  // "Chat inteligente": prompt sugerido por un widget del dashboard. Se
  // pre-rellena en el textarea al montar (no se envía automáticamente —
  // el user lo edita y manda con Enter). Cuando cambia, el chat se
  // re-monta (key) para limpiar estado.
  initialPrompt?: string;
  // Versión que incrementa el padre cada vez que dispara una nueva
  // "carga de prompt" (incluso si el string es el mismo que antes). Sin
  // esto, el useEffect solo dispara cuando initialPrompt cambia de valor
  // — si el user clickea "Profundizar" 2 veces seguidas con el mismo
  // prompt, la segunda no aplicaba. NO causa remount del chat: solo se
  // usa como dependencia del effect.
  initialPromptVersion?: number;
  // Callback opcional para que el padre tenga acceso al estado de mensajes
  // (markdown crudo). Lo usa ComparisonView para extraer el transcript
  // estructurado y pasarlo al reporte PDF (que necesita tablas, headers,
  // listas — `el.innerText` los colapsaba a texto plano).
  onMessagesChange?: (messages: ChatMessageType[]) => void;
}

const ASTRO_AGENT_ID = "astrology_orchestrator";

export function AstrologiaChatView({
  userId,
  subjectId,
  subjectName,
  subjectIds,
  pinAgent,
  relationshipType,
  inputPlaceholder,
  compactEmptyState,
  onSelectSubject,
  hideHistoryControls,
  initialPrompt,
  initialPromptVersion,
  onMessagesChange,
}: AstrologiaChatViewProps = {}) {
  // Modo multi-comparación: requiere ≥2 subject_ids. Cuando está activo,
  // el endpoint manda `?subject_ids=csv` (el backend ya lo soporta —
  // app.py:1156, app.py:1191 parsea CSV o JSON array). En este modo:
  //   - El placeholder es diferente.
  //   - Los chips del empty state son comparativos ("¿Cómo se complementan?").
  //   - Auto-save de conversación no se hace por subject único — usamos
  //     una metadata especial `subject_ids[]`.
  const isMulti = !!(subjectIds && subjectIds.length >= 2);
  // inputText arranca con `initialPrompt` si el padre lo pasó (chat
  // inteligente: el widget del dashboard pre-rellena un prompt sugerido).
  // El usuario puede editarlo antes de enviar.
  const [inputText, setInputText] = useState(initialPrompt || "");
  // Sincroniza initialPrompt → inputText. La dependencia incluye
  // initialPromptVersion para que un mismo prompt enviado dos veces
  // (mismo string, segundo click en Profundizar) también dispare el
  // effect. NO remontamos el chat — la conversación con Eros se preserva.
  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      setInputText(initialPrompt);
    }
  }, [initialPrompt, initialPromptVersion]);
  const [showHistory, setShowHistory] = useState(false);
  // Panel de memoria persistente del agente activo. Patrón replicado de
  // ChatView (paloma-os/ChatView.tsx) — el chat general usa exactamente este
  // toggle con el botón Brain en el header. Aquí montamos AstroMemoryPanel
  // que reutiliza el hook `useMemory` con un agentId dinámico (ver
  // `activeAgentInfo` más abajo).
  const [showMemory, setShowMemory] = useState(false);
  // Reporte PDF — activado por botón FileText en el header. Disponible
  // tanto en single mode (oráculo / carta natal) como multi (comparación).
  // En single mode, fetcheamos el birth-profile del subject_id activo para
  // pasarlo al reporte. En multi, los profiles ya vinieron del padre.
  const [showReport, setShowReport] = useState(false);
  const [reportSubject, setReportSubject] = useState<BirthProfileMinimal | null>(null);
  const [loadingReportProfile, setLoadingReportProfile] = useState(false);
  // Modal de export PDF parametrizado (último/s mensaje/s). Distinto del
  // reporte completo: este es liviano, exporta solo lo que se ve en el chat.
  const [showMessagesExport, setShowMessagesExport] = useState(false);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const userScrolledRef = useRef(false);
  const savedRef = useRef(false);

  // Autogrow del textarea: ajusta altura al contenido en tiempo real con
  // un tope (max-h-40 ≈ 160px). Sin esto, rows={1} muestra una sola línea
  // aunque el texto tenga 5 — solo se ve la última.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const next = Math.min(el.scrollHeight, 160);
    el.style.height = `${Math.max(next, 44)}px`;
  }, [inputText]);

  // Construimos el endpoint con los query params persistentes.
  // - Modo multi (subjectIds[]): manda `?subject_ids=csv` y omite subject_id
  //   para evitar ambigüedad (el backend prioriza subject_ids).
  // - Modo single (subjectId): manda `?subject_id=xxx` (comportamiento legacy).
  // Cambiar de sujeto/lista fuerza el remount del hook por cambio de endpoint.
  const endpointAstro = (() => {
    const qs = new URLSearchParams();
    if (isMulti && subjectIds) {
      qs.set("subject_ids", subjectIds.join(","));
      // Tipo de análisis solo aplica en modo multi. El backend lo lee y lo
      // inyecta como un bloque [TIPO_DE_ANALISIS_COMPARATIVO: amoroso] en
      // el contexto, lo que hace que Eros priorice los aspectos del dominio.
      if (relationshipType && relationshipType !== "general") {
        qs.set("relationship_type", relationshipType);
      }
    } else if (subjectId) {
      qs.set("subject_id", subjectId);
    }
    if (pinAgent) qs.set("pin_agent", pinAgent);
    const tail = qs.toString() ? `?${qs}` : "";
    return `/api/chat/astrology/stream${tail}`;
  })();

  const {
    messages,
    isStreaming,
    thinkingText,
    agentSteps,
    sendMessage,
    clearMessages,
    setMessages,
  } = useOrchestratorChat({ endpoint: endpointAstro, userId });

  // ── Auto-save conversation (mismo patrón que IntelChatView) ──
  useEffect(() => {
    if (isStreaming) { savedRef.current = false; return; }
    const hasContent = messages.some((m) => m.role === "assistant" && m.content);
    if (!hasContent || savedRef.current) return;
    savedRef.current = true;
    (async () => {
      try {
        const payload = messages.map((m) => ({
          role: m.role, content: m.content,
          agent_steps: m.agentSteps?.map((s) => ({
            agent_id: s.agent_id, agent_name: s.agent_name,
            agent_emoji: s.agent_emoji, task: s.task, response: s.response,
          })) || null,
        }));
        // Construir metadata según modo:
        //   - Multi (subjectIds[]): mode="comparison" + lista de ids para
        //     que el HistoryPanel pueda filtrar conversaciones de
        //     comparación de N personas específicas.
        //   - Single: subject_id + subject_name (formato legacy del oráculo).
        let convMetadata: Record<string, unknown> | undefined;
        if (isMulti && subjectIds && subjectIds.length >= 2) {
          convMetadata = {
            mode: "comparison",
            subject_ids: subjectIds,
            n_subjects: subjectIds.length,
            // Tipo de análisis activo (amoroso/familiar/...). Default
            // "general" si no viene. El HistoryPanel puede mostrarlo
            // como sub-badge: "💞 3 personas · amoroso".
            analysis_type: relationshipType || "general",
            // Primer subject como "principal" — el HistoryPanel puede
            // mostrarlo como etiqueta principal en la lista.
            subject_id: subjectIds[0],
            subject_name: subjectName || `Comparación · ${subjectIds.length} personas`,
          };
        } else if (subjectId) {
          convMetadata = { subject_id: subjectId, subject_name: subjectName || "" };
        }
        const body: Record<string, unknown> = {
          messages: payload,
          user_id: userId || "default",
          metadata: convMetadata,
        };
        if (activeConvId) body.conv_id = activeConvId;
        const res = await fetch(`${getSSEBaseUrl()}/api/conversations/${ASTRO_AGENT_ID}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (res.ok) { const d = await res.json(); setActiveConvId(d.id); }
      } catch { /* fail silently — el historial es best-effort */ }
    })();
  }, [isStreaming, messages, activeConvId, subjectId, subjectName, userId, isMulti, subjectIds, relationshipType]);

  // ── Load conversation ──
  const loadConv = useCallback(async (id: string) => {
    try {
      const res = await fetch(`${getSSEBaseUrl()}/api/conversations/${ASTRO_AGENT_ID}/${id}?user_id=${encodeURIComponent(userId || "default")}`);
      if (!res.ok) return;
      const conv = await res.json();
      if (!conv.messages?.length) return;
      // Si la conv tiene metadata.subject_id distinto del activo, avisar al
      // padre para que cambie el SubjectSwitcher.
      const convSid = conv.metadata?.subject_id as string | undefined;
      if (convSid && convSid !== subjectId && onSelectSubject) {
        onSelectSubject(convSid);
      }
      type LoadedMsg = {
        role: "user" | "assistant";
        content: string;
        agent_steps?: Array<{
          agent_id: string; agent_name: string; agent_color?: string;
          agent_emoji?: string; task?: string; response?: string;
        }>;
      };
      const restored: ChatMessageType[] = (conv.messages as LoadedMsg[]).map((m) => ({
        role: m.role,
        content: m.content || "",
        agentSteps: m.agent_steps?.map((s) => ({
          agent_id: s.agent_id, agent_name: s.agent_name,
          agent_color: s.agent_color || "#C084FC",
          agent_emoji: s.agent_emoji || "🔮",
          task: s.task || "", status: "completed" as const, tools: [],
          response: s.response || "",
        })),
      }));
      clearMessages();
      setTimeout(() => {
        setMessages(restored);
        setActiveConvId(id);
        savedRef.current = true;
        setShowHistory(false);
        userScrolledRef.current = false;
      }, 50);
    } catch { /* ignore */ }
  }, [clearMessages, setMessages, subjectId, onSelectSubject, userId]);

  const newConv = useCallback(() => {
    clearMessages();
    setActiveConvId(null);
    savedRef.current = false;
  }, [clearMessages]);

  // Notificar al padre cuando los messages cambian (chat-snapshot). Solo se
  // emite cuando `isStreaming === false` para evitar 1 callback por token
  // (cada token muta messages). El padre típicamente lo usa para extraer
  // el transcript markdown crudo y armar el reporte PDF estructurado.
  useEffect(() => {
    if (!onMessagesChange) return;
    if (isStreaming) return;
    onMessagesChange(messages);
  }, [messages, isStreaming, onMessagesChange]);

  // ── Reporte PDF: construye el transcript markdown desde el state local ──
  // Mismo algoritmo que ComparisonView.getChatTranscriptMarkdown pero
  // operando sobre `messages` directamente (estado interno de este chat).
  const buildLocalTranscript = useCallback((): string => {
    if (messages.length === 0) return "";
    const blocks: string[] = [];
    const recent = messages.slice(-6);
    for (const m of recent) {
      if (m.role === "user") {
        const text = (m.content || "").trim();
        if (text) blocks.push(`**Tu pregunta:** ${text}`);
        continue;
      }
      if (m.agentSteps && m.agentSteps.length > 0) {
        for (const step of m.agentSteps) {
          const r = (step.response || "").trim();
          if (!r) continue;
          const emoji = step.agent_emoji || "🔮";
          const name = step.agent_name || step.agent_id || "Agente";
          blocks.push(`### ${emoji} ${name}\n\n${r}`);
        }
      } else if (m.content) {
        const text = m.content.trim();
        if (text) blocks.push(text);
      }
    }
    return blocks.join("\n\n---\n\n");
  }, [messages]);

  // Handler del botón "Reporte PDF". Si hay subjectId activo en modo single,
  // fetchea su birth_profile y abre el modal. En modo multi, el padre
  // (ComparisonView) maneja el reporte directamente con compareData.
  const handleOpenReport = useCallback(async () => {
    if (isMulti) {
      // Modo multi: no debería llegar acá porque ComparisonView tiene su
      // propio botón Reporte. Por seguridad, mostramos un mensaje.
      return;
    }
    if (!subjectId) {
      // Sin subject activo no podemos armar el reporte (necesitamos los
      // datos del sujeto para la portada y la sección de perfil natal).
      return;
    }
    if (!buildLocalTranscript()) {
      // Sin chat aún — el reporte queda vacío de análisis. Igual lo
      // permitimos: el user puede generar el perfil natal aunque no haya
      // chateado todavía.
    }
    setLoadingReportProfile(true);
    try {
      const params = new URLSearchParams({
        user_id: userId || "default",
        subject_id: subjectId,
      });
      const res = await fetch(
        `${getSSEBaseUrl()}/api/astrology/birth-profile?${params}`
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setReportSubject({
        subject_id: data.subject_id,
        name: data.name,
        birth_date: data.birth_date,
        birth_time: data.birth_time,
        birth_place: data.birth_place,
        lat: data.lat,
        lng: data.lng,
        tz_str: data.tz_str,
        relationship: data.relationship,
        gender: data.gender,
        interests: data.interests,
      });
      setShowReport(true);
    } catch (e) {
      console.error("[AstroChat] No se pudo cargar birth-profile para reporte:", e);
    } finally {
      setLoadingReportProfile(false);
    }
  }, [isMulti, subjectId, userId, buildLocalTranscript]);

  const isThinkingGlobal = isStreaming && agentSteps.length === 0;
  const { message: globalCosmicMsg, fade: globalCosmicFade } = useCyclicMessage(COSMIC_MESSAGES, isThinkingGlobal, 2500);

  // ── Agente activo para el panel de memoria ──
  // Reglas de prioridad:
  //   1. Si pinAgent está fijado, ese (Carta natal=urania, Comparar=eros).
  //   2. Si hay agentSteps activos en una respuesta del live pipeline,
  //      usar el último que está siendo ejecutado.
  //   3. Si el último mensaje assistant tiene agentSteps, usar el último.
  //   4. Fallback: "hermes_astro" (el orquestador).
  // El nombre y emoji vienen del último step encontrado (cualquier modo).
  const activeAgentInfo = (() => {
    // Helper para mirar el último step con info.
    const lastStepFrom = (steps: AgentStep[] | undefined): AgentStep | null => {
      if (!steps || steps.length === 0) return null;
      // Preferir el último completado/activo (no pending).
      for (let i = steps.length - 1; i >= 0; i--) {
        const s = steps[i];
        if (s.status === "completed" || s.status === "active") return s;
      }
      return steps[steps.length - 1];
    };

    // 1. pinAgent — el caller explicita el agente.
    if (pinAgent) {
      // Si tenemos un step en vivo o histórico para ese agente, agarramos
      // su display info. Si no, devolvemos solo el id (el panel mostrará
      // el id raw como nombre).
      const stepLive = agentSteps?.find((s) => s.agent_id === pinAgent);
      const stepHist = [...messages]
        .reverse()
        .map((m) => m.agentSteps?.find((s) => s.agent_id === pinAgent))
        .find((s) => !!s);
      const step = stepLive || stepHist;
      return {
        id: pinAgent,
        name: step?.agent_name,
        emoji: step?.agent_emoji,
      };
    }

    // 2. agentSteps en vivo (durante streaming).
    const live = lastStepFrom(agentSteps);
    if (live) {
      return { id: live.agent_id, name: live.agent_name, emoji: live.agent_emoji };
    }

    // 3. Último mensaje assistant con steps.
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.role === "assistant" && m.agentSteps && m.agentSteps.length > 0) {
        const s = lastStepFrom(m.agentSteps);
        if (s) {
          return { id: s.agent_id, name: s.agent_name, emoji: s.agent_emoji };
        }
      }
    }

    // 4. Fallback: Hermes (orquestador).
    return { id: "hermes_astro", name: "Hermes", emoji: "\u{1F52E}" };
  })();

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
    sendMessage(text, fileIds, fileAttachments);
    clearFiles();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <DropZone onDrop={addFiles} disabled={isStreaming || !canAttachMore}>
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between px-5 py-3 border-b border-[#1e3054] bg-[#0B1120]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 bg-gradient-to-br from-purple-500/20 to-amber-500/20 border border-purple-500/30">
            <Sparkles size={14} className="text-purple-400" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-white truncate">Consulta Astrologica</h2>
            <p className="text-[10px] text-slate-500 truncate">
              7 agentes especializados en astrologia profesional
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {!hideHistoryControls && messages.length > 0 && (
            <button
              onClick={newConv}
              className="p-2 rounded-lg text-slate-500 hover:text-purple-300 hover:bg-purple-500/10 transition-colors"
              title="Nueva conversación"
            >
              <Plus size={15} />
            </button>
          )}
          {/* Botón Reporte PDF — solo visible en modo single con subjectId
              activo. En modo multi (ComparisonView) el padre tiene su
              propio botón Reporte. Si no hay subject_id, no tiene sentido
              porque el reporte requiere portada con datos del sujeto. */}
          {!isMulti && subjectId && (
            <button
              onClick={handleOpenReport}
              disabled={loadingReportProfile}
              className="p-2 rounded-lg text-slate-500 hover:text-amber-300 hover:bg-amber-500/10 transition-colors disabled:opacity-50"
              title="Generar reporte PDF completo (carta natal + análisis)"
            >
              <FileText size={15} />
            </button>
          )}
          {/* Export rápido del último/s mensaje(s) del chat — siempre que
              haya al menos una respuesta del agente con contenido. Es un
              PDF más ligero que el reporte completo: solo mensajes
              seleccionados, sin portada natal. Útil cuando el usuario
              solo quiere guardar/compartir lo que el oráculo acaba de
              responder. */}
          {messages.some((m) => m.role === "assistant" && (m.content || m.agentSteps?.length)) && (
            <button
              onClick={() => setShowMessagesExport(true)}
              className="p-2 rounded-lg text-slate-500 hover:text-amber-300 hover:bg-amber-500/10 transition-colors"
              title="Exportar últimos mensajes a PDF"
            >
              <Download size={15} />
            </button>
          )}
          {/* Botón Memoria — replica el patrón de ChatView (paloma-os) con
              estilo astrológico (purple en activo en vez de cyan). El
              agentId se deriva dinámicamente del `pinAgent` o del último
              step de la conversación; ver `activeAgentInfo`. */}
          <button
            onClick={() => {
              setShowMemory((v) => !v);
              // Cerrar History si está abierto para no solapar paneles.
              if (showHistory) setShowHistory(false);
            }}
            className={`p-2 rounded-lg transition-colors ${
              showMemory
                ? "bg-amber-500/20 text-amber-300"
                : "text-slate-500 hover:text-amber-300 hover:bg-amber-500/10"
            }`}
            title={`Memoria de ${activeAgentInfo.name || activeAgentInfo.id}`}
          >
            <Brain size={15} />
          </button>
          {!hideHistoryControls && (
            <button
              onClick={() => {
                setShowHistory((v) => !v);
                // Cerrar Memory si está abierto para no solapar.
                if (showMemory) setShowMemory(false);
              }}
              className={`p-2 rounded-lg transition-colors ${
                showHistory
                  ? "bg-purple-500/20 text-purple-300"
                  : "text-slate-500 hover:text-white hover:bg-white/5"
              }`}
              title="Historial"
            >
              <Clock size={15} />
            </button>
          )}
          {messages.length > 0 && (
            <button
              onClick={clearMessages}
              className="p-2 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
              title="Limpiar chat"
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-5 py-4 space-y-5"
      >
        {messages.length === 0 && !isStreaming && (
          <div className="flex items-center justify-center min-h-[50vh]">
            <div className="text-center max-w-md px-2">
              <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl mx-auto mb-3 sm:mb-5 flex items-center justify-center bg-gradient-to-br from-purple-500/10 to-amber-500/10 border border-purple-500/20">
                <Sparkles size={22} className="text-purple-400 sm:hidden" />
                <Sparkles size={28} className="text-purple-400 hidden sm:block" />
              </div>
              <p className="text-sm sm:text-base text-white font-bold mb-1 sm:mb-2">
                {isMulti
                  ? `Análisis de ${subjectIds!.length} personas`
                  : compactEmptyState
                  ? "Pregúntale a la carta"
                  : "Consulta Astrológica"}
              </p>
              <p className="text-xs sm:text-sm text-slate-500 mb-3 sm:mb-6">
                {isMulti
                  ? "Eros ya tiene cargados los perfiles. Pregunta sobre la dinámica, complementos o tensiones del grupo."
                  : compactEmptyState
                  ? "Urania conoce tu carta. Pregunta sobre planetas, casas, aspectos o patrones."
                  : "Pregunta lo que quieras; el oráculo conoce tu perfil natal."}
              </p>

              <div className="flex flex-wrap justify-center gap-1.5 sm:gap-2">
                {(isMulti
                  ? [
                      { emoji: "\uD83D\uDC95", text: "\u00BFC\u00F3mo se complementan?" },
                      { emoji: "\u26A1", text: "Zonas de tensi\u00F3n principales" },
                      { emoji: "\uD83E\uDDEC", text: "Din\u00E1micas que se repiten" },
                      { emoji: "\uD83C\uDF1F", text: "Superpoderes juntos" },
                    ]
                  : compactEmptyState
                  ? [
                      { emoji: "\u2600", text: "\u00BFQu\u00E9 dice mi Sol?" },
                      { emoji: "\u263D", text: "Mi Luna y mis emociones" },
                      { emoji: "\u2191", text: "Cu\u00E1l es mi Ascendente" },
                      { emoji: "\u26A1", text: "Patrones y stelliums" },
                    ]
                  : [
                      { emoji: "\u2B50", text: "Explica mi carta natal" },
                      { emoji: "\u23F3", text: "Tr\u00E1nsitos de hoy" },
                      { emoji: "\uD83D\uDC95", text: "Compatibilidad de pareja" },
                      { emoji: "\uD83C\uDCCF", text: "Mejor momento para iniciar un proyecto" },
                    ]
                ).map((s) => (
                  <button
                    key={s.text}
                    onClick={() => setInputText(s.text)}
                    className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-[#0f1729] border border-[#1e3054] text-[10px] sm:text-xs text-slate-400 hover:text-white hover:border-purple-500/30 transition-all"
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
              <div key={i} className="flex justify-end">
                <div className="max-w-[80%] px-4 py-3 rounded-2xl bg-purple-500/10 border border-purple-500/20">
                  <p className="text-sm text-white whitespace-pre-wrap">{msg.content}</p>
                  {msg.files && <MessageFileChips files={msg.files} />}
                </div>
              </div>
            );
          }

          const steps = msg.agentSteps || [];
          const isCurrentResponse = i === messages.length - 1 && isStreaming;

          if (steps.length === 0 && !msg.content) return null;

          return (
            <div key={i} className="space-y-2">
              <PlanHeader steps={steps} />
              {steps.map((step, si) => (
                <AgentPipelineCard
                  key={`${step.agent_id}-${si}`}
                  step={step}
                  isLast={si === steps.length - 1}
                  isStreaming={isCurrentResponse}
                />
              ))}
            </div>
          );
        })}

        {/* Live pipeline */}
        {isStreaming && agentSteps.length > 0 && messages.length > 0 && !messages[messages.length - 1]?.agentSteps?.length && (
          <div className="space-y-2">
            <PlanHeader steps={agentSteps} />
            {agentSteps.map((step, si) => (
              <AgentPipelineCard
                key={`live-${step.agent_id}-${si}`}
                step={step}
                isLast={si === agentSteps.length - 1}
                isStreaming={true}
              />
            ))}
          </div>
        )}

        {isThinkingGlobal && (
          <div className="flex items-center gap-3 text-sm text-purple-300 py-3">
            <CosmicSpinner size="md" />
            <span className={`transition-opacity duration-300 ${globalCosmicFade ? "opacity-100" : "opacity-0"}`}>
              {globalCosmicMsg}
            </span>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="shrink-0 px-5 pt-3 pb-3 border-t border-[#1e3054] bg-[#0B1120]">
        <div className="max-w-3xl mx-auto space-y-2">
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
              ref={textareaRef}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder={inputPlaceholder || "Pregunta sobre tu carta natal, tránsitos, compatibilidad…"}
              rows={1}
              className="flex-1 bg-[#080E1A] border border-[#1e3054] rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-purple-500/50 resize-none leading-snug"
              style={{ minHeight: "44px", maxHeight: "160px" }}
            />
            <button
              onClick={handleSend}
              disabled={!inputText.trim() || isStreaming || isUploading}
              className="shrink-0 w-10 h-10 rounded-xl bg-purple-500 hover:bg-purple-400 disabled:bg-slate-700 disabled:text-slate-500 text-white flex items-center justify-center transition-colors"
            >
              <Send size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* History panel — overlay absoluto al lado derecho */}
      {showHistory && !hideHistoryControls && (
        <HistoryPanel
          onClose={() => setShowHistory(false)}
          onLoadConversation={loadConv}
          activeConversationId={activeConvId}
          agentId={ASTRO_AGENT_ID}
          userId={userId}
          accentColor="purple"
          filterBySubjectId={subjectId}
          renderItemBadge={(conv) => {
            const md = conv.metadata || {};
            const mode = md.mode as string | undefined;
            const sn = (md.subject_name as string | undefined) || "";
            const sid = md.subject_id as string | undefined;
            // Modo comparación: badge con icono distinto y conteo de
            // personas. Si la conv guardó `n_subjects`, lo mostramos;
            // si no, fallback al subject_name (que ya viene formateado
            // como "Comparación · N personas").
            if (mode === "comparison") {
              const n = (md.n_subjects as number | undefined) || 0;
              const at = (md.analysis_type as string | undefined) || "general";
              const typeEmoji: Record<string, string> = {
                general: "💞",
                amoroso: "💕",
                familiar: "❉",
                amistad: "❀",
                negocios: "💼",
                karmico: "🔮",
              };
              const emoji = typeEmoji[at] || "💞";
              const suffix = at !== "general" ? ` · ${at}` : "";
              return (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-gradient-to-r from-purple-500/15 to-amber-500/15 text-amber-200 border border-amber-500/30 font-bold whitespace-nowrap">
                  {emoji} {n > 0 ? `${n} personas` : sn || "Comparación"}
                  {suffix && <span className="text-purple-300/80 font-normal">{suffix}</span>}
                </span>
              );
            }
            // Modo single: badge con emoji según relationship (self vs other).
            if (!sn) return null;
            const emoji = sid === "self" ? "✦" : "○";
            return (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-200 border border-purple-500/20">
                {emoji} {sn}
              </span>
            );
          }}
        />
      )}

      {/* Memory panel — overlay del agente activo (dinámico). Reutiliza
          el endpoint /api/memory/{agent_id} y el hook useMemory, igual que
          el chat principal cerebro_central. El agentId cambia si el usuario
          está en multi-agente (Hermes orquesta varios) — se muestra el
          último que respondió, lo que coincide con la información más
          relevante en ese momento. */}
      {showMemory && (
        <AstroMemoryPanel
          agentId={activeAgentInfo.id}
          agentName={activeAgentInfo.name}
          agentEmoji={activeAgentInfo.emoji}
          userId={userId}
          onClose={() => setShowMemory(false)}
        />
      )}

      {/* Reporte PDF — modal fullscreen con el reporte print-ready.
          Solo en modo single: el reporte muestra portada con el subject +
          su perfil natal + análisis del chat (markdown estructurado con
          tablas, headers, listas). El user puede imprimir/PDF o descargar
          PNG. */}
      {showReport && reportSubject && (
        <AstrologyReport
          subjects={[reportSubject]}
          chatTranscript={buildLocalTranscript()}
          titleOverride={
            pinAgent === "urania"
              ? `Carta natal de ${reportSubject.name}`
              : `Lectura de ${reportSubject.name}`
          }
          subtitleOverride={
            pinAgent === "urania"
              ? "Análisis profundo de la carta natal con interpretación de Urania."
              : "Conversación con el oráculo de PalomaOS."
          }
          onClose={() => {
            setShowReport(false);
            setReportSubject(null);
          }}
        />
      )}

      {/* Modal de export PDF parametrizado del chat — última/s respuesta(s)
          del agente con opción de incluir las preguntas. Más liviano que
          el reporte completo: no requiere subjectId, no fetchea perfil
          natal, simplemente toma `messages` ya cargados. */}
      {showMessagesExport && (
        <ChatMessagesPdfExportModal
          messages={messages}
          onClose={() => setShowMessagesExport(false)}
          title={
            subjectName
              ? `Conversación astrológica · ${subjectName}`
              : "Conversación con el oráculo"
          }
          filenamePrefix={
            subjectName
              ? `oraculo-${subjectName.replace(/[^a-zA-Z0-9-_]/g, "")}`
              : "oraculo-conversacion"
          }
          accent="purple"
        />
      )}
    </DropZone>
  );
}
