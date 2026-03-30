"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import {
  Scale, AlertTriangle, ShieldCheck, FileText, Briefcase, BookOpen,
  Clock, ChevronRight, RefreshCw, Activity, Swords, Calendar,
  CheckCircle2, XCircle, Eye, ExternalLink,
} from "lucide-react";

/* ─── Types ─── */

interface LegalStats {
  alertas_activas: number;
  alertas_criticas: number;
  normas_monitoreadas: number;
  riesgos_activos: number;
  comunicaciones_pendientes: number;
  casos_activos: number;
}

interface LegalAlert {
  id: string;
  tipo: string;
  titulo: string;
  descripcion: string;
  fuente: string;
  enlace: string;
  fecha: string;
}

interface LegalRisk {
  id: string;
  titulo: string;
  categoria: string;
  probabilidad: string;
  impacto: string;
  estado: string;
  recomendacion_ia: string;
}

interface LegalCommunication {
  id: string;
  tipo: string;
  titulo: string;
  estado: string;
  fecha_creacion: string;
  destinatario?: string;
}

interface LegalCase {
  id: string;
  referencia: string;
  titulo: string;
  tipo: string;
  categoria: string;
  estado: string;
  prioridad: string;
  abogado_responsable: string;
  proxima_actuacion: string;
  fecha_proxima_actuacion: string;
}

interface OpponentActions {
  periodo?: string;
  total_acciones?: number;
  por_severidad?: Record<string, number>;
  acciones?: { titulo: string; tipo: string; fecha: string }[];
}

interface WeeklyReport {
  titulo?: string;
  periodo?: string;
  resumen?: {
    total_alertas_semana?: number;
    alertas_criticas?: number;
    riesgos_activos?: number;
    comunicaciones_pendientes?: number;
    normas_nuevas?: number;
    casos_activos?: number;
  };
}

interface MonitorStatus {
  total_scans?: number;
  last_scan?: string;
  status?: string;
}

/* ─── Config ─── */

const SEVERITY_CONFIG: Record<string, { label: string; color: string; bg: string; dot: string }> = {
  critica: { label: "CRITICA", color: "text-red-400", bg: "bg-red-500/10 border-red-500/20", dot: "bg-red-500" },
  media:   { label: "MEDIA",   color: "text-amber-400", bg: "bg-amber-500/10 border-amber-500/20", dot: "bg-amber-500" },
  info:    { label: "INFO",    color: "text-blue-400", bg: "bg-blue-500/10 border-blue-500/20", dot: "bg-blue-500" },
};

const RISK_CAT_COLORS: Record<string, string> = {
  penal: "bg-red-500", electoral: "bg-blue-500", administrativo: "bg-purple-500",
  disciplinario: "bg-amber-500", civil: "bg-gray-500",
};

const COMM_TYPE_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  derecho_peticion:     { label: "D. Peticion",     color: "text-blue-400",   bg: "bg-blue-500/10" },
  tutela:               { label: "Tutela",           color: "text-red-400",    bg: "bg-red-500/10" },
  denuncia_penal:       { label: "Denuncia Penal",   color: "text-rose-400",   bg: "bg-rose-500/10" },
  queja_disciplinaria:  { label: "Queja Disc.",      color: "text-amber-400",  bg: "bg-amber-500/10" },
  demanda_electoral:    { label: "Dem. Electoral",    color: "text-purple-400", bg: "bg-purple-500/10" },
};

const CASE_TYPE_COLORS: Record<string, { color: string; bg: string }> = {
  defensa:    { color: "text-emerald-400", bg: "bg-emerald-500/10" },
  ofensivo:   { color: "text-red-400",     bg: "bg-red-500/10" },
  preventivo: { color: "text-amber-400",   bg: "bg-amber-500/10" },
};

const PALOMA_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

/* ─── Helpers ─── */

function timeAgo(ts: string): string {
  if (!ts) return "—";
  const d = new Date(ts);
  if (isNaN(d.getTime())) return "—";
  const mins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "Ahora";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

function fmtDate(ts: string): string {
  if (!ts) return "—";
  const d = new Date(ts);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("es-CO", { day: "numeric", month: "short" });
}

/* ─── Component ─── */

export default function DashboardJuridicoPage() {
  const [stats, setStats] = useState<LegalStats | null>(null);
  const [alerts, setAlerts] = useState<LegalAlert[]>([]);
  const [risks, setRisks] = useState<LegalRisk[]>([]);
  const [comms, setComms] = useState<LegalCommunication[]>([]);
  const [cases, setCases] = useState<LegalCase[]>([]);
  const [opponent, setOpponent] = useState<OpponentActions>({});
  const [weekly, setWeekly] = useState<WeeklyReport>({});
  const [monitor, setMonitor] = useState<MonitorStatus>({});
  const [loading, setLoading] = useState(true);
  const [selectedAlert, setSelectedAlert] = useState<LegalAlert | null>(null);

  const legalRetryRef = useRef(0);
  const legalRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchAll = useCallback(async () => {
    try {
      const [statsR, alertsR, risksR, commsR, casesR, oppR, weekR, monR] = await Promise.all([
        fetch(`${PALOMA_URL}/api/legal/stats`).then(r => r.json()).catch(() => null),
        fetch(`${PALOMA_URL}/api/legal/alerts?limit=10`).then(r => r.json()).catch(() => []),
        fetch(`${PALOMA_URL}/api/legal/risks?limit=10&status=activo`).then(r => r.json()).catch(() => []),
        fetch(`${PALOMA_URL}/api/legal/communications?limit=10`).then(r => r.json()).catch(() => []),
        fetch(`${PALOMA_URL}/api/legal/cases?limit=10`).then(r => r.json()).catch(() => []),
        fetch(`${PALOMA_URL}/api/legal/opponent-actions`).then(r => r.json()).catch(() => ({})),
        fetch(`${PALOMA_URL}/api/legal/weekly-report`).then(r => r.json()).catch(() => ({})),
        fetch(`${PALOMA_URL}/api/legal/monitor/status`).then(r => r.json()).catch(() => ({})),
      ]);
      if (statsR) setStats(statsR);
      if (Array.isArray(alertsR)) setAlerts(alertsR);
      if (Array.isArray(risksR)) setRisks(risksR);
      if (Array.isArray(commsR)) setComms(commsR);
      if (Array.isArray(casesR)) setCases(casesR);
      if (oppR && typeof oppR === "object") setOpponent(oppR);
      if (weekR && typeof weekR === "object") setWeekly(weekR);
      if (monR && typeof monR === "object") setMonitor(monR);

      // Auto-retry if all data is empty (backend warming up)
      const hasData = statsR || (Array.isArray(alertsR) && alertsR.length > 0) || (Array.isArray(risksR) && risksR.length > 0);
      if (!hasData && legalRetryRef.current < 5) {
        const delay = 3000 * Math.pow(2, legalRetryRef.current);
        legalRetryRef.current += 1;
        legalRetryTimer.current = setTimeout(() => fetchAll(), delay);
      } else if (hasData) {
        legalRetryRef.current = 0;
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();

    // SSE real-time alerts
    const es = new EventSource(`${PALOMA_URL}/api/legal/alerts/stream`);
    es.addEventListener("legal_alert", (e) => {
      try {
        const alert = JSON.parse(e.data);
        setAlerts(prev => [alert, ...prev].slice(0, 10));
      } catch { /* ignore */ }
    });
    es.onerror = () => es.close();
    return () => { es.close(); if (legalRetryTimer.current) clearTimeout(legalRetryTimer.current); };
  }, [fetchAll]);

  async function handleCommAction(id: string, action: "approve" | "reject") {
    try {
      await fetch(`${PALOMA_URL}/api/legal/communications/${id}/${action}`, { method: "POST" });
      setComms(prev => prev.map(c => c.id === id ? { ...c, estado: action === "approve" ? "aprobado" : "rechazado" } : c));
    } catch { /* ignore */ }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-6 h-6 border-2 border-purple-400 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const pendingComms = comms.filter(c => c.estado === "borrador_ia" || c.estado === "pendiente_revision");

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* ── Header ── */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black text-campaign-text dark:text-white flex items-center gap-2">
            <Scale size={20} className="text-purple-400" />
            Dashboard Juridico
          </h1>
          <p className="text-xs text-campaign-text-sec dark:text-slate-400 mt-1">
            Panel integral del agente juridico y legal
          </p>
        </div>
        <div className="flex items-center gap-3">
          {monitor.last_scan && (
            <span className="text-[10px] text-slate-500 flex items-center gap-1">
              <Activity size={10} className="text-emerald-400" />
              Ultimo scan: {timeAgo(monitor.last_scan)}
              {monitor.total_scans ? ` · ${monitor.total_scans} scans` : ""}
            </span>
          )}
          <button onClick={() => { setLoading(true); fetchAll(); }}
            className="p-2 rounded-xl bg-white dark:bg-[#162036] border border-gray-100 dark:border-[#1e3054] hover:bg-gray-50 dark:hover:bg-[#1c2a47] transition">
            <RefreshCw size={14} className="text-purple-400" />
          </button>
        </div>
      </div>

      {/* ── KPI Cards ── */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: "Alertas Activas",   value: stats?.alertas_activas ?? 0,          color: "text-white",       icon: AlertTriangle },
          { label: "Criticas",          value: stats?.alertas_criticas ?? 0,          color: "text-red-400",     icon: AlertTriangle },
          { label: "Riesgos Activos",   value: stats?.riesgos_activos ?? 0,          color: "text-amber-400",   icon: ShieldCheck },
          { label: "Comun. Pendientes", value: stats?.comunicaciones_pendientes ?? 0, color: "text-purple-400",  icon: FileText },
          { label: "Casos Activos",     value: stats?.casos_activos ?? 0,            color: "text-blue-400",    icon: Briefcase },
          { label: "Normas Rastreadas", value: stats?.normas_monitoreadas ?? 0,      color: "text-emerald-400", icon: BookOpen },
        ].map(s => {
          const Icon = s.icon;
          return (
            <div key={s.label} className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-4 text-center relative overflow-hidden">
              <Icon size={40} className="absolute -top-1 -right-1 text-purple-500/5" />
              <p className={`text-2xl font-black ${s.color}`}>{s.value}</p>
              <p className="text-[10px] text-slate-500 uppercase tracking-wider mt-1 font-bold">{s.label}</p>
            </div>
          );
        })}
      </div>

      {/* ── Row: Weekly + Opponent | Alerts + Risks ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Left column */}
        <div className="space-y-4">
          {/* Weekly Report */}
          <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-0.5 h-4 bg-purple-500 rounded-full" />
              <h3 className="text-sm font-black uppercase tracking-[0.15em] text-slate-500">Resumen Semanal</h3>
            </div>
            {weekly.periodo && (
              <p className="text-[10px] text-slate-500 mb-3">{weekly.periodo}</p>
            )}
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: "Alertas", value: weekly.resumen?.total_alertas_semana ?? 0 },
                { label: "Criticas", value: weekly.resumen?.alertas_criticas ?? 0, color: "text-red-400" },
                { label: "Riesgos", value: weekly.resumen?.riesgos_activos ?? 0, color: "text-amber-400" },
                { label: "Normas nuevas", value: weekly.resumen?.normas_nuevas ?? 0, color: "text-emerald-400" },
              ].map(m => (
                <div key={m.label} className="bg-gray-50 dark:bg-[#162036] rounded-xl p-3 text-center">
                  <p className={`text-lg font-black ${m.color || "text-white"}`}>{m.value}</p>
                  <p className="text-[9px] text-slate-500 uppercase tracking-wider">{m.label}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Opponent Actions */}
          <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-0.5 h-4 bg-red-500 rounded-full" />
              <h3 className="text-sm font-black uppercase tracking-[0.15em] text-slate-500">Acciones del Opositor</h3>
            </div>
            {(opponent.total_acciones ?? 0) > 0 ? (
              <>
                <div className="flex items-center gap-3 mb-3">
                  <Swords size={18} className="text-red-400" />
                  <span className="text-2xl font-black text-white">{opponent.total_acciones}</span>
                  <span className="text-[10px] text-slate-500 uppercase">acciones esta semana</span>
                </div>
                {opponent.por_severidad && (
                  <div className="flex gap-2 mb-3">
                    {Object.entries(opponent.por_severidad).map(([sev, count]) => {
                      const conf = SEVERITY_CONFIG[sev];
                      return conf ? (
                        <span key={sev} className={`${conf.bg} ${conf.color} border px-2 py-0.5 rounded-full text-[9px] font-black`}>
                          {conf.label}: {count}
                        </span>
                      ) : null;
                    })}
                  </div>
                )}
                {opponent.acciones?.slice(0, 3).map((a, i) => (
                  <div key={i} className="py-1.5 border-t border-gray-50 dark:border-[#1e3054]/50 first:border-0">
                    <p className="text-xs text-campaign-text dark:text-white truncate">{a.titulo}</p>
                    <p className="text-[9px] text-slate-500">{a.fecha ? fmtDate(a.fecha) : ""}</p>
                  </div>
                ))}
              </>
            ) : (
              <div className="text-center py-4">
                <Swords size={24} className="text-slate-600 mx-auto mb-2" />
                <p className="text-xs text-slate-500">Sin acciones registradas esta semana</p>
              </div>
            )}
          </div>
        </div>

        {/* Right column (2 cols wide) */}
        <div className="lg:col-span-2 space-y-4">
          {/* Critical Alerts */}
          <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 pt-5 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-0.5 h-4 bg-red-500 rounded-full" />
                <h3 className="text-sm font-black uppercase tracking-[0.15em] text-slate-500">Alertas Recientes</h3>
              </div>
              <Link href="/agentes-juridicos" className="text-[10px] font-bold text-campaign-primary hover:underline flex items-center gap-1">
                Ver todas <ChevronRight size={10} />
              </Link>
            </div>
            <div className="divide-y divide-gray-50 dark:divide-[#1e3054]/50">
              {alerts.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">Sin alertas recientes</div>
              ) : alerts.slice(0, 5).map((alert, i) => {
                const sev = SEVERITY_CONFIG[alert.tipo] || SEVERITY_CONFIG.info;
                return (
                  <button key={`${alert.id}-${i}`} onClick={() => setSelectedAlert(alert)}
                    className="w-full text-left flex items-center gap-3 px-5 py-3 hover:bg-gray-50 dark:hover:bg-[#1c2a47] transition">
                    <span className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-black ${sev.bg} ${sev.color} border shrink-0`}>{sev.label}</span>
                    <p className="text-xs font-bold text-campaign-text dark:text-white truncate flex-1">{alert.titulo}</p>
                    <span className="text-[10px] text-slate-500 shrink-0 flex items-center gap-1"><Clock size={9} />{timeAgo(alert.fecha)}</span>
                    <Eye size={12} className="text-slate-500 shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Risks */}
          <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 pt-5 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-0.5 h-4 bg-amber-500 rounded-full" />
                <h3 className="text-sm font-black uppercase tracking-[0.15em] text-slate-500">Riesgos Activos</h3>
              </div>
              <Link href="/agentes-juridicos/riesgo" className="text-[10px] font-bold text-campaign-primary hover:underline flex items-center gap-1">
                Ver mas <ChevronRight size={10} />
              </Link>
            </div>
            <div className="divide-y divide-gray-50 dark:divide-[#1e3054]/50">
              {risks.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">Sin riesgos activos</div>
              ) : risks.slice(0, 5).map((risk, i) => {
                const catColor = RISK_CAT_COLORS[risk.categoria] || "bg-gray-500";
                return (
                  <div key={`${risk.id}-${i}`} className="px-5 py-3">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`${catColor} text-white text-[8px] font-black px-1.5 py-0.5 rounded-full uppercase`}>{risk.categoria}</span>
                      <span className="text-[9px] text-slate-500">P: {risk.probabilidad} · I: {risk.impacto}</span>
                    </div>
                    <p className="text-xs font-bold text-campaign-text dark:text-white">{risk.titulo}</p>
                    {risk.recomendacion_ia && (
                      <p className="text-[10px] text-slate-500 mt-1 truncate">{risk.recomendacion_ia}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* ── Row: Communications + Cases ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Pending Communications */}
        <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 pt-5 pb-3">
            <div className="flex items-center gap-2">
              <div className="w-0.5 h-4 bg-purple-500 rounded-full" />
              <h3 className="text-sm font-black uppercase tracking-[0.15em] text-slate-500">Comunicaciones Pendientes</h3>
            </div>
            <Link href="/agentes-juridicos/comunicaciones" className="text-[10px] font-bold text-campaign-primary hover:underline flex items-center gap-1">
              Ver todas <ChevronRight size={10} />
            </Link>
          </div>
          <div className="divide-y divide-gray-50 dark:divide-[#1e3054]/50">
            {pendingComms.length === 0 ? (
              <div className="p-6 text-center">
                <FileText size={24} className="text-slate-600 mx-auto mb-2" />
                <p className="text-xs text-slate-500">Sin comunicaciones pendientes</p>
              </div>
            ) : pendingComms.slice(0, 5).map((comm, i) => {
              const typeConf = COMM_TYPE_CONFIG[comm.tipo] || { label: comm.tipo, color: "text-slate-400", bg: "bg-slate-500/10" };
              const isPending = comm.estado === "borrador_ia" || comm.estado === "pendiente_revision";
              return (
                <div key={`${comm.id}-${i}`} className="px-5 py-3">
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`${typeConf.bg} ${typeConf.color} px-2 py-0.5 rounded-full text-[9px] font-black`}>{typeConf.label}</span>
                    <span className="text-[9px] text-slate-500 uppercase font-bold">
                      {comm.estado === "borrador_ia" ? "Borrador IA" : "Pendiente Rev."}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-campaign-text dark:text-white truncate">{comm.titulo || "Sin titulo"}</p>
                  {isPending && (
                    <div className="flex items-center gap-2 mt-2">
                      <button onClick={() => handleCommAction(comm.id, "approve")}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-400 text-[10px] font-bold hover:bg-emerald-500/20 transition">
                        <CheckCircle2 size={10} /> Aprobar
                      </button>
                      <button onClick={() => handleCommAction(comm.id, "reject")}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500/10 text-red-400 text-[10px] font-bold hover:bg-red-500/20 transition">
                        <XCircle size={10} /> Rechazar
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Active Cases */}
        <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 pt-5 pb-3">
            <div className="flex items-center gap-2">
              <div className="w-0.5 h-4 bg-blue-500 rounded-full" />
              <h3 className="text-sm font-black uppercase tracking-[0.15em] text-slate-500">Casos Activos</h3>
            </div>
            <Link href="/agentes-juridicos/casos" className="text-[10px] font-bold text-campaign-primary hover:underline flex items-center gap-1">
              Ver todos <ChevronRight size={10} />
            </Link>
          </div>
          <div className="divide-y divide-gray-50 dark:divide-[#1e3054]/50">
            {cases.length === 0 ? (
              <div className="p-6 text-center">
                <Briefcase size={24} className="text-slate-600 mx-auto mb-2" />
                <p className="text-xs text-slate-500">Sin casos activos</p>
              </div>
            ) : cases.slice(0, 5).map((c, i) => {
              const typeConf = CASE_TYPE_COLORS[c.tipo] || { color: "text-slate-400", bg: "bg-slate-500/10" };
              return (
                <div key={`${c.id}-${i}`} className="px-5 py-3">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[9px] font-black text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded-full">{c.referencia}</span>
                    <span className={`${typeConf.bg} ${typeConf.color} px-1.5 py-0.5 rounded-full text-[8px] font-black uppercase`}>{c.tipo}</span>
                    {c.prioridad && (
                      <span className="text-[8px] font-bold text-slate-500 uppercase">{c.prioridad}</span>
                    )}
                  </div>
                  <p className="text-xs font-bold text-campaign-text dark:text-white truncate">{c.titulo}</p>
                  {c.proxima_actuacion && (
                    <div className="flex items-center gap-1 mt-1">
                      <Calendar size={9} className="text-slate-500" />
                      <span className="text-[10px] text-slate-500 truncate">
                        {c.proxima_actuacion}
                        {c.fecha_proxima_actuacion ? ` — ${fmtDate(c.fecha_proxima_actuacion)}` : ""}
                      </span>
                    </div>
                  )}
                  {c.abogado_responsable && (
                    <p className="text-[9px] text-slate-600 mt-0.5">Abogado: {c.abogado_responsable}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Alert Detail Modal ── */}
      {selectedAlert && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-start justify-center pt-10 px-4 overflow-y-auto" onClick={() => setSelectedAlert(null)}>
          <div className="bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-200 dark:border-[#1e3054] w-full max-w-2xl shadow-2xl mb-10" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-gray-100 dark:border-[#1e3054] flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  {(() => {
                    const sev = SEVERITY_CONFIG[selectedAlert.tipo] || SEVERITY_CONFIG.info;
                    return <span className={`px-2 py-0.5 rounded text-[10px] font-black ${sev.bg} ${sev.color} border`}>{sev.label}</span>;
                  })()}
                  <span className="text-[10px] text-slate-500 flex items-center gap-1">
                    <Clock size={9} />
                    {selectedAlert.fecha ? new Date(selectedAlert.fecha).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—"}
                  </span>
                </div>
                <h2 className="text-base font-black text-campaign-text dark:text-white leading-snug">{selectedAlert.titulo}</h2>
                {selectedAlert.fuente && <p className="text-xs text-slate-400 mt-1">Fuente: {selectedAlert.fuente}</p>}
              </div>
              <button onClick={() => setSelectedAlert(null)} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800">
                <XCircle size={16} className="text-slate-400" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="bg-gray-50 dark:bg-[#162036] rounded-xl p-4">
                <h4 className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-2">Descripcion</h4>
                <p className="text-sm text-campaign-text dark:text-white leading-relaxed">{selectedAlert.descripcion}</p>
              </div>
              {selectedAlert.enlace && (
                <a href={selectedAlert.enlace} target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-3 p-3 bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-900/30 rounded-xl hover:bg-blue-100 dark:hover:bg-blue-900/20 transition group">
                  <ExternalLink size={14} className="text-campaign-primary" />
                  <span className="text-xs font-bold text-campaign-text dark:text-white flex-1 truncate">Ver fuente original</span>
                  <span className="text-xs text-campaign-primary font-bold group-hover:translate-x-1 transition-transform">Abrir &rarr;</span>
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
