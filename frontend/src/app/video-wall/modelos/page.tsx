"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Cpu,
  Eye,
  ScanLine,
  SquareDashedMousePointer,
  Car,
  ScanFace,
  ListChecks,
  MessageSquareText,
  BrainCircuit,
  Siren,
  Bot,
  CheckCircle2,
  Clock,
  Lock,
  CircleDashed,
  type LucideIcon,
} from "lucide-react";
import { fetchModuleStatus } from "@/lib/cameraApi";
import type { ModuleStatus } from "@/types/camera";

/* ------------------------------------------------------------------ */
/*  Estados de un modelo                                               */
/* ------------------------------------------------------------------ */

type ModelState = "active" | "ready" | "available" | "phase2" | "legal";

const STATE_META: Record<
  ModelState,
  { label: string; badge: string; Icon: LucideIcon; iconCls: string }
> = {
  active: {
    label: "Activo",
    badge: "text-emerald-300 bg-emerald-500/10 border-emerald-500/25",
    Icon: CheckCircle2,
    iconCls: "text-emerald-400",
  },
  ready: {
    label: "Listo · pendiente GPU",
    badge: "text-amber-300 bg-amber-500/10 border-amber-500/25",
    Icon: Clock,
    iconCls: "text-amber-400",
  },
  available: {
    label: "Disponible",
    badge: "text-sky-300 bg-sky-500/10 border-sky-500/25",
    Icon: CheckCircle2,
    iconCls: "text-sky-400",
  },
  phase2: {
    label: "Fase 2",
    badge: "text-violet-300 bg-violet-500/10 border-violet-500/25",
    Icon: CircleDashed,
    iconCls: "text-violet-400",
  },
  legal: {
    label: "Requiere consentimiento",
    badge: "text-rose-300 bg-rose-500/10 border-rose-500/25",
    Icon: Lock,
    iconCls: "text-rose-400",
  },
};

interface ModelItem {
  id: string;
  icon: LucideIcon;
  title: string;
  description: string;
  engine?: string;
  /** Estado base; las de visión pueden "activarse" cuando hay GPU. */
  state: ModelState;
  /** Si true, pasa de "ready" → "active" cuando la GPU está conectada. */
  gpuActivates?: boolean;
}

/* ------------------------------------------------------------------ */
/*  Catálogo                                                           */
/* ------------------------------------------------------------------ */

const VISION_MODELS: ModelItem[] = [
  {
    id: "detection",
    icon: Eye,
    title: "Detección de objetos",
    description: "Personas y vehículos en tiempo real, con seguimiento de trayectorias.",
    engine: "YOLO + ByteTrack",
    state: "ready",
    gpuActivates: true,
  },
  {
    id: "rules",
    icon: SquareDashedMousePointer,
    title: "Motor de reglas por zonas",
    description: "Intrusión, cruce de línea, merodeo y conteo sobre zonas que tú defines.",
    engine: "Reglas",
    state: "ready",
    gpuActivates: true,
  },
  {
    id: "overlay",
    icon: ScanLine,
    title: "Anotaciones en vivo",
    description: "Cajas y etiquetas superpuestas sobre el video del Video Wall.",
    engine: "Overlay HLS",
    state: "ready",
    gpuActivates: true,
  },
  {
    id: "watchlist",
    icon: ListChecks,
    title: "Listas de interés (watchlist)",
    description: "Alerta cuando una detección coincide con una lista de seguimiento.",
    engine: "Matching",
    state: "ready",
    gpuActivates: true,
  },
  {
    id: "lpr",
    icon: Car,
    title: "Reconocimiento de placas (LPR)",
    description: "Lectura automática de matrículas vehiculares.",
    engine: "OCR LPR",
    state: "phase2",
  },
  {
    id: "face",
    icon: ScanFace,
    title: "Reconocimiento facial",
    description:
      "Identificación de rostros contra listas de interés. Tratamiento de datos sensibles (Ley 1581).",
    engine: "Embeddings",
    state: "legal",
  },
];

const SYSTEM_AIS: ModelItem[] = [
  {
    id: "chat",
    icon: MessageSquareText,
    title: "Análisis con IA",
    description: "Consulta y resume los eventos de las cámaras en lenguaje natural.",
    engine: "DeepSeek V4 Flash",
    state: "available",
  },
  {
    id: "deep",
    icon: BrainCircuit,
    title: "Razonamiento profundo",
    description: "Análisis crítico de incidentes con modo de pensamiento extendido.",
    engine: "DeepSeek V4 Pro · thinking",
    state: "available",
  },
  {
    id: "crisis",
    icon: Siren,
    title: "Predictor de crisis",
    description: "Correlaciona incidentes de seguridad con las señales del sistema.",
    engine: "Agente",
    state: "available",
  },
  {
    id: "alerts",
    icon: Bot,
    title: "Alertas y notificaciones",
    description: "Envía los eventos críticos por Telegram y WhatsApp (multi-cuenta).",
    engine: "Notificaciones",
    state: "available",
  },
];

/* ------------------------------------------------------------------ */
/*  UI                                                                 */
/* ------------------------------------------------------------------ */

function resolveState(item: ModelItem, gpu: boolean): ModelState {
  if (item.gpuActivates && gpu) return "active";
  return item.state;
}

function ModelRow({ item, gpu }: { item: ModelItem; gpu: boolean }) {
  const state = resolveState(item, gpu);
  const meta = STATE_META[state];
  const StateIcon = meta.Icon;
  const ItemIcon = item.icon;
  return (
    <div className="flex items-start gap-3 p-4">
      <StateIcon size={20} className={`mt-0.5 shrink-0 ${meta.iconCls}`} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <ItemIcon size={15} className="text-slate-400 shrink-0" />
          <p className="text-sm font-semibold text-slate-100 truncate">{item.title}</p>
        </div>
        <p className="text-xs text-slate-400 mt-1">{item.description}</p>
        {item.engine && (
          <span className="inline-block mt-2 text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-700/40 text-slate-300 border border-slate-700">
            {item.engine}
          </span>
        )}
      </div>
      <span className={`shrink-0 text-[10px] font-semibold px-2 py-1 rounded-full border ${meta.badge}`}>
        {meta.label}
      </span>
    </div>
  );
}

function Section({
  title,
  subtitle,
  items,
  gpu,
}: {
  title: string;
  subtitle: string;
  items: ModelItem[];
  gpu: boolean;
}) {
  return (
    <section>
      <div className="mb-2">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-300">{title}</h2>
        <p className="text-xs text-slate-500">{subtitle}</p>
      </div>
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 divide-y divide-slate-800 overflow-hidden">
        {items.map((it) => (
          <ModelRow key={it.id} item={it} gpu={gpu} />
        ))}
      </div>
    </section>
  );
}

export default function ModelosPage() {
  const [status, setStatus] = useState<ModuleStatus | null>(null);

  useEffect(() => {
    // Best-effort: si el backend va lento, simplemente asumimos GPU no conectada.
    fetchModuleStatus()
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  const gpu = !!status?.gpu_configured;

  const activeCount = useMemo(
    () =>
      [...VISION_MODELS, ...SYSTEM_AIS].filter((m) => {
        const s = resolveState(m, gpu);
        return s === "active" || s === "available";
      }).length,
    [gpu],
  );
  const total = VISION_MODELS.length + SYSTEM_AIS.length;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-campaign-primary dark:text-white flex items-center gap-2">
            <Cpu className="text-blue-500" /> Modelos de IA
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Capacidades de visión computacional y las IAs del sistema que se integran con las cámaras.
          </p>
        </div>
        <span className="inline-flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full border text-slate-300 border-slate-500/20 bg-slate-500/10">
          Disponibles ahora: <span className="font-black">{activeCount}</span> / {total}
        </span>
      </div>

      {/* Nota GPU */}
      <div
        className={`flex items-start gap-3 p-4 rounded-xl border text-sm ${
          gpu
            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
            : "border-amber-500/30 bg-amber-500/10 text-amber-200"
        }`}
      >
        <Cpu size={18} className="mt-0.5 shrink-0" />
        {gpu ? (
          <p>
            <span className="font-semibold">GPU de visión conectada.</span> Los modelos de visión
            marcados como activos ya están procesando las cámaras.
          </p>
        ) : (
          <p>
            <span className="font-semibold">GPU de visión aún no conectada.</span> Los modelos de
            visión están listos y se activarán automáticamente cuando la GPU esté disponible. Las
            IAs del sistema ya funcionan y podrán consumir los eventos de cámara.
          </p>
        )}
      </div>

      <Section
        title="Visión computacional"
        subtitle="Modelos que analizan el video de las cámaras."
        items={VISION_MODELS}
        gpu={gpu}
      />

      <Section
        title="Inteligencia del sistema"
        subtitle="IAs ya disponibles en PalomaOS que se conectan al módulo de cámaras."
        items={SYSTEM_AIS}
        gpu={gpu}
      />

      <p className="text-[11px] text-slate-500 leading-relaxed">
        LPR y reconocimiento facial son parte de la Fase 2. El reconocimiento facial implica
        tratamiento de datos personales sensibles y requiere base de legitimación y consentimiento
        conforme a la Ley 1581 de 2012 antes de habilitarse.
      </p>
    </div>
  );
}
