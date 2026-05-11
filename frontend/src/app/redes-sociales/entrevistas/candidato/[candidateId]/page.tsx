"use client";

/**
 * Dashboard agregado por candidato — perfil sintetizado a partir de TODAS sus
 * entrevistas analizadas, con chat para preguntas específicas.
 *
 * UX:
 *  - Si no existe perfil cacheado: botón "Generar análisis" lanza el job y
 *    muestra spinner; al terminar se renderiza el dashboard.
 *  - Si existe: muestra fortalezas, debilidades, origen/influencia, y momentos
 *    comprometedores con citas literales y enlace al video.
 *  - Botón "Regenerar" para refrescar usando entrevistas nuevas.
 *  - Sidebar/abajo: chat con orchestrator inyectando el perfil como contexto
 *    para que las respuestas sean del candidato seleccionado, no genéricas.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft, Loader2, RefreshCw, Sparkles, AlertTriangle,
  TrendingUp, MapPin, MessageSquare, Send, ExternalLink, Quote,
} from "lucide-react";
import { CANDIDATE_LABELS, CANDIDATE_COLORS } from "@/components/redes-sociales/CandidateSelector";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

// ─────────────────────────── Types ───────────────────────────

interface StrengthOrWeakness {
  title: string;
  evidence: string;
  examples?: string[];
}

interface CompromisingMoment {
  quote: string;
  context?: string;
  why_problematic?: string;
  video_id?: string;
  video_title?: string;
  severity?: "leve" | "moderada" | "grave" | string;
}

interface OriginInfluence {
  region?: string;
  base?: string;
  narrative_anchors?: string[];
}

interface CandidateProfile {
  candidate_id: string;
  candidate_name: string;
  interviews_count: number;
  total_views: number;
  avg_aggressiveness?: number | null;
  tone_distribution?: Record<string, number>;
  main_topics?: { topic: string; count: number }[];
  contradictions_count: number;
  attacks_count: number;
  promises_count: number;
  strengths: StrengthOrWeakness[];
  weaknesses: StrengthOrWeakness[];
  origin_influence: OriginInfluence;
  compromising_moments: CompromisingMoment[];
  narrative_summary: string;
  generated_at: string;
}

interface InFlight {
  running?: boolean;
  started_at?: string;
  finished_at?: string;
  error?: string;
}

interface ProfileResponse {
  profile: CandidateProfile | null;
  in_flight: InFlight | null;
}

// ─────────────────────────── Component ───────────────────────────

export default function CandidateDashboardPage() {
  const router = useRouter();
  const params = useParams<{ candidateId: string }>();
  const candidateId = params.candidateId;
  const candidateLabel = CANDIDATE_LABELS[candidateId] || candidateId;
  const candidateColor = CANDIDATE_COLORS[candidateId] || "#3B82F6";

  const [profile, setProfile] = useState<CandidateProfile | null>(null);
  const [inFlight, setInFlight] = useState<InFlight | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProfile = useCallback(async () => {
    try {
      const res = await fetch(
        `${PALOMA_OS_URL}/api/social/interviews/candidate-analysis/${encodeURIComponent(candidateId)}`,
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: ProfileResponse = await res.json();
      setProfile(data.profile);
      setInFlight(data.in_flight);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "error");
    } finally {
      setLoading(false);
    }
  }, [candidateId]);

  useEffect(() => { fetchProfile(); }, [fetchProfile]);

  // Poll mientras hay job in-flight
  useEffect(() => {
    if (!inFlight?.running) return;
    const t = setInterval(fetchProfile, 5000);
    return () => clearInterval(t);
  }, [inFlight?.running, fetchProfile]);

  const triggerAnalysis = useCallback(async () => {
    try {
      const res = await fetch(`${PALOMA_OS_URL}/api/social/interviews/candidate-analysis`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidate_id: candidateId, candidate_label: candidateLabel }),
      });
      if (!res.ok && res.status !== 202) throw new Error(`HTTP ${res.status}`);
      setInFlight({ running: true, started_at: new Date().toISOString() });
      // primer fetch en 1s
      setTimeout(fetchProfile, 1000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "error");
    }
  }, [candidateId, candidateLabel, fetchProfile]);

  const isRunning = !!inFlight?.running;
  const hasProfile = !!profile;
  const profileAge = profile?.generated_at
    ? Math.round((Date.now() - new Date(profile.generated_at).getTime()) / (1000 * 60 * 60 * 24))
    : null;

  // ─────────────────────────── Render ───────────────────────────
  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => router.push("/redes-sociales/entrevistas")}
            className="p-2 rounded-lg text-campaign-text-sec dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-[#1e3054]"
            aria-label="Volver"
          >
            <ArrowLeft size={16} />
          </button>
          <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: candidateColor }} />
          <div className="min-w-0">
            <h1 className="text-xl font-black text-campaign-text dark:text-white truncate">
              {candidateLabel}
            </h1>
            <p className="text-xs text-campaign-text-sec dark:text-slate-500">
              Perfil agregado · {profile?.interviews_count ?? "—"} entrevistas analizadas
              {profileAge !== null && (
                <span className="ml-2">· generado hace {profileAge === 0 ? "hoy" : `${profileAge}d`}</span>
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={triggerAnalysis}
            disabled={isRunning}
            className="flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl bg-campaign-primary text-white disabled:opacity-50 hover:bg-campaign-dark transition-colors"
          >
            {isRunning ? <Loader2 size={14} className="animate-spin" /> : (hasProfile ? <RefreshCw size={14} /> : <Sparkles size={14} />)}
            {isRunning ? "Generando..." : hasProfile ? "Regenerar" : "Generar análisis"}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-3 text-xs text-red-500 flex items-center gap-2">
          <AlertTriangle size={14} /> {error}
        </div>
      )}

      {/* Empty state */}
      {!loading && !hasProfile && !isRunning && (
        <div className="rounded-2xl border border-dashed border-gray-200 dark:border-[#1e3054] p-8 text-center bg-white dark:bg-[#0f1729]">
          <Sparkles size={28} className="mx-auto text-campaign-primary mb-3" />
          <p className="text-sm font-medium text-campaign-text dark:text-white">
            Aún no hay perfil generado
          </p>
          <p className="text-xs text-campaign-text-sec dark:text-slate-500 mt-1 mb-4 max-w-md mx-auto">
            El sistema agregará todas las entrevistas analizadas de {candidateLabel} y producirá un
            perfil con fortalezas, debilidades, origen/influencia y momentos comprometedores.
          </p>
          <button
            onClick={triggerAnalysis}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-xl bg-campaign-primary text-white hover:bg-campaign-dark"
          >
            <Sparkles size={14} /> Generar análisis
          </button>
        </div>
      )}

      {/* Running state */}
      {isRunning && !hasProfile && (
        <div className="rounded-2xl border border-campaign-primary/30 bg-campaign-primary/5 p-6 text-center">
          <Loader2 size={28} className="mx-auto text-campaign-primary animate-spin mb-3" />
          <p className="text-sm font-medium text-campaign-text dark:text-white">
            Analizando entrevistas de {candidateLabel}…
          </p>
          <p className="text-xs text-campaign-text-sec dark:text-slate-500 mt-1">
            Esto puede tomar 30–90 segundos. Refrescamos automáticamente.
          </p>
        </div>
      )}

      {/* Dashboard */}
      {hasProfile && profile && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Columna principal (stats + bloques) */}
          <div className="lg:col-span-2 space-y-5">
            {/* Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <StatCard label="Entrevistas" value={profile.interviews_count} />
              <StatCard label="Visualizaciones" value={fmt(profile.total_views || 0)} />
              <StatCard label="Agresividad" value={profile.avg_aggressiveness != null ? `${profile.avg_aggressiveness}/10` : "—"} />
              <StatCard label="Contradicciones" value={profile.contradictions_count || 0} />
            </div>

            {/* Narrative summary */}
            {profile.narrative_summary && (
              <div className="rounded-2xl border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] p-5">
                <p className="text-xs font-bold uppercase tracking-wide text-campaign-text-sec dark:text-slate-500 mb-2">
                  Resumen ejecutivo
                </p>
                <p className="text-sm text-campaign-text dark:text-white leading-relaxed">
                  {profile.narrative_summary}
                </p>
              </div>
            )}

            {/* Origen e influencia */}
            <div className="rounded-2xl border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] p-5">
              <div className="flex items-center gap-2 mb-3">
                <MapPin size={14} className="text-campaign-primary" />
                <h3 className="text-sm font-bold text-campaign-text dark:text-white">Origen e influencia</h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {profile.origin_influence?.region && (
                  <Field label="Región" value={profile.origin_influence.region} />
                )}
                {profile.origin_influence?.base && (
                  <Field label="Base electoral" value={profile.origin_influence.base} />
                )}
              </div>
              {profile.origin_influence?.narrative_anchors && profile.origin_influence.narrative_anchors.length > 0 && (
                <div className="mt-3">
                  <p className="text-[10px] font-medium uppercase tracking-wide text-campaign-text-sec dark:text-slate-500 mb-1.5">
                    Temas eje
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {profile.origin_influence.narrative_anchors.map((a, i) => (
                      <span key={i} className="text-[11px] px-2 py-1 rounded-full bg-campaign-primary/10 text-campaign-primary border border-campaign-primary/20">
                        {a}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Fortalezas */}
            <SectionList
              title="Fortalezas"
              items={profile.strengths}
              icon={<TrendingUp size={14} />}
              accent="emerald"
              emptyMsg="Aún no se identificaron fortalezas claras."
            />

            {/* Debilidades */}
            <SectionList
              title="Debilidades"
              items={profile.weaknesses}
              icon={<AlertTriangle size={14} />}
              accent="rose"
              emptyMsg="Aún no se identificaron debilidades claras."
            />

            {/* Momentos comprometedores */}
            <CompromisingSection moments={profile.compromising_moments || []} />
          </div>

          {/* Sidebar: Chat */}
          <div className="lg:col-span-1">
            <div className="lg:sticky lg:top-4">
              <CandidateChat candidateId={profile.candidate_id} candidateLabel={profile.candidate_name} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────── Subcomponents ───────────────────────────

function fmt(n: number) {
  return n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : String(n);
}

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] p-3">
      <p className="text-[10px] font-medium uppercase tracking-wide text-campaign-text-sec dark:text-slate-500">{label}</p>
      <p className="text-lg font-black text-campaign-text dark:text-white mt-0.5">{value}</p>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] font-medium uppercase tracking-wide text-campaign-text-sec dark:text-slate-500">{label}</p>
      <p className="text-sm text-campaign-text dark:text-white mt-0.5">{value}</p>
    </div>
  );
}

const ACCENT_CLASSES = {
  emerald: {
    border: "border-emerald-500/30",
    bg: "bg-emerald-500/5",
    icon: "text-emerald-500",
    chip: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border-emerald-500/20",
  },
  rose: {
    border: "border-rose-500/30",
    bg: "bg-rose-500/5",
    icon: "text-rose-500",
    chip: "bg-rose-500/10 text-rose-600 dark:text-rose-300 border-rose-500/20",
  },
} as const;

function SectionList({
  title, items, icon, accent, emptyMsg,
}: {
  title: string;
  items: StrengthOrWeakness[];
  icon: React.ReactNode;
  accent: "emerald" | "rose";
  emptyMsg: string;
}) {
  const cls = ACCENT_CLASSES[accent];
  return (
    <div className={`rounded-2xl border ${cls.border} ${cls.bg} p-5`}>
      <div className="flex items-center gap-2 mb-3">
        <span className={cls.icon}>{icon}</span>
        <h3 className="text-sm font-bold text-campaign-text dark:text-white">{title}</h3>
        <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">({items.length})</span>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-campaign-text-sec dark:text-slate-500">{emptyMsg}</p>
      ) : (
        <div className="space-y-3">
          {items.map((it, i) => (
            <div key={i} className="rounded-lg bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] p-3">
              <p className="text-sm font-bold text-campaign-text dark:text-white">{it.title}</p>
              {it.evidence && (
                <p className="text-xs text-campaign-text-sec dark:text-slate-400 mt-1 leading-relaxed">
                  {it.evidence}
                </p>
              )}
              {it.examples && it.examples.length > 0 && (
                <div className="mt-2 space-y-1">
                  {it.examples.slice(0, 3).map((ex, j) => (
                    <div key={j} className={`text-[11px] px-2 py-1 rounded border ${cls.chip} flex items-start gap-1.5`}>
                      <Quote size={10} className="shrink-0 mt-0.5 opacity-60" />
                      <span className="italic">{ex}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function CompromisingSection({ moments }: { moments: CompromisingMoment[] }) {
  if (moments.length === 0) {
    return (
      <div className="rounded-2xl border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] p-5">
        <h3 className="text-sm font-bold text-campaign-text dark:text-white mb-1">Momentos comprometedores</h3>
        <p className="text-xs text-campaign-text-sec dark:text-slate-500">
          No se detectaron momentos donde el candidato haya quedado mal en sus entrevistas analizadas.
        </p>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5">
      <h3 className="text-sm font-bold text-campaign-text dark:text-white mb-3 flex items-center gap-2">
        <AlertTriangle size={14} className="text-amber-500" />
        Momentos comprometedores
        <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">({moments.length})</span>
      </h3>
      <div className="space-y-3">
        {moments.map((m, i) => (
          <div key={i} className="rounded-lg bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] p-3">
            <div className="flex items-start gap-2">
              <Quote size={14} className="text-amber-500 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-sm text-campaign-text dark:text-white italic">"{m.quote}"</p>
                {m.context && (
                  <p className="text-[11px] text-campaign-text-sec dark:text-slate-400 mt-1">
                    <span className="font-medium">Contexto:</span> {m.context}
                  </p>
                )}
                {m.why_problematic && (
                  <p className="text-[11px] text-campaign-text-sec dark:text-slate-400 mt-1">
                    <span className="font-medium">Por qué problemático:</span> {m.why_problematic}
                  </p>
                )}
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  {m.severity && (
                    <span className={`text-[10px] px-2 py-0.5 rounded-full border ${
                      m.severity === "grave" ? "bg-red-500/10 text-red-500 border-red-500/30"
                      : m.severity === "moderada" ? "bg-orange-500/10 text-orange-500 border-orange-500/30"
                      : "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 border-yellow-500/30"
                    }`}>
                      {m.severity}
                    </span>
                  )}
                  {m.video_id && (
                    <a
                      href={`https://www.youtube.com/watch?v=${m.video_id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] text-campaign-primary hover:underline flex items-center gap-1"
                    >
                      <ExternalLink size={10} />
                      {m.video_title ? m.video_title.slice(0, 60) + (m.video_title.length > 60 ? "…" : "") : "Ver video"}
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────── Chat por candidato ───────────────────────────
//
// Implementación standalone (no reusamos useOrchestratorChat porque el chat
// astrología/inteligencia tienen UI bastante personalizada). Aquí basta con
// streaming tokens del orquestador con un system prompt enriquecido vía
// `kb_filter` + `roles_context`.

type ChatMsg = { role: "user" | "assistant"; content: string };

function CandidateChat({ candidateId, candidateLabel }: { candidateId: string; candidateLabel: string }) {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const messagesRef = useRef<ChatMsg[]>([]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { messagesRef.current = messages; }, [messages]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const send = useCallback(async () => {
    const text = input.trim();
    if (!text || streaming) return;
    setInput("");
    const userMsg: ChatMsg = { role: "user", content: text };
    const assistantMsg: ChatMsg = { role: "assistant", content: "" };
    setMessages((m) => [...m, userMsg, assistantMsg]);
    setStreaming(true);

    try {
      // Inyectamos contexto del candidato como roles_context para que el
      // orchestrator entienda el dominio. El backend lee este campo y lo
      // incluye en el system prompt del agente seleccionado.
      const rolesContext = [
        `[CONTEXTO DEL CHAT] El usuario está consultando sobre el candidato presidencial ${candidateLabel} (id: ${candidateId}). Usa la herramienta rag_search_interviews si está disponible para citar entrevistas literales. Si no, responde con honestidad sobre los datos que tienes en KB. Siempre cita cuando uses información específica.`,
      ];

      const params = new URLSearchParams({
        message: text,
        history: JSON.stringify(messagesRef.current.filter((_, i, arr) => i < arr.length - 1).slice(-6)),
        roles_context: JSON.stringify(rolesContext),
      });
      const url = `${PALOMA_OS_URL}/api/chat/orchestrator/stream?${params.toString()}`;

      const es = new EventSource(url);
      let buffer = "";

      es.addEventListener("token", (e) => {
        const data = (e as MessageEvent).data;
        buffer += data;
        setMessages((m) => {
          const next = [...m];
          if (next.length > 0 && next[next.length - 1].role === "assistant") {
            next[next.length - 1] = { role: "assistant", content: buffer };
          }
          return next;
        });
      });
      es.addEventListener("done", () => { es.close(); setStreaming(false); });
      es.addEventListener("error", () => { es.close(); setStreaming(false); });
    } catch (e) {
      console.error("chat error:", e);
      setStreaming(false);
    }
  }, [input, streaming, candidateId, candidateLabel]);

  return (
    <div className="flex flex-col h-[70vh] min-h-[420px] rounded-2xl border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-200 dark:border-[#1e3054]">
        <MessageSquare size={14} className="text-campaign-primary" />
        <p className="text-xs font-bold text-campaign-text dark:text-white">
          Pregunta sobre {candidateLabel}
        </p>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 && (
          <div className="text-xs text-campaign-text-sec dark:text-slate-500 space-y-2">
            <p>Hazle preguntas específicas al candidato analizado:</p>
            <ul className="space-y-1 pl-3">
              <li>• ¿Cuál es su mayor punto débil?</li>
              <li>• ¿Qué tan consistente ha sido en su postura sobre seguridad?</li>
              <li>• Dame 3 momentos donde quedó mal en entrevistas.</li>
              <li>• ¿Quién es su base electoral más fuerte?</li>
            </ul>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[88%] px-3 py-2 rounded-xl text-xs ${
              m.role === "user"
                ? "bg-campaign-primary text-white"
                : "bg-gray-100 dark:bg-[#1e3054] text-campaign-text dark:text-white"
            } whitespace-pre-wrap break-words`}>
              {m.content || (streaming && i === messages.length - 1 ? "…" : "")}
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <div className="border-t border-gray-200 dark:border-[#1e3054] p-3">
        <div className="flex items-end gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault(); send();
              }
            }}
            placeholder={`Pregunta sobre ${candidateLabel}...`}
            rows={1}
            disabled={streaming}
            className="flex-1 bg-white dark:bg-[#080E1A] border border-gray-200 dark:border-[#1e3054] rounded-xl px-3 py-2 text-xs text-campaign-text dark:text-white placeholder-gray-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-campaign-primary resize-none max-h-32"
          />
          <button
            onClick={send}
            disabled={!input.trim() || streaming}
            className="shrink-0 w-9 h-9 rounded-xl bg-campaign-primary hover:bg-campaign-dark disabled:bg-gray-200 dark:disabled:bg-[#1e3054] disabled:text-slate-500 text-white flex items-center justify-center transition-colors"
          >
            {streaming ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
          </button>
        </div>
      </div>
    </div>
  );
}
