"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { PageTransition } from "@/components/motion/PageTransition";
import { AnimatedCard } from "@/components/motion/AnimatedCard";
import {
  Calendar, Clock, AlertTriangle, Radio, Shield,
  ChevronRight, Flag, Gavel, BarChart3, Volume2,
  VolumeX, Vote, FileText, Target, CheckCircle,
  Plus, X, Link2, Pencil, Trash2, ExternalLink,
  Video, ClipboardList, Users, Loader2, Share2, Copy,
  Sparkles, MapPin, Repeat, Bell, Download, LayoutGrid,
  List as ListIcon, Columns3, Brain, Wand2
} from "lucide-react";
import Link from "next/link";

// Vista calendario (Mes/Semana) — lazy para no inflar el bundle (VPS con poca RAM)
const CalendarGrid = dynamic(() => import("@/components/calendar/CalendarGrid"), {
  ssr: false,
  loading: () => (
    <div className="h-[480px] bg-gray-50 dark:bg-[#0f1729] rounded-2xl animate-pulse" />
  ),
});

// ─── Types ───
interface Milestone {
  name: string;
  date: string;
  days_remaining: number;
  severity: string;
  description: string;
}

interface Phase {
  name: string;
  until_days: number;
  monitor_weight_multiplier: number;
  alert_threshold: string;
}

interface CalendarInfo {
  election_date: string;
  days_to_election: number;
  current_phase: Phase | null;
  upcoming_milestones: Milestone[];
  all_milestones?: Milestone[];
  phases?: Phase[];
}

interface CalendarEvent {
  id: string;
  title: string;
  description: string;
  date: string;
  time: string;
  end_time?: string;
  link: string;
  location?: string;
  attendees?: string;
  category: string;
  priority?: string;
  status: string;
  reminders?: number[];
  recurrence?: string | null;
  recurrence_until?: string;
  brief?: string;
  created_at: string;
  updated_at: string;
}

const PRIORITY_OPTIONS = [
  { value: "normal", label: "Normal", color: "text-gray-500", dot: "bg-gray-400" },
  { value: "alta", label: "Alta", color: "text-orange-500", dot: "bg-orange-500" },
  { value: "critica", label: "Suma importancia", color: "text-red-500", dot: "bg-red-500" },
];

const REMINDER_PRESETS = [
  { min: 1440, label: "24h antes" },
  { min: 120, label: "2h antes" },
  { min: 30, label: "30min antes" },
  { min: 10, label: "10min antes" },
];

const BACKEND = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";
const ELECTION_DATE = new Date("2026-05-31");

// ─── Fallback data ───
const FALLBACK_MILESTONES: Milestone[] = [
  { name: "Inicio periodo de propaganda electoral", date: "2026-03-01", days_remaining: 0, severity: "warning", description: "Comienza el periodo legal de propaganda electoral segun Ley 996." },
  { name: "Fecha limite inscripcion de candidaturas", date: "2026-03-15", days_remaining: 0, severity: "critical", description: "Ultimo dia para inscribir candidaturas ante la Registraduria." },
  { name: "Cierre de reportes financieros", date: "2026-04-30", days_remaining: 0, severity: "warning", description: "Fecha limite para presentar primer reporte de ingresos y gastos de campana." },
  { name: "Debate presidencial obligatorio", date: "2026-05-15", days_remaining: 0, severity: "info", description: "Debate oficial organizado por la Registraduria Nacional." },
  { name: "Prohibicion publicacion de encuestas", date: "2026-05-24", days_remaining: 0, severity: "warning", description: "Desde esta fecha se prohibe publicar o difundir encuestas electorales." },
  { name: "Inicio silencio electoral", date: "2026-05-29", days_remaining: 0, severity: "critical", description: "Prohibida toda propaganda electoral 48h antes de elecciones." },
  { name: "Dia de elecciones", date: "2026-05-31", days_remaining: 0, severity: "critical", description: "Jornada electoral. Prohibido todo tipo de propaganda y proselitismo." },
].map(m => {
  const diff = new Date(m.date).getTime() - new Date().getTime();
  return { ...m, days_remaining: Math.ceil(diff / (1000 * 60 * 60 * 24)) };
});

const FALLBACK_PHASES: Phase[] = [
  { name: "Fase Temprana", until_days: 90, monitor_weight_multiplier: 1.0, alert_threshold: "normal" },
  { name: "Fase Intensiva", until_days: 45, monitor_weight_multiplier: 1.5, alert_threshold: "elevated" },
  { name: "Recta Final", until_days: 14, monitor_weight_multiplier: 2.0, alert_threshold: "maximum" },
  { name: "Ultima Semana", until_days: 7, monitor_weight_multiplier: 3.0, alert_threshold: "critical" },
];

function calcDaysToElection(): number {
  const diff = ELECTION_DATE.getTime() - new Date().getTime();
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
}

function getFallbackPhase(days: number): Phase {
  if (days <= 7) return FALLBACK_PHASES[3];
  if (days <= 14) return FALLBACK_PHASES[2];
  if (days <= 45) return FALLBACK_PHASES[1];
  return FALLBACK_PHASES[0];
}

// ─── Styling maps ───
const severityStyles: Record<string, { bg: string; border: string; text: string; dot: string; icon: typeof AlertTriangle }> = {
  critical: { bg: "bg-red-50 dark:bg-red-900/10", border: "border-red-200 dark:border-red-900/30", text: "text-red-600 dark:text-red-400", dot: "bg-red-500", icon: AlertTriangle },
  warning: { bg: "bg-amber-50 dark:bg-amber-900/10", border: "border-amber-200 dark:border-amber-900/30", text: "text-amber-600 dark:text-amber-400", dot: "bg-amber-500", icon: Shield },
  info: { bg: "bg-blue-50 dark:bg-blue-900/10", border: "border-blue-200 dark:border-blue-900/30", text: "text-blue-600 dark:text-blue-400", dot: "bg-blue-500", icon: Flag },
};

const phaseStyles: Record<string, { bg: string; text: string; border: string }> = {
  normal: { bg: "bg-emerald-500/10", text: "text-emerald-600 dark:text-emerald-400", border: "border-emerald-500/20" },
  elevated: { bg: "bg-amber-500/10", text: "text-amber-600 dark:text-amber-400", border: "border-amber-500/20" },
  maximum: { bg: "bg-orange-500/10", text: "text-orange-600 dark:text-orange-400", border: "border-orange-500/20" },
  critical: { bg: "bg-red-500/10", text: "text-red-600 dark:text-red-400", border: "border-red-500/20" },
};

const milestoneIcons: Record<string, typeof Calendar> = {
  "propaganda": Volume2,
  "inscripcion": FileText,
  "candidatura": FileText,
  "reporte": BarChart3,
  "financier": BarChart3,
  "debate": Gavel,
  "encuesta": VolumeX,
  "silencio": VolumeX,
  "eleccion": Vote,
};

function getIconForMilestone(name: string) {
  const lower = name.toLowerCase();
  for (const [key, icon] of Object.entries(milestoneIcons)) {
    if (lower.includes(key)) return icon;
  }
  return Target;
}

const categoryConfig: Record<string, { icon: typeof Calendar; color: string; label: string }> = {
  reunion: { icon: Video, color: "text-blue-500", label: "Reunion" },
  tarea: { icon: ClipboardList, color: "text-amber-500", label: "Tarea" },
  hito: { icon: Flag, color: "text-purple-500", label: "Hito" },
  otro: { icon: Users, color: "text-gray-500", label: "Otro" },
};

const statusConfig: Record<string, { label: string; bg: string; text: string }> = {
  pendiente: { label: "Pendiente", bg: "bg-gray-100 dark:bg-gray-800", text: "text-gray-600 dark:text-gray-400" },
  en_proceso: { label: "En Proceso", bg: "bg-blue-100 dark:bg-blue-900/30", text: "text-blue-600 dark:text-blue-400" },
  finalizado: { label: "Finalizado", bg: "bg-emerald-100 dark:bg-emerald-900/30", text: "text-emerald-600 dark:text-emerald-400" },
};

// ─── Component ───
export default function CalendarioPage() {
  const fallbackDays = calcDaysToElection();
  const fallbackPhase = getFallbackPhase(fallbackDays);

  const [daysToElection, setDaysToElection] = useState(fallbackDays);
  const [currentPhase, setCurrentPhase] = useState<Phase>(fallbackPhase);
  const [milestones, setMilestones] = useState<Milestone[]>(FALLBACK_MILESTONES);
  const [phases] = useState<Phase[]>(FALLBACK_PHASES);
  const [apiLoaded, setApiLoaded] = useState(false);
  const [selectedMilestone, setSelectedMilestone] = useState<Milestone | null>(null);

  // Events state
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    title: "", description: "", date: "", time: "", end_time: "", link: "",
    location: "", attendees: "", category: "reunion", priority: "normal",
    recurrence: "", recurrence_until: "",
    reminders: [1440, 120, 30] as number[],
  });
  const [conflictWarning, setConflictWarning] = useState<CalendarEvent[]>([]);

  // Quick-add (lenguaje natural)
  const [nlText, setNlText] = useState("");
  const [parsing, setParsing] = useState(false);

  // Briefing IA
  const [briefEvent, setBriefEvent] = useState<CalendarEvent | null>(null);
  const [briefText, setBriefText] = useState("");
  const [briefLoading, setBriefLoading] = useState(false);

  // Active tab for timeline
  const [activeTab, setActiveTab] = useState<"hitos" | "eventos" | "calendario">("hitos");
  const [calView, setCalView] = useState<"mes" | "semana">("mes");

  useEffect(() => {
    fetch(`${BACKEND}/api/calendar`)
      .then(r => r.ok ? r.json() : null)
      .then((d: CalendarInfo | null) => {
        if (d) {
          setDaysToElection(d.days_to_election);
          if (d.current_phase) setCurrentPhase(d.current_phase);
          if (d.all_milestones?.length) setMilestones(d.all_milestones);
          else if (d.upcoming_milestones?.length) setMilestones(d.upcoming_milestones);
          setApiLoaded(true);
        }
      })
      .catch(() => {});

    // Load custom events
    loadEvents();
  }, []);

  function loadEvents() {
    fetch(`${BACKEND}/api/calendar/events`)
      .then(r => r.ok ? r.json() : [])
      .then(setEvents)
      .catch(() => {});
  }

  function resetForm() {
    setFormData({
      title: "", description: "", date: "", time: "", end_time: "", link: "",
      location: "", attendees: "", category: "reunion", priority: "normal",
      recurrence: "", recurrence_until: "", reminders: [1440, 120, 30],
    });
    setShowCreateForm(false);
    setEditingEvent(null);
    setConflictWarning([]);
    setNlText("");
  }

  function toggleReminder(min: number) {
    setFormData(p => ({
      ...p,
      reminders: p.reminders.includes(min)
        ? p.reminders.filter(r => r !== min)
        : [...p.reminders, min].sort((a, b) => b - a),
    }));
  }

  async function handleSaveEvent() {
    if (!formData.title.trim() || !formData.date) return;
    setSaving(true);
    setConflictWarning([]);
    try {
      const payload = { ...formData, recurrence: formData.recurrence || null };
      const url = editingEvent
        ? `${BACKEND}/api/calendar/events/${editingEvent.id}`
        : `${BACKEND}/api/calendar/events`;
      const res = await fetch(url, {
        method: editingEvent ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const saved = await res.json();
        const { conflicts, ...event } = saved as CalendarEvent & { conflicts?: CalendarEvent[] };
        setEvents(prev => editingEvent
          ? prev.map(e => e.id === event.id ? event : e)
          : [...prev, event].sort((a, b) => a.date.localeCompare(b.date)));
        if (conflicts && conflicts.length > 0) {
          setConflictWarning(conflicts);
          // Mantener el form abierto para que el usuario vea el aviso de conflicto.
        } else {
          resetForm();
        }
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickAdd() {
    if (!nlText.trim()) return;
    setParsing(true);
    try {
      const res = await fetch(`${BACKEND}/api/calendar/parse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: nlText }),
      });
      if (res.ok) {
        const d = await res.json();
        setFormData(p => ({
          ...p,
          title: d.title || "",
          description: d.description || "",
          date: d.date || "",
          time: d.time || "",
          end_time: d.end_time || "",
          location: d.location || "",
          attendees: d.attendees || "",
          category: d.category || "reunion",
          priority: d.priority || "normal",
        }));
        setEditingEvent(null);
        setShowCreateForm(true);
        setNlText("");
      }
    } finally {
      setParsing(false);
    }
  }

  async function handleGenerateBrief(event: CalendarEvent, force = false) {
    setBriefEvent(event);
    setBriefLoading(true);
    setBriefText(event.brief && !force ? event.brief : "");
    try {
      const res = await fetch(`${BACKEND}/api/calendar/events/${event.id}/brief`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      if (res.ok) {
        const d = await res.json();
        setBriefText(d.brief || "");
        setEvents(prev => prev.map(e => e.id === event.id ? { ...e, brief: d.brief } : e));
      } else {
        setBriefText("No se pudo generar el brief. Intenta de nuevo.");
      }
    } catch {
      setBriefText("No se pudo generar el brief. Intenta de nuevo.");
    } finally {
      setBriefLoading(false);
    }
  }

  async function handleStatusChange(event: CalendarEvent, newStatus: string) {
    const res = await fetch(`${BACKEND}/api/calendar/events/${event.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus }),
    });
    if (res.ok) {
      const updated = await res.json();
      setEvents(prev => prev.map(e => e.id === updated.id ? updated : e));
    }
  }

  async function handleDeleteEvent(eventId: string) {
    const res = await fetch(`${BACKEND}/api/calendar/events/${eventId}`, { method: "DELETE" });
    if (res.ok) {
      setEvents(prev => prev.filter(e => e.id !== eventId));
    }
  }

  // Share state
  const [copiedId, setCopiedId] = useState<string | null>(null);

  function startEdit(event: CalendarEvent) {
    setFormData({
      title: event.title,
      description: event.description,
      date: event.date,
      time: event.time,
      end_time: event.end_time || "",
      link: event.link,
      location: event.location || "",
      attendees: event.attendees || "",
      category: event.category,
      priority: event.priority || "normal",
      recurrence: event.recurrence || "",
      recurrence_until: event.recurrence_until || "",
      reminders: event.reminders?.length ? event.reminders : [1440, 120, 30],
    });
    setEditingEvent(event);
    setShowCreateForm(true);
    setConflictWarning([]);
    setActiveTab("eventos");
  }

  function shareEvent(event: CalendarEvent) {
    const cat = categoryConfig[event.category] || categoryConfig.otro;
    const lines = [
      `${cat.label.toUpperCase()}: ${event.title}`,
      `Fecha: ${event.date}${event.time ? ` a las ${event.time}` : ""}`,
    ];
    if (event.description) lines.push(`Descripcion: ${event.description}`);
    if (event.link) lines.push(`Link: ${event.link}`);
    const stat = statusConfig[event.status] || statusConfig.pendiente;
    lines.push(`Estado: ${stat.label}`);
    lines.push("", "— Calendario Condor AI");

    const text = lines.join("\n");

    if (navigator.share) {
      navigator.share({ title: event.title, text }).catch(() => {
        fallbackCopy(text, event.id);
      });
    } else {
      fallbackCopy(text, event.id);
    }
  }

  function fallbackCopy(text: string, eventId: string) {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(eventId);
      setTimeout(() => setCopiedId(null), 2000);
    });
  }

  const daysColor =
    daysToElection <= 7 ? "text-red-500" :
    daysToElection <= 14 ? "text-orange-500" :
    daysToElection <= 30 ? "text-amber-500" :
    "text-campaign-primary dark:text-cyan-400";

  const progress = Math.max(0, Math.min(100, ((365 - daysToElection) / 365) * 100));
  const phaseStyle = phaseStyles[currentPhase.alert_threshold] || phaseStyles.normal;

  const pastMilestones = milestones.filter(m => m.days_remaining <= 0);
  const futureMilestones = milestones.filter(m => m.days_remaining > 0);

  // Split events
  const pendingEvents = events.filter(e => e.status !== "finalizado");
  const completedEvents = events.filter(e => e.status === "finalizado");

  // Eventos de "suma importancia" próximos (sección fijada)
  const todayISO = new Date().toISOString().slice(0, 10);
  const criticalEvents = events
    .filter(e => e.priority === "critica" && e.status !== "finalizado" && e.date >= todayISO)
    .sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")));

  function exportIcs() {
    window.open(`${BACKEND}/api/calendar/events.ics`, "_blank");
  }

  return (
    <PageTransition>
      <div className="space-y-6 pb-12 font-sans px-2">

        {/* ─── Hero Header ─── */}
        <div className="relative overflow-hidden bg-gradient-to-br from-campaign-primary to-campaign-dark dark:from-[#1F3F78] dark:to-[#0f1729] rounded-3xl p-8 shadow-xl shadow-campaign-primary/10">
          <div className="absolute -top-16 -right-16 w-48 h-48 bg-campaign-yellow/10 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -bottom-12 -left-12 w-40 h-40 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute top-4 right-6 opacity-5">
            <Calendar size={120} />
          </div>

          <div className="relative z-10 flex flex-col md:flex-row md:justify-between md:items-center gap-6">
            <div>
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 bg-white/10 backdrop-blur-sm rounded-xl flex items-center justify-center border border-white/10">
                  <Calendar size={20} className="text-campaign-yellow" />
                </div>
                <span className="text-[10px] font-black uppercase tracking-[0.3em] text-white/50">
                  Calendario Electoral
                </span>
                {!apiLoaded && (
                  <span className="text-[9px] font-bold text-amber-300/60 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20">
                    Datos locales
                  </span>
                )}
              </div>
              <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight flex items-center gap-4">
                <span className={`text-3xl sm:text-5xl font-black ${daysColor}`}>
                  {daysToElection}
                </span>
                <span className="text-white/60 text-lg font-bold">dias para la eleccion</span>
              </h1>
              <p className="text-sm text-white/40 mt-2 font-medium">
                31 de mayo de 2026 &middot; Ley 996 de Colombia
              </p>
            </div>

            <div className="flex items-center gap-4">
              <div className={`px-4 py-2.5 rounded-xl border text-xs font-black uppercase tracking-wider ${phaseStyle.bg} ${phaseStyle.text} ${phaseStyle.border}`}>
                <Radio size={10} className="inline mr-1.5 animate-pulse" />
                {currentPhase.name}
              </div>
              <div className="text-center">
                <div className="text-2xl font-black text-white">
                  {currentPhase.monitor_weight_multiplier}x
                </div>
                <div className="text-[9px] font-bold text-white/30 uppercase tracking-wider">Monitor</div>
              </div>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="mt-6 relative z-10">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[9px] font-black uppercase tracking-widest text-white/20">Progreso electoral</span>
              <span className="text-[10px] font-bold text-white/30">{Math.round(progress)}%</span>
            </div>
            <div className="h-3 bg-white/5 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-campaign-yellow to-amber-500 rounded-full transition-all duration-1000 ease-out shadow-lg shadow-campaign-yellow/20"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        </div>

        {/* ─── Phase Timeline ─── */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {phases.map((phase, i) => {
            const isActive = currentPhase.name === phase.name;
            const style = phaseStyles[phase.alert_threshold] || phaseStyles.normal;
            return (
              <AnimatedCard key={i} index={i}>
                <div className={`p-4 rounded-2xl border transition-all ${
                  isActive
                    ? `${style.bg} ${style.border} shadow-md`
                    : "bg-white dark:bg-[#162036] border-gray-100 dark:border-[#1e3054]"
                }`}>
                  <div className="flex items-center justify-between mb-2">
                    <span className={`text-[10px] font-black uppercase tracking-wider ${isActive ? style.text : "text-campaign-text-sec/40"}`}>
                      {phase.name}
                    </span>
                    {isActive && (
                      <span className="text-[9px] font-black bg-white/80 dark:bg-[#0f1729] text-campaign-primary dark:text-cyan-400 px-2 py-0.5 rounded-full">
                        Actual
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className={`text-xl font-black ${isActive ? style.text : "text-campaign-text-sec/30"}`}>
                      &le;{phase.until_days}d
                    </span>
                    <span className={`text-[10px] font-bold ${isActive ? style.text : "text-campaign-text-sec/20"}`}>
                      {phase.monitor_weight_multiplier}x
                    </span>
                  </div>
                </div>
              </AnimatedCard>
            );
          })}
        </div>

        {/* ─── Main Content ─── */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">

          {/* ─── Timeline (left) ─── */}
          <div className="lg:col-span-3 bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] overflow-hidden shadow-sm">
            {/* Tab header */}
            <div className="p-5 border-b border-gray-100 dark:border-[#1e3054] flex items-center justify-between">
              <div className="flex items-center gap-1 bg-gray-100 dark:bg-[#0f1729] rounded-xl p-1">
                <button
                  onClick={() => setActiveTab("hitos")}
                  className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all ${
                    activeTab === "hitos"
                      ? "bg-white dark:bg-[#162036] text-campaign-text dark:text-foreground shadow-sm"
                      : "text-campaign-text-sec/40 hover:text-campaign-text-sec/60"
                  }`}
                >
                  <Clock size={12} className="inline mr-1.5" />
                  Hitos Legales ({milestones.length})
                </button>
                <button
                  onClick={() => setActiveTab("eventos")}
                  className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all ${
                    activeTab === "eventos"
                      ? "bg-white dark:bg-[#162036] text-campaign-text dark:text-foreground shadow-sm"
                      : "text-campaign-text-sec/40 hover:text-campaign-text-sec/60"
                  }`}
                >
                  <ListIcon size={12} className="inline mr-1.5" />
                  Eventos ({events.length})
                </button>
                <button
                  onClick={() => setActiveTab("calendario")}
                  className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all ${
                    activeTab === "calendario"
                      ? "bg-white dark:bg-[#162036] text-campaign-text dark:text-foreground shadow-sm"
                      : "text-campaign-text-sec/40 hover:text-campaign-text-sec/60"
                  }`}
                >
                  <LayoutGrid size={12} className="inline mr-1.5" />
                  Calendario
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={exportIcs}
                  title="Exportar / suscribir (.ics) para Google Calendar"
                  className="flex items-center gap-1.5 px-3 py-2 border border-gray-200 dark:border-[#1e3054] text-campaign-text-sec text-[10px] font-black uppercase tracking-wider rounded-xl hover:bg-gray-50 dark:hover:bg-[#0f1729] transition-colors"
                >
                  <Download size={13} />
                  .ics
                </button>
                {(activeTab === "eventos" || activeTab === "calendario") && (
                  <button
                    onClick={() => { resetForm(); setShowCreateForm(true); setActiveTab("eventos"); }}
                    className="flex items-center gap-1.5 px-3 py-2 bg-campaign-primary dark:bg-cyan-600 text-white text-[10px] font-black uppercase tracking-wider rounded-xl hover:opacity-90 transition-opacity shadow-md"
                  >
                    <Plus size={14} />
                    Nuevo Evento
                  </button>
                )}
                {activeTab === "hitos" && (
                  <Link href="/briefs" className="text-[10px] font-bold text-campaign-primary dark:text-cyan-400 hover:underline flex items-center gap-1">
                    Ver Briefings <ChevronRight size={12} />
                  </Link>
                )}
              </div>
            </div>

            <div className="p-5 max-h-[700px] overflow-y-auto">
              {/* ─── HITOS TAB ─── */}
              {activeTab === "hitos" && (
                <div className="relative">
                  <div className="absolute left-[19px] top-0 bottom-0 w-px bg-gradient-to-b from-emerald-300 via-amber-300 to-red-400 dark:from-emerald-700 dark:via-amber-700 dark:to-red-700 opacity-30" />

                  {futureMilestones.map((m, i) => {
                    const style = severityStyles[m.severity] || severityStyles.info;
                    const MIcon = getIconForMilestone(m.name);
                    const isSelected = selectedMilestone === m;

                    return (
                      <AnimatedCard key={`f-${i}`} index={i}>
                        <button
                          onClick={() => setSelectedMilestone(isSelected ? null : m)}
                          className="w-full text-left flex gap-4 mb-4 group"
                        >
                          <div className="relative flex-shrink-0 mt-1">
                            <div className={`w-[10px] h-[10px] rounded-full ${style.dot} border-2 border-white dark:border-[#162036] shadow-md ${
                              m.days_remaining <= 7 ? "animate-pulse" : ""
                            }`} />
                          </div>
                          <div className={`flex-1 p-4 rounded-2xl border transition-all duration-200 ${
                            isSelected
                              ? `${style.bg} ${style.border} shadow-md`
                              : "bg-white dark:bg-[#162036] border-gray-100 dark:border-[#1e3054] hover:border-gray-200 dark:hover:border-[#2a3f6a] hover:shadow-sm"
                          }`}>
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2">
                                <MIcon size={14} className={style.text} />
                                <span className={`text-[10px] font-black uppercase tracking-wider ${style.text}`}>
                                  {m.severity}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] text-campaign-text-sec/40 font-mono">{m.date}</span>
                                <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                                  m.days_remaining <= 7
                                    ? "bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400"
                                    : m.days_remaining <= 14
                                      ? "bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400"
                                      : m.days_remaining <= 30
                                        ? "bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400"
                                        : "bg-gray-100 dark:bg-gray-800 text-campaign-text-sec/50"
                                }`}>
                                  {m.days_remaining}d
                                </span>
                              </div>
                            </div>
                            <h3 className="text-sm font-bold text-campaign-text dark:text-foreground mb-1">{m.name}</h3>
                            {isSelected && m.description && (
                              <div className="mt-2 pt-2 border-t border-gray-100 dark:border-[#0f1729]">
                                <p className="text-xs text-campaign-text-sec dark:text-slate-400 leading-relaxed">{m.description}</p>
                              </div>
                            )}
                          </div>
                        </button>
                      </AnimatedCard>
                    );
                  })}

                  {pastMilestones.length > 0 && (
                    <>
                      <div className="flex items-center gap-3 my-4 ml-[10px]">
                        <div className="h-px flex-1 bg-gray-200 dark:bg-[#1e3054]" />
                        <span className="text-[9px] font-black uppercase tracking-widest text-campaign-text-sec/20 px-2">Pasados</span>
                        <div className="h-px flex-1 bg-gray-200 dark:bg-[#1e3054]" />
                      </div>
                      {pastMilestones.map((m, i) => {
                        const MIcon = getIconForMilestone(m.name);
                        return (
                          <div key={`p-${i}`} className="flex gap-4 mb-3 opacity-40">
                            <div className="relative flex-shrink-0 mt-1">
                              <div className="w-[10px] h-[10px] rounded-full bg-gray-300 dark:bg-gray-700 border-2 border-white dark:border-[#162036]" />
                            </div>
                            <div className="flex-1 p-3 rounded-xl border border-gray-100 dark:border-[#1e3054]">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <MIcon size={12} className="text-campaign-text-sec/30" />
                                  <span className="text-xs font-semibold text-campaign-text-sec/50 line-through">{m.name}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] text-campaign-text-sec/30 font-mono">{m.date}</span>
                                  <CheckCircle size={12} className="text-emerald-400" />
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>
              )}

              {/* ─── EVENTOS TAB ─── */}
              {activeTab === "eventos" && (
                <div className="space-y-3">
                  {/* Quick-add en lenguaje natural */}
                  {!showCreateForm && (
                    <div className="flex items-center gap-2 p-2 rounded-2xl border border-campaign-primary/20 dark:border-cyan-500/20 bg-gradient-to-r from-campaign-primary/5 to-transparent dark:from-cyan-500/5">
                      <Sparkles size={16} className="text-campaign-primary dark:text-cyan-400 flex-shrink-0 ml-2" />
                      <input
                        type="text"
                        value={nlText}
                        onChange={e => setNlText(e.target.value)}
                        onKeyDown={e => { if (e.key === "Enter") handleQuickAdd(); }}
                        placeholder="Escribe tu evento: 'reunión con donantes el martes 3pm en la sede, importante'"
                        className="flex-1 bg-transparent text-sm text-campaign-text dark:text-foreground placeholder:text-campaign-text-sec/40 focus:outline-none py-2"
                      />
                      <button
                        onClick={handleQuickAdd}
                        disabled={parsing || !nlText.trim()}
                        className="flex items-center gap-1.5 px-4 py-2 bg-campaign-primary dark:bg-cyan-600 text-white text-[10px] font-black uppercase tracking-wider rounded-xl hover:opacity-90 transition-opacity disabled:opacity-40 shadow-sm flex-shrink-0"
                      >
                        {parsing ? <Loader2 size={13} className="animate-spin" /> : <Wand2 size={13} />}
                        {parsing ? "Leyendo…" : "Crear con IA"}
                      </button>
                    </div>
                  )}

                  {/* Suma importancia (fijado) */}
                  {!showCreateForm && criticalEvents.length > 0 && (
                    <div className="p-3 rounded-2xl border border-red-200 dark:border-red-900/30 bg-red-50/50 dark:bg-red-900/10">
                      <div className="flex items-center gap-1.5 mb-2">
                        <AlertTriangle size={13} className="text-red-500" />
                        <span className="text-[10px] font-black uppercase tracking-widest text-red-500">Suma importancia</span>
                      </div>
                      <div className="space-y-1.5">
                        {criticalEvents.map(e => {
                          const eventDate = new Date(e.date + "T00:00:00");
                          const daysUntil = Math.ceil((eventDate.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
                          return (
                            <button
                              key={e.id}
                              onClick={() => startEdit(e)}
                              className="w-full flex items-center gap-2 text-left px-2 py-1.5 rounded-lg hover:bg-white/60 dark:hover:bg-[#162036]/60 transition-colors"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-red-500 flex-shrink-0 animate-pulse" />
                              <span className="text-xs font-bold text-campaign-text dark:text-foreground truncate flex-1">{e.title}</span>
                              <span className="text-[10px] font-mono text-campaign-text-sec/50">{e.date}{e.time ? ` ${e.time}` : ""}</span>
                              <span className="text-[10px] font-black text-red-500">{daysUntil <= 0 ? "hoy" : `${daysUntil}d`}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Create/Edit Form */}
                  {showCreateForm && (
                    <div className="p-5 rounded-2xl border-2 border-dashed border-campaign-primary/30 dark:border-cyan-500/30 bg-campaign-primary/5 dark:bg-cyan-500/5 mb-4">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="text-sm font-black text-campaign-text dark:text-foreground">
                          {editingEvent ? "Editar Evento" : "Nuevo Evento"}
                        </h3>
                        <button onClick={resetForm} className="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors">
                          <X size={16} className="text-campaign-text-sec" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
                        <input
                          type="text"
                          placeholder="Titulo del evento *"
                          value={formData.title}
                          onChange={e => setFormData(p => ({ ...p, title: e.target.value }))}
                          className="px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground placeholder:text-campaign-text-sec/30 focus:outline-none focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-cyan-500/30"
                        />
                        <div className="flex gap-2">
                          <input
                            type="date"
                            value={formData.date}
                            onChange={e => setFormData(p => ({ ...p, date: e.target.value }))}
                            className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground focus:outline-none focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-cyan-500/30"
                          />
                          <input
                            type="time"
                            value={formData.time}
                            onChange={e => setFormData(p => ({ ...p, time: e.target.value }))}
                            className="w-32 px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground focus:outline-none focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-cyan-500/30"
                          />
                        </div>
                      </div>

                      <textarea
                        placeholder="Descripcion (opcional)"
                        value={formData.description}
                        onChange={e => setFormData(p => ({ ...p, description: e.target.value }))}
                        rows={2}
                        className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground placeholder:text-campaign-text-sec/30 focus:outline-none focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-cyan-500/30 mb-3 resize-none"
                      />

                      {/* Lugar + Asistentes */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
                        <div className="flex items-center gap-2">
                          <MapPin size={14} className="text-campaign-text-sec/40 flex-shrink-0" />
                          <input
                            type="text"
                            placeholder="Lugar (sede, ciudad)"
                            value={formData.location}
                            onChange={e => setFormData(p => ({ ...p, location: e.target.value }))}
                            className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground placeholder:text-campaign-text-sec/30 focus:outline-none focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-cyan-500/30"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <Users size={14} className="text-campaign-text-sec/40 flex-shrink-0" />
                          <input
                            type="text"
                            placeholder="Asistentes (separados por coma)"
                            value={formData.attendees}
                            onChange={e => setFormData(p => ({ ...p, attendees: e.target.value }))}
                            className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground placeholder:text-campaign-text-sec/30 focus:outline-none focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-cyan-500/30"
                          />
                        </div>
                      </div>

                      {/* Link + Categoría + Prioridad */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
                        <div className="flex items-center gap-2">
                          <Link2 size={14} className="text-campaign-text-sec/40 flex-shrink-0" />
                          <input
                            type="url"
                            placeholder="Link (Zoom, Meet)"
                            value={formData.link}
                            onChange={e => setFormData(p => ({ ...p, link: e.target.value }))}
                            className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground placeholder:text-campaign-text-sec/30 focus:outline-none focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-cyan-500/30"
                          />
                        </div>
                        <select
                          value={formData.category}
                          onChange={e => setFormData(p => ({ ...p, category: e.target.value }))}
                          className="px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground focus:outline-none focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-cyan-500/30"
                        >
                          <option value="reunion">Reunion</option>
                          <option value="tarea">Tarea</option>
                          <option value="hito">Hito</option>
                          <option value="otro">Otro</option>
                        </select>
                        <select
                          value={formData.priority}
                          onChange={e => setFormData(p => ({ ...p, priority: e.target.value }))}
                          className="px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground focus:outline-none focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-cyan-500/30"
                        >
                          {PRIORITY_OPTIONS.map(p => (
                            <option key={p.value} value={p.value}>{p.label}</option>
                          ))}
                        </select>
                      </div>

                      {/* Hora fin + Recurrencia */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
                        <div className="flex items-center gap-2">
                          <Clock size={14} className="text-campaign-text-sec/40 flex-shrink-0" />
                          <input
                            type="time"
                            title="Hora de fin (opcional)"
                            value={formData.end_time}
                            onChange={e => setFormData(p => ({ ...p, end_time: e.target.value }))}
                            className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground focus:outline-none focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-cyan-500/30"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <Repeat size={14} className="text-campaign-text-sec/40 flex-shrink-0" />
                          <select
                            value={formData.recurrence}
                            onChange={e => setFormData(p => ({ ...p, recurrence: e.target.value }))}
                            className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground focus:outline-none focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-cyan-500/30"
                          >
                            <option value="">No se repite</option>
                            <option value="diaria">Diaria</option>
                            <option value="semanal">Semanal</option>
                            <option value="mensual">Mensual</option>
                          </select>
                        </div>
                        {formData.recurrence && (
                          <input
                            type="date"
                            title="Repetir hasta"
                            value={formData.recurrence_until}
                            onChange={e => setFormData(p => ({ ...p, recurrence_until: e.target.value }))}
                            className="px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground focus:outline-none focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-cyan-500/30"
                          />
                        )}
                      </div>

                      {/* Recordatorios */}
                      <div className="mb-4">
                        <div className="flex items-center gap-1.5 mb-2">
                          <Bell size={13} className="text-campaign-text-sec/40" />
                          <span className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec/50">Recordatorios (Telegram)</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {REMINDER_PRESETS.map(r => {
                            const active = formData.reminders.includes(r.min);
                            return (
                              <button
                                key={r.min}
                                type="button"
                                onClick={() => toggleReminder(r.min)}
                                className={`px-3 py-1.5 rounded-lg text-[10px] font-bold border transition-all ${
                                  active
                                    ? "bg-campaign-primary/10 dark:bg-cyan-500/10 border-campaign-primary/40 dark:border-cyan-500/40 text-campaign-primary dark:text-cyan-400"
                                    : "border-gray-200 dark:border-[#1e3054] text-campaign-text-sec/50 hover:border-gray-300"
                                }`}
                              >
                                {active ? "✓ " : ""}{r.label}
                              </button>
                            );
                          })}
                        </div>
                        {!formData.time && (
                          <p className="text-[10px] text-amber-500 mt-1.5">Agrega una hora de inicio para activar los recordatorios.</p>
                        )}
                      </div>

                      {/* Aviso de conflicto */}
                      {conflictWarning.length > 0 && (
                        <div className="mb-4 p-3 rounded-xl border border-amber-300 dark:border-amber-700/40 bg-amber-50 dark:bg-amber-900/10">
                          <div className="flex items-center gap-1.5 mb-1">
                            <AlertTriangle size={13} className="text-amber-500" />
                            <span className="text-[10px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
                              Conflicto de horario
                            </span>
                          </div>
                          <p className="text-xs text-campaign-text-sec mb-1">El evento se guardó, pero solapa con:</p>
                          <ul className="text-xs text-amber-600 dark:text-amber-400 font-semibold list-disc list-inside">
                            {conflictWarning.map(c => (
                              <li key={c.id}>{c.title} ({c.time}{c.end_time ? `–${c.end_time}` : ""})</li>
                            ))}
                          </ul>
                          <button onClick={resetForm} className="mt-2 text-[10px] font-bold text-campaign-primary dark:text-cyan-400 hover:underline">
                            Entendido, cerrar
                          </button>
                        </div>
                      )}

                      <div className="flex justify-end gap-2">
                        <button
                          onClick={resetForm}
                          className="px-4 py-2 text-xs font-bold text-campaign-text-sec hover:text-campaign-text rounded-xl transition-colors"
                        >
                          Cancelar
                        </button>
                        <button
                          onClick={handleSaveEvent}
                          disabled={saving || !formData.title.trim() || !formData.date}
                          className="flex items-center gap-1.5 px-5 py-2.5 bg-campaign-primary dark:bg-cyan-600 text-white text-xs font-black rounded-xl hover:opacity-90 transition-opacity disabled:opacity-40 shadow-md"
                        >
                          {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />}
                          {editingEvent ? "Guardar Cambios" : "Crear Evento"}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Event list */}
                  {events.length === 0 && !showCreateForm && (
                    <div className="text-center py-16">
                      <Calendar size={40} className="mx-auto text-campaign-text-sec/20 mb-3" />
                      <p className="text-sm font-bold text-campaign-text-sec/40 mb-1">No hay eventos</p>
                      <p className="text-xs text-campaign-text-sec/30 mb-4">Crea tu primer evento para organizar la campana</p>
                      <button
                        onClick={() => setShowCreateForm(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-campaign-primary dark:bg-cyan-600 text-white text-xs font-black rounded-xl hover:opacity-90 transition-opacity"
                      >
                        <Plus size={14} />
                        Crear Evento
                      </button>
                    </div>
                  )}

                  {/* Pending events */}
                  {pendingEvents.length > 0 && (
                    <div className="space-y-2">
                      {pendingEvents.map(event => {
                        const cat = categoryConfig[event.category] || categoryConfig.otro;
                        const CatIcon = cat.icon;
                        const stat = statusConfig[event.status] || statusConfig.pendiente;
                        const eventDate = new Date(event.date + "T00:00:00");
                        const daysUntil = Math.ceil((eventDate.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
                        const isPast = daysUntil < 0;

                        return (
                          <div
                            key={event.id}
                            className={`p-4 rounded-2xl border transition-all hover:shadow-sm ${
                              isPast
                                ? "bg-red-50/50 dark:bg-red-900/5 border-red-200/50 dark:border-red-900/20"
                                : "bg-white dark:bg-[#162036] border-gray-100 dark:border-[#1e3054]"
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                                event.status === "en_proceso"
                                  ? "bg-blue-100 dark:bg-blue-900/30"
                                  : "bg-gray-100 dark:bg-[#0f1729]"
                              }`}>
                                <CatIcon size={16} className={cat.color} />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 mb-1">
                                  {event.priority && event.priority !== "normal" && (
                                    <span className={`w-2 h-2 rounded-full flex-shrink-0 ${event.priority === "critica" ? "bg-red-500 animate-pulse" : "bg-orange-500"}`} title={event.priority === "critica" ? "Suma importancia" : "Prioridad alta"} />
                                  )}
                                  <h4 className="text-sm font-bold text-campaign-text dark:text-foreground truncate">{event.title}</h4>
                                  <span className={`text-[9px] font-black px-2 py-0.5 rounded-full uppercase ${stat.bg} ${stat.text}`}>
                                    {stat.label}
                                  </span>
                                </div>
                                {event.description && (
                                  <p className="text-xs text-campaign-text-sec dark:text-slate-400 mb-2 line-clamp-2">{event.description}</p>
                                )}
                                <div className="flex items-center flex-wrap gap-3">
                                  <span className="text-[10px] text-campaign-text-sec/50 font-mono flex items-center gap-1">
                                    <Calendar size={10} />
                                    {event.date}
                                    {event.time && ` ${event.time}`}
                                  </span>
                                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                                    isPast
                                      ? "bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400"
                                      : daysUntil <= 3
                                        ? "bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400"
                                        : "bg-gray-100 dark:bg-gray-800 text-campaign-text-sec/50"
                                  }`}>
                                    {isPast ? `Hace ${Math.abs(daysUntil)}d` : `${daysUntil}d`}
                                  </span>
                                  <span className={`text-[10px] font-bold ${cat.color}`}>{cat.label}</span>
                                  {event.location && (
                                    <span className="text-[10px] text-campaign-text-sec/50 flex items-center gap-1">
                                      <MapPin size={10} />{event.location}
                                    </span>
                                  )}
                                  {event.recurrence && (
                                    <span className="text-[10px] text-campaign-text-sec/50 flex items-center gap-1">
                                      <Repeat size={10} />{event.recurrence}
                                    </span>
                                  )}
                                  {event.time && event.reminders && event.reminders.length > 0 && (
                                    <span className="text-[10px] text-campaign-text-sec/50 flex items-center gap-1" title={`${event.reminders.length} recordatorio(s)`}>
                                      <Bell size={10} />{event.reminders.length}
                                    </span>
                                  )}
                                  {event.link && (
                                    <a
                                      href={event.link}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[10px] font-bold text-campaign-primary dark:text-cyan-400 hover:underline"
                                    >
                                      <ExternalLink size={10} />
                                      Abrir link
                                    </a>
                                  )}
                                </div>
                              </div>

                              {/* Actions */}
                              <div className="flex items-center gap-1 flex-shrink-0">
                                <button
                                  onClick={() => handleGenerateBrief(event)}
                                  className="p-1.5 hover:bg-purple-50 dark:hover:bg-purple-900/10 rounded-lg transition-colors"
                                  title="Brief de preparación con IA"
                                >
                                  <Brain size={12} className={event.brief ? "text-purple-500" : "text-campaign-text-sec/40"} />
                                </button>
                                {/* Status dropdown */}
                                <select
                                  value={event.status}
                                  onChange={e => handleStatusChange(event, e.target.value)}
                                  className="text-[10px] font-bold px-2 py-1.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] text-campaign-text dark:text-foreground focus:outline-none cursor-pointer"
                                >
                                  <option value="pendiente">Pendiente</option>
                                  <option value="en_proceso">En Proceso</option>
                                  <option value="finalizado">Finalizado</option>
                                </select>
                                <button
                                  onClick={() => shareEvent(event)}
                                  className="p-1.5 hover:bg-blue-50 dark:hover:bg-blue-900/10 rounded-lg transition-colors"
                                  title="Compartir"
                                >
                                  {copiedId === event.id
                                    ? <Copy size={12} className="text-emerald-500" />
                                    : <Share2 size={12} className="text-campaign-text-sec/40" />}
                                </button>
                                <button
                                  onClick={() => startEdit(event)}
                                  className="p-1.5 hover:bg-gray-100 dark:hover:bg-[#0f1729] rounded-lg transition-colors"
                                  title="Editar"
                                >
                                  <Pencil size={12} className="text-campaign-text-sec/40" />
                                </button>
                                <button
                                  onClick={() => handleDeleteEvent(event.id)}
                                  className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/10 rounded-lg transition-colors"
                                  title="Eliminar"
                                >
                                  <Trash2 size={12} className="text-red-400/60" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Completed events */}
                  {completedEvents.length > 0 && (
                    <>
                      <div className="flex items-center gap-3 my-4">
                        <div className="h-px flex-1 bg-gray-200 dark:bg-[#1e3054]" />
                        <span className="text-[9px] font-black uppercase tracking-widest text-campaign-text-sec/20 px-2 flex items-center gap-1">
                          <CheckCircle size={10} className="text-emerald-400" />
                          Finalizados ({completedEvents.length})
                        </span>
                        <div className="h-px flex-1 bg-gray-200 dark:bg-[#1e3054]" />
                      </div>
                      <div className="space-y-2">
                        {completedEvents.map(event => {
                          const cat = categoryConfig[event.category] || categoryConfig.otro;
                          const CatIcon = cat.icon;
                          return (
                            <div key={event.id} className="p-3 rounded-xl border border-gray-100 dark:border-[#1e3054] opacity-50 hover:opacity-70 transition-opacity">
                              <div className="flex items-center gap-3">
                                <div className="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-900/20 flex items-center justify-center flex-shrink-0">
                                  <CheckCircle size={14} className="text-emerald-500" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <span className="text-xs font-semibold text-campaign-text-sec line-through truncate block">{event.title}</span>
                                  <span className="text-[10px] text-campaign-text-sec/40 font-mono">{event.date}</span>
                                </div>
                                <div className="flex items-center gap-1 flex-shrink-0">
                                  <select
                                    value={event.status}
                                    onChange={e => handleStatusChange(event, e.target.value)}
                                    className="text-[10px] font-bold px-2 py-1 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] text-campaign-text dark:text-foreground focus:outline-none cursor-pointer"
                                  >
                                    <option value="pendiente">Pendiente</option>
                                    <option value="en_proceso">En Proceso</option>
                                    <option value="finalizado">Finalizado</option>
                                  </select>
                                  <button
                                    onClick={() => shareEvent(event)}
                                    className="p-1.5 hover:bg-blue-50 dark:hover:bg-blue-900/10 rounded-lg transition-colors"
                                    title="Compartir"
                                  >
                                    {copiedId === event.id
                                      ? <Copy size={12} className="text-emerald-500" />
                                      : <Share2 size={12} className="text-campaign-text-sec/40" />}
                                  </button>
                                  <button
                                    onClick={() => handleDeleteEvent(event.id)}
                                    className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/10 rounded-lg transition-colors"
                                  >
                                    <Trash2 size={12} className="text-red-400/60" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* ─── CALENDARIO TAB (Mes / Semana) ─── */}
              {activeTab === "calendario" && (
                <div>
                  <div className="flex items-center justify-end mb-3">
                    <div className="flex items-center gap-1 bg-gray-100 dark:bg-[#0f1729] rounded-lg p-0.5">
                      <button
                        onClick={() => setCalView("mes")}
                        className={`px-3 py-1.5 rounded-md text-[10px] font-black uppercase tracking-wider transition-all flex items-center gap-1 ${
                          calView === "mes"
                            ? "bg-white dark:bg-[#162036] text-campaign-text dark:text-foreground shadow-sm"
                            : "text-campaign-text-sec/40"
                        }`}
                      >
                        <LayoutGrid size={11} /> Mes
                      </button>
                      <button
                        onClick={() => setCalView("semana")}
                        className={`px-3 py-1.5 rounded-md text-[10px] font-black uppercase tracking-wider transition-all flex items-center gap-1 ${
                          calView === "semana"
                            ? "bg-white dark:bg-[#162036] text-campaign-text dark:text-foreground shadow-sm"
                            : "text-campaign-text-sec/40"
                        }`}
                      >
                        <Columns3 size={11} /> Semana
                      </button>
                    </div>
                  </div>
                  <CalendarGrid
                    events={events}
                    milestones={milestones}
                    view={calView}
                    onSelectEvent={(e) => startEdit(e as CalendarEvent)}
                    onSelectDate={(ds) => {
                      resetForm();
                      setFormData(p => ({ ...p, date: ds }));
                      setShowCreateForm(true);
                      setActiveTab("eventos");
                    }}
                  />
                </div>
              )}
            </div>
          </div>

          {/* ─── Info Panel (right) ─── */}
          <div className="lg:col-span-2 space-y-6">

            {/* Election Day Card */}
            <AnimatedCard index={0}>
              <div className="bg-gradient-to-br from-red-500 to-orange-600 dark:from-red-700 dark:to-orange-800 rounded-3xl p-6 shadow-lg shadow-red-500/10 text-white relative overflow-hidden">
                <div className="absolute -top-8 -right-8 w-24 h-24 bg-white/5 rounded-full blur-2xl pointer-events-none" />
                <div className="relative z-10">
                  <div className="flex items-center gap-2 mb-3">
                    <Vote size={18} />
                    <span className="text-[10px] font-black uppercase tracking-[0.3em] text-white/60">Dia D</span>
                  </div>
                  <div className="text-3xl sm:text-5xl font-black tracking-tighter mb-1">{daysToElection}</div>
                  <div className="text-sm font-bold text-white/70">dias restantes</div>
                  <div className="mt-3 pt-3 border-t border-white/10 text-xs text-white/50 font-medium">
                    Domingo 31 de mayo de 2026
                  </div>
                </div>
              </div>
            </AnimatedCard>

            {/* Upcoming Next Milestone */}
            {futureMilestones.length > 0 && (
              <AnimatedCard index={1}>
                <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6 shadow-sm">
                  <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 mb-4 flex items-center gap-2">
                    <AlertTriangle size={14} />
                    Proximo Hito
                  </h3>
                  {(() => {
                    const next = futureMilestones[0];
                    const style = severityStyles[next.severity] || severityStyles.info;
                    const NIcon = getIconForMilestone(next.name);
                    return (
                      <div className={`p-4 rounded-2xl border ${style.bg} ${style.border}`}>
                        <div className="flex items-center gap-2 mb-2">
                          <NIcon size={16} className={style.text} />
                          <span className={`text-xs font-black uppercase ${style.text}`}>{next.severity}</span>
                          <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ml-auto ${
                            next.days_remaining <= 7
                              ? "bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 animate-pulse"
                              : "bg-gray-100 dark:bg-gray-800 text-campaign-text-sec/50"
                          }`}>
                            {next.days_remaining} dias
                          </span>
                        </div>
                        <h4 className="text-sm font-bold text-campaign-text dark:text-foreground mb-1">{next.name}</h4>
                        <p className="text-xs text-campaign-text-sec dark:text-slate-400 leading-relaxed">{next.description}</p>
                        <div className="mt-2 text-[10px] text-campaign-text-sec/40 font-mono">{next.date}</div>
                      </div>
                    );
                  })()}
                </div>
              </AnimatedCard>
            )}

            {/* Phase Explanation */}
            <AnimatedCard index={2}>
              <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6 shadow-sm">
                <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 mb-4 flex items-center gap-2">
                  <Radio size={14} />
                  Fase Actual
                </h3>
                <div className={`p-4 rounded-2xl border ${phaseStyle.bg} ${phaseStyle.border} mb-4`}>
                  <div className={`text-lg font-black ${phaseStyle.text}`}>{currentPhase.name}</div>
                  <div className="mt-2 flex items-center gap-4">
                    <div>
                      <div className="text-[9px] font-black uppercase tracking-widest text-campaign-text-sec/30">Multiplicador</div>
                      <div className={`text-2xl font-black ${phaseStyle.text}`}>{currentPhase.monitor_weight_multiplier}x</div>
                    </div>
                    <div>
                      <div className="text-[9px] font-black uppercase tracking-widest text-campaign-text-sec/30">Umbral</div>
                      <div className={`text-sm font-black uppercase ${phaseStyle.text}`}>{currentPhase.alert_threshold}</div>
                    </div>
                  </div>
                </div>
                <p className="text-xs text-campaign-text-sec dark:text-slate-400 leading-relaxed">
                  El multiplicador del monitor se ajusta automaticamente segun la fase. En fases mas cercanas a la eleccion, las alertas son mas sensibles y los pesos de monitoreo aumentan.
                </p>
              </div>
            </AnimatedCard>

            {/* Quick Stats */}
            <AnimatedCard index={3}>
              <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6 shadow-sm">
                <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 mb-4">
                  Resumen
                </h3>
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-campaign-text-sec">Hitos completados</span>
                    <span className="text-xs font-black text-emerald-500">{pastMilestones.length} / {milestones.length}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-campaign-text-sec">Hitos pendientes</span>
                    <span className="text-xs font-black text-campaign-text dark:text-foreground">{futureMilestones.length}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-campaign-text-sec">Hitos criticos pendientes</span>
                    <span className="text-xs font-black text-red-500">{futureMilestones.filter(m => m.severity === "critical").length}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-campaign-text-sec">Eventos personalizados</span>
                    <span className="text-xs font-black text-campaign-primary dark:text-cyan-400">{events.length}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-campaign-text-sec">Eventos pendientes</span>
                    <span className="text-xs font-black text-amber-500">{pendingEvents.length}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-campaign-text-sec">Semanas restantes</span>
                    <span className="text-xs font-black text-campaign-text dark:text-foreground">{Math.ceil(daysToElection / 7)}</span>
                  </div>
                </div>
              </div>
            </AnimatedCard>
          </div>
        </div>

        {/* ─── Brief IA Modal ─── */}
        {briefEvent && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
            onClick={() => setBriefEvent(null)}
          >
            <div
              className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-[#1e3054]">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center flex-shrink-0">
                    <Brain size={18} className="text-purple-500" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-black text-campaign-text dark:text-foreground truncate">Brief de preparación</h3>
                    <p className="text-[11px] text-campaign-text-sec/60 truncate">{briefEvent.title}</p>
                  </div>
                </div>
                <button onClick={() => setBriefEvent(null)} className="p-1.5 hover:bg-gray-100 dark:hover:bg-[#0f1729] rounded-lg transition-colors flex-shrink-0">
                  <X size={18} className="text-campaign-text-sec" />
                </button>
              </div>
              <div className="p-5 overflow-y-auto flex-1">
                {briefLoading ? (
                  <div className="flex flex-col items-center justify-center py-16 gap-3">
                    <Loader2 size={28} className="animate-spin text-purple-500" />
                    <p className="text-xs text-campaign-text-sec/60">Generando brief con IA…</p>
                  </div>
                ) : (
                  <pre className="whitespace-pre-wrap font-sans text-sm text-campaign-text dark:text-slate-300 leading-relaxed">{briefText}</pre>
                )}
              </div>
              {!briefLoading && (
                <div className="flex justify-end gap-2 p-4 border-t border-gray-100 dark:border-[#1e3054]">
                  <button
                    onClick={() => handleGenerateBrief(briefEvent, true)}
                    className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-purple-500 hover:bg-purple-50 dark:hover:bg-purple-900/10 rounded-xl transition-colors"
                  >
                    <Sparkles size={14} /> Regenerar
                  </button>
                  <button
                    onClick={() => setBriefEvent(null)}
                    className="px-5 py-2 bg-campaign-primary dark:bg-cyan-600 text-white text-xs font-black rounded-xl hover:opacity-90 transition-opacity"
                  >
                    Cerrar
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </PageTransition>
  );
}
