"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import {
  ArrowLeft,
  Users,
  FileText,
  RefreshCw,
  AlertCircle,
  Loader2,
  LayoutDashboard,
  Sparkles,
  Timer,
  MessageCircle,
} from "lucide-react";
import { AstrologiaChatView } from "../AstrologiaChatView";
import { ComparisonHeader } from "./ComparisonHeader";
import { ComparisonScores } from "./ComparisonScores";
import { AstrologyReport } from "./AstrologyReport";
import { HouseOverlayMatrix } from "./HouseOverlayMatrix";
import { CompositeCard } from "./CompositeCard";
import { NatalChartCompare } from "./NatalChartCompare";
import { SynastryTimeline } from "./SynastryTimeline";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import type { ChatMessage as ChatMessageType } from "@/types/paloma-os";
import type { BirthProfileMinimal, CompareResponse } from "./types";
import type { RelationshipAnalysisType } from "./MultiSubjectSelectorModal";

// Etiquetas humanas para mostrar el tipo de análisis activo en la toolbar.
const ANALYSIS_TYPE_LABELS: Record<RelationshipAnalysisType, { emoji: string; label: string }> = {
  general: { emoji: "✦", label: "General" },
  amoroso: { emoji: "💕", label: "Amoroso" },
  familiar: { emoji: "❉", label: "Familiar" },
  amistad: { emoji: "❀", label: "Amistad" },
  negocios: { emoji: "💼", label: "Negocios" },
  karmico: { emoji: "🔮", label: "Kármico" },
};

/**
 * Vista de comparación multi-subject. Orquesta:
 *   1. Fetch a `/api/astrology/compare` (datos pre-calculados, sin LLM).
 *   2. Render de Header (cards) + Scores (matriz Discepolo) + GroupDynamics.
 *   3. Chat embebido con AstrologiaChatView en modo multi (subjectIds[]).
 *   4. Botón "Generar reporte" que abre AstrologyReport modal.
 *
 * Robustez:
 *   - El fetch corre UNA vez al montar (deps = subjectIds.join).
 *   - Loading skeleton mientras llega la respuesta.
 *   - Error con CTA retry si falla.
 *   - Mensaje de "comparación parcial" si algunos subject_ids no se cargaron.
 *
 * Patrón: replica la estructura visual de ExamComparisonView (salud/examenes)
 * para mantener consistencia con el resto de la app.
 */

interface ComparisonViewProps {
  userId: string;
  subjectIds: string[];
  subjects: BirthProfileMinimal[];
  /** Tipo de análisis (amoroso, familiar, negocios, etc.) — enfoca la
   *  lectura de Eros sin descartar los otros aspectos. Default "general". */
  analysisType?: RelationshipAnalysisType;
  onExit: () => void;
  onEditSelection: () => void;
}

type ComparisonTab = "overview" | "charts" | "timeline" | "chat";

export function ComparisonView({
  userId,
  subjectIds,
  subjects,
  analysisType = "general",
  onExit,
  onEditSelection,
}: ComparisonViewProps) {
  const typeMeta = ANALYSIS_TYPE_LABELS[analysisType] || ANALYSIS_TYPE_LABELS.general;
  const prefersReduced = useReducedMotion();
  const [compareData, setCompareData] = useState<CompareResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showReport, setShowReport] = useState(false);
  const [tab, setTab] = useState<ComparisonTab>("overview");

  // Snapshot de los mensajes del chat (markdown crudo). Se actualiza vía
  // callback `onMessagesChange` del AstrologiaChatView — fuente de verdad
  // para el reporte PDF estructurado (tablas, headers, listas).
  const [chatMessages, setChatMessages] = useState<ChatMessageType[]>([]);

  // Container del chat — sigue usándose para inyectar prompts desde widgets
  // (HouseOverlayMatrix, CompositeCard) al textarea via dispatch.
  const chatContainerRef = useRef<HTMLDivElement | null>(null);

  // Key estable para el efecto: cambios en el array significan re-fetch.
  const idsKey = subjectIds.join(",");

  const fetchCompare = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${getSSEBaseUrl()}/api/astrology/compare`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: userId, subject_ids: subjectIds }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.error || `HTTP ${res.status}`);
      }
      const data: CompareResponse = await res.json();
      if (data.error) throw new Error(data.error);
      setCompareData(data);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Error inesperado";
      setError(msg);
      toast.error("No se pudo calcular la comparación", { description: msg });
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, idsKey]);

  useEffect(() => {
    fetchCompare();
  }, [fetchCompare]);

  // Extrae el transcript del chat como markdown CRUDO (no innerText),
  // preservando tablas, headers, listas, negritas. El método anterior
  // (DOM scraping con `.innerText`) colapsaba todo a texto plano.
  //
  // Estructura del transcript:
  //   ### 🔮 Hermes (orquestador)
  //   [markdown del step]
  //   ---
  //   ### ⭐ Urania
  //   [markdown del step]
  //   ---
  //   ### 💕 Eros
  //   [markdown del step]
  //
  // Para mensajes assistant SIN agentSteps (caso edge), usa m.content directo.
  // Para mensajes user, los incluimos como "**Tu pregunta:**" para contexto.
  const getChatTranscriptMarkdown = useCallback((): string => {
    if (chatMessages.length === 0) return "";
    const blocks: string[] = [];
    // Tomar las últimas 6 interacciones (suficiente para 2-3 rondas con
    // contexto, sin saturar el PDF).
    const recent = chatMessages.slice(-6);
    for (const m of recent) {
      if (m.role === "user") {
        const text = (m.content || "").trim();
        if (text) {
          blocks.push(`**Tu pregunta:** ${text}`);
        }
        continue;
      }
      // assistant
      if (m.agentSteps && m.agentSteps.length > 0) {
        for (const step of m.agentSteps) {
          const response = (step.response || "").trim();
          if (!response) continue;
          const emoji = step.agent_emoji || "🔮";
          const name = step.agent_name || step.agent_id || "Agente";
          blocks.push(`### ${emoji} ${name}\n\n${response}`);
        }
      } else if (m.content) {
        const text = m.content.trim();
        if (text) blocks.push(text);
      }
    }
    return blocks.join("\n\n---\n\n");
  }, [chatMessages]);

  const overlayAnim = prefersReduced
    ? {}
    : {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        transition: { duration: 0.2 },
      };

  // Helper para que cualquier widget (HouseOverlayMatrix, AffinityBreakdown,
  // NatalChartCompare, SynastryTimeline) pueda inyectar un prompt al chat:
  // cambia a la tab "chat" y rellena el textarea cuando aparezca.
  // pendingPrompt: prompt a inyectar en el chat al cambiar de tab.
  // Importante: NO remontamos el chat al cambiar pendingPrompt — eso
  // borraba la conversación previa con Eros. En su lugar el chat tiene
  // un useEffect que sincroniza initialPrompt → inputText cuando la prop
  // cambia, sin reset del estado. Por eso bumpeamos pendingPromptVersion
  // (no key) para que React vea que la prop cambió aunque el string
  // sea distinto al previo.
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [pendingPromptVersion, setPendingPromptVersion] = useState(0);
  const handleAskAgent = useCallback((prompt: string) => {
    setPendingPrompt(prompt);
    setPendingPromptVersion((v) => v + 1);
    setTab("chat");
    toast.info("Pregunta cargada en el chat", { duration: 1500 });
  }, []);

  return (
    <motion.div
      {...overlayAnim}
      className="h-full flex flex-col bg-[#080E1A]"
    >
      {/* Toolbar */}
      <div className="shrink-0 border-b border-purple-500/10 bg-[#0B1120]/80 backdrop-blur">
        <div className="max-w-6xl mx-auto px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2">
          <button
            onClick={onExit}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
            title="Volver a vista individual"
          >
            <ArrowLeft size={13} />
            <span className="hidden sm:inline">Salir</span>
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <Users size={13} className="text-amber-300 shrink-0" />
            <p className="text-xs font-bold text-white truncate">
              Análisis comparativo
              <span className="hidden sm:inline text-slate-500 font-normal ml-1.5">
                ({subjects.length} personas)
              </span>
            </p>
            {/* Badge del tipo de análisis activo — recordatorio visual al
                usuario del enfoque que eligió en el formulario. Click =
                abrir selector para cambiar. */}
            <button
              onClick={onEditSelection}
              className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-gradient-to-br from-purple-500/15 to-amber-500/10 border border-amber-500/30 text-amber-200 hover:border-amber-400/50 transition-colors shrink-0"
              title={`Tipo de análisis: ${typeMeta.label} (click para cambiar)`}
            >
              <span aria-hidden="true">{typeMeta.emoji}</span>
              {typeMeta.label}
            </button>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={onEditSelection}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-purple-300 hover:text-amber-300 hover:bg-purple-500/10 transition-colors"
              title="Editar selección"
            >
              <span className="hidden sm:inline">Editar</span>
              <Users size={13} className="sm:hidden" />
            </button>
            <button
              onClick={() => {
                if (!compareData) {
                  toast.error("Espera a que cargue el análisis");
                  return;
                }
                setShowReport(true);
              }}
              disabled={loading || !compareData}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-gradient-to-br from-purple-500 to-amber-500 text-white hover:from-purple-400 hover:to-amber-400 disabled:from-slate-700 disabled:to-slate-700 disabled:text-slate-500 disabled:cursor-not-allowed transition-all"
              title="Generar reporte imprimible / PDF"
            >
              <FileText size={12} />
              <span className="hidden sm:inline">Reporte</span>
            </button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      {compareData && !loading && !error && (
        <div className="shrink-0 border-b border-purple-500/10 bg-[#0B1120]/60">
          <div className="max-w-6xl mx-auto px-3 sm:px-5 flex gap-1 overflow-x-auto">
            <ComparisonTabBtn
              active={tab === "overview"}
              onClick={() => setTab("overview")}
              icon={<LayoutDashboard size={12} />}
              label="Resumen"
              hint="Scores y dinámica"
            />
            <ComparisonTabBtn
              active={tab === "charts"}
              onClick={() => setTab("charts")}
              icon={<Sparkles size={12} />}
              label="Cartas natales"
              hint="Big Three y balances"
            />
            <ComparisonTabBtn
              active={tab === "timeline"}
              onClick={() => setTab("timeline")}
              icon={<Timer size={12} />}
              label="Timeline"
              hint="Tránsitos y retornos"
            />
            <ComparisonTabBtn
              active={tab === "chat"}
              onClick={() => setTab("chat")}
              icon={<MessageCircle size={12} />}
              label="Oráculo"
              hint="Pregunta a Eros"
              highlight
            />
          </div>
        </div>
      )}

      {/* Contenido. En la tab "chat" NO ponemos overflow-y-auto en el
          contenedor exterior para que el chat ocupe todo el espacio sin
          generar doble scroll. En las demás tabs sí hay scroll outer
          porque el contenido (cards, tablas) puede ser largo. */}
      <div
        className={
          tab === "chat"
            ? "flex-1 min-h-0 flex flex-col"
            : "flex-1 overflow-y-auto"
        }
      >
        <div
          className={
            tab === "chat"
              ? "max-w-6xl mx-auto w-full flex-1 min-h-0 flex flex-col"
              : "max-w-6xl mx-auto"
          }
        >
          {/* Header SIEMPRE visible: cards de los sujetos */}
          <ComparisonHeader
            subjects={subjects}
            astroData={compareData?.subjects}
          />

          {/* Loading */}
          {loading && (
            <div className="px-5 py-8 flex flex-col items-center gap-3 text-slate-400">
              <Loader2 size={28} className="animate-spin text-purple-400" />
              <p className="text-xs">
                Calculando sinastrías entre {subjects.length} personas…
              </p>
              <p className="text-[10px] text-slate-600">
                {subjects.length >= 4
                  ? "Esto puede tardar 5-10s con muchas personas."
                  : "Será instantáneo."}
              </p>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="mx-3 sm:mx-5 my-4 rounded-xl border border-red-500/30 bg-red-500/5 p-4 flex flex-col sm:flex-row items-start gap-3">
              <AlertCircle size={18} className="text-red-400 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-red-300 mb-1">
                  No se pudo calcular la comparación
                </p>
                <p className="text-xs text-red-400/80 mb-2 break-all">{error}</p>
                <button
                  onClick={fetchCompare}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-red-500/15 hover:bg-red-500/25 text-red-200 transition-colors"
                >
                  <RefreshCw size={12} />
                  Reintentar
                </button>
              </div>
            </div>
          )}

          {/* TAB: Resumen — scores + overlays + composite */}
          {compareData && !loading && !error && tab === "overview" && (
            <>
              <ComparisonScores
                data={compareData}
                userId={userId}
                subjectIds={subjectIds}
                analysisType={analysisType}
                onAskAgent={handleAskAgent}
              />

              {/* House overlays bidireccionales */}
              {compareData.pairwise.length > 0 && (
                <div className="px-3 sm:px-5 pb-3">
                  <div className="flex items-center gap-2 mb-2.5">
                    <p className="text-[10px] font-black uppercase tracking-[0.25em] text-purple-300/80">
                      House overlays (planetas en casas del otro)
                    </p>
                  </div>
                  <HouseOverlayMatrix
                    pairs={compareData.pairwise}
                    subjects={compareData.subjects}
                    onAskAgent={handleAskAgent}
                  />
                </div>
              )}

              {/* Carta compuesta — solo N=2 */}
              {compareData.n_subjects === 2 && compareData.pairwise[0] && (
                <div className="px-3 sm:px-5 pb-5">
                  <CompositeCard
                    pair={compareData.pairwise[0]}
                    onAskAgent={handleAskAgent}
                  />
                </div>
              )}
            </>
          )}

          {/* TAB: Cartas natales */}
          {compareData && !loading && !error && tab === "charts" && (
            <NatalChartCompare
              data={compareData}
              userId={userId}
              subjectIds={subjectIds}
              onAskAgent={handleAskAgent}
            />
          )}

          {/* TAB: Timeline (tránsitos por sujeto) */}
          {compareData && !loading && !error && tab === "timeline" && (
            <SynastryTimeline
              userId={userId}
              subjects={subjects}
              onAskAgent={handleAskAgent}
            />
          )}

          {/* TAB: Oráculo (chat embebido). Ahora ocupa todo el espacio
              vertical restante — el chat es la pieza protagónica del flujo
              astrológico. flex-1 + min-h-0 hace que el textarea quede al
              fondo y el área de mensajes pueda scrollear sola. */}
          {compareData && !loading && !error && tab === "chat" && (
            <div
              ref={chatContainerRef}
              className="mx-3 sm:mx-5 my-3 rounded-2xl border border-purple-500/15 bg-[#0B1120] overflow-hidden flex flex-col flex-1 min-h-0"
            >
              <AstrologiaChatView
                userId={userId}
                subjectIds={subjectIds}
                subjectName={`Comparación · ${subjects.length} personas`}
                pinAgent="eros"
                relationshipType={analysisType}
                initialPrompt={pendingPrompt || undefined}
                initialPromptVersion={pendingPromptVersion}
                inputPlaceholder={
                  analysisType === "general"
                    ? `Pregúntale a Eros sobre la dinámica entre estas ${subjects.length} personas…`
                    : `Análisis ${typeMeta.label.toLowerCase()} entre ${subjects.length} personas — pregúntale a Eros`
                }
                onMessagesChange={setChatMessages}
              />
            </div>
          )}
        </div>
      </div>

      {/* Modal de reporte */}
      <AnimatePresence>
        {showReport && compareData && (
          <AstrologyReport
            compareData={compareData}
            subjects={subjects}
            chatTranscript={getChatTranscriptMarkdown()}
            onClose={() => setShowReport(false)}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function ComparisonTabBtn({
  active,
  onClick,
  icon,
  label,
  hint,
  highlight = false,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  hint: string;
  /** Si highlight, la tab se ve como un CTA primario incluso inactiva.
   *  Pensado para "Oráculo" — el chat es la pieza protagónica. */
  highlight?: boolean;
}) {
  if (highlight) {
    return (
      <button
        onClick={onClick}
        className={`shrink-0 flex items-center gap-1.5 px-3 py-2 border-b-2 transition-all text-xs font-bold relative ${
          active
            ? "border-amber-400 text-amber-200"
            : "border-transparent text-purple-200 hover:text-amber-200 hover:border-amber-400/40"
        }`}
        title={hint}
      >
        <span className="relative flex items-center justify-center w-5 h-5 rounded-md bg-gradient-to-br from-purple-500/30 to-amber-500/20">
          {icon}
        </span>
        <span>{label}</span>
        {!active && (
          <span
            className="absolute -top-0.5 right-1 w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse"
            aria-hidden
          />
        )}
      </button>
    );
  }
  return (
    <button
      onClick={onClick}
      className={`shrink-0 flex items-center gap-1.5 px-3 py-2 border-b-2 transition-colors text-xs font-semibold ${
        active
          ? "border-amber-400 text-amber-200"
          : "border-transparent text-slate-400 hover:text-purple-200 hover:border-purple-500/40"
      }`}
      title={hint}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
