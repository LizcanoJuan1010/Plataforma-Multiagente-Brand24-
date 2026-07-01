"use client";

import { useEffect, useState, useMemo } from "react";
import {
  Scale, AlertTriangle, FileText, Clock, ExternalLink,
  ChevronLeft, ChevronRight, Search, Filter, X, Eye,
  Shield, BookOpen,
} from "lucide-react";
import { apiUrl } from "@/lib/apiBase";

/* ─── Types ─── */

interface LegalAlert {
  id: string;
  tipo: string;
  titulo: string;
  descripcion: string;
  fuente: string;
  enlace: string;
  fecha: string;
  leida: boolean;
}

interface LegalNorm {
  id: string;
  tipo: string;
  titulo: string;
  entidad: string;
  estado: string;
  relevancia: string;
  resumen_ia: string;
  enlace?: string;
  fuente_oficial?: string;
  verificado?: boolean;
  materia?: string;
}

interface LegalStats {
  alertas_activas: number;
  alertas_criticas: number;
  normas_monitoreadas: number;
  riesgos_activos: number;
  comunicaciones_pendientes: number;
  casos_activos: number;
}

/* ─── Config ─── */

const SEVERITY_CONFIG: Record<string, { label: string; color: string; bg: string; dot: string }> = {
  critica: { label: "CRITICA", color: "text-red-400", bg: "bg-red-500/10 border-red-500/20", dot: "bg-red-500" },
  media:   { label: "MEDIA",   color: "text-amber-400", bg: "bg-amber-500/10 border-amber-500/20", dot: "bg-amber-500" },
  info:    { label: "INFO",    color: "text-blue-400", bg: "bg-blue-500/10 border-blue-500/20", dot: "bg-blue-500" },
};

const PER_PAGE_OPTIONS = [10, 25, 50, 100];

/* ─── Component ─── */

export default function MonitoreoLegislativoPage() {
  const [alerts, setAlerts] = useState<LegalAlert[]>([]);
  const [norms, setNorms] = useState<LegalNorm[]>([]);
  const [stats, setStats] = useState<LegalStats | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [filterSeverity, setFilterSeverity] = useState<string>("all");
  const [filterSearch, setFilterSearch] = useState("");
  const [perPage, setPerPage] = useState(25);
  const [page, setPage] = useState(0);

  // Detail
  const [selectedAlert, setSelectedAlert] = useState<LegalAlert | null>(null);

  // Tab
  const [tab, setTab] = useState<"alertas" | "normas">("normas");

  useEffect(() => {
    Promise.all([
      fetch(apiUrl("/api/legal/stats")).then(r => r.json()).catch(() => null),
      fetch(apiUrl("/api/legal/alerts?limit=500")).then(r => r.json()).catch(() => []),
      fetch(apiUrl("/api/legal/norms?limit=100")).then(r => r.json()).catch(() => []),
    ]).then(([statsData, alertsData, normsData]) => {
      if (statsData) setStats(statsData);
      if (Array.isArray(alertsData)) setAlerts(alertsData);
      if (Array.isArray(normsData)) setNorms(normsData);
      setLoading(false);
    });

    // SSE for real-time
    const es = new EventSource("/api/legal/alerts/stream");
    es.addEventListener("legal_alert", (e) => {
      try {
        const alert = JSON.parse(e.data);
        setAlerts(prev => [alert, ...prev]);
      } catch {}
    });
    es.onerror = () => es.close();
    return () => es.close();
  }, []);

  // Filtered & paginated alerts
  const filtered = useMemo(() => {
    let result = alerts;
    if (filterSeverity !== "all") result = result.filter(a => a.tipo === filterSeverity);
    if (filterSearch) {
      const q = filterSearch.toLowerCase();
      result = result.filter(a =>
        a.titulo?.toLowerCase().includes(q) ||
        a.descripcion?.toLowerCase().includes(q) ||
        a.fuente?.toLowerCase().includes(q)
      );
    }
    return result;
  }, [alerts, filterSeverity, filterSearch]);

  const totalPages = Math.ceil(filtered.length / perPage);
  const paginated = filtered.slice(page * perPage, (page + 1) * perPage);

  // Severity counts
  const sevCounts = useMemo(() => {
    const counts: Record<string, number> = { critica: 0, media: 0, info: 0 };
    alerts.forEach(a => { if (counts[a.tipo] !== undefined) counts[a.tipo]++; });
    return counts;
  }, [alerts]);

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

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-6 h-6 border-2 border-purple-400 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-xl font-black text-campaign-text dark:text-white flex items-center gap-2">
          <Scale size={20} className="text-purple-400" />
          Radar Juridico & Legal
        </h1>
        <p className="text-xs text-campaign-text-sec dark:text-slate-400 mt-1">
          Monitoreo legislativo, judicial y normativo en tiempo real
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Alertas activas", value: stats?.alertas_activas ?? 0, color: "text-white" },
          { label: "Criticas", value: stats?.alertas_criticas ?? 0, color: "text-red-400" },
          { label: "Normas rastreadas", value: stats?.normas_monitoreadas ?? 0, color: "text-purple-400" },
          { label: "Riesgos activos", value: stats?.riesgos_activos ?? 0, color: "text-amber-400" },
        ].map(s => (
          <div key={s.label} className="bg-white dark:bg-[#162036] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-4 text-center">
            <p className={`text-2xl font-black ${s.color}`}>{s.value}</p>
            <p className="text-[10px] text-slate-500 uppercase tracking-wider mt-1">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      {/* Solo "Normas oficiales": las alertas de prensa legal se retiraron de
          esta vista (eran recortes de noticias, no normas). */}
      <div className="flex gap-2">
        <button onClick={() => { setTab("normas"); setPage(0); }}
          className="px-4 py-2 rounded-xl text-xs font-bold transition bg-purple-500 text-white"
        >
          <BookOpen size={12} className="inline mr-1" /> Normas oficiales ({norms.length})
        </button>
      </div>

      {tab === "alertas" && (
        <>
          {/* Filters bar */}
          <div className="flex items-center gap-2 flex-wrap bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] px-4 py-3">
            {/* Search */}
            <div className="relative flex-1 min-w-[200px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                value={filterSearch}
                onChange={e => { setFilterSearch(e.target.value); setPage(0); }}
                placeholder="Buscar alertas..."
                className="w-full bg-gray-50 dark:bg-[#0c1425] rounded-lg pl-9 pr-3 py-2 text-xs text-campaign-text dark:text-white border border-gray-100 dark:border-[#1e3054] outline-none focus:ring-1 focus:ring-purple-500"
              />
            </div>
            {/* Severity filters */}
            {["all", "critica", "media", "info"].map(sev => {
              const conf = SEVERITY_CONFIG[sev];
              const count = sev === "all" ? alerts.length : sevCounts[sev] || 0;
              return (
                <button key={sev} onClick={() => { setFilterSeverity(sev); setPage(0); }}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase transition ${
                    filterSeverity === sev
                      ? sev === "all" ? "bg-purple-500 text-white" : `${conf?.bg} ${conf?.color} border`
                      : "bg-gray-50 dark:bg-[#0c1425] text-slate-500 border border-gray-100 dark:border-[#1e3054]"
                  }`}
                >
                  {sev === "all" ? "Todas" : conf?.label} ({count})
                </button>
              );
            })}
            {/* Per page */}
            <select value={perPage} onChange={e => { setPerPage(Number(e.target.value)); setPage(0); }}
              className="bg-gray-50 dark:bg-[#0c1425] rounded-lg px-2 py-1.5 text-[10px] text-slate-500 border border-gray-100 dark:border-[#1e3054] outline-none"
            >
              {PER_PAGE_OPTIONS.map(n => <option key={n} value={n}>{n} por pag.</option>)}
            </select>
          </div>

          {/* Alert list */}
          <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] overflow-hidden">
            {/* Table header */}
            <div className="grid grid-cols-12 gap-2 px-4 py-2.5 border-b border-gray-100 dark:border-[#1e3054] text-[10px] font-black uppercase tracking-wider text-slate-500">
              <div className="col-span-1">Sev</div>
              <div className="col-span-5">Titulo</div>
              <div className="col-span-3">Fuente</div>
              <div className="col-span-2">Fecha</div>
              <div className="col-span-1 text-right">Ver</div>
            </div>

            <div className="divide-y divide-gray-50 dark:divide-[#1e3054]/50">
              {paginated.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">Sin alertas para estos filtros</div>
              ) : paginated.map((alert, i) => {
                const sev = SEVERITY_CONFIG[alert.tipo] || SEVERITY_CONFIG.info;
                return (
                  <button key={`${alert.id}-${i}`} onClick={() => setSelectedAlert(alert)}
                    className={`w-full text-left grid grid-cols-12 gap-2 px-4 py-3 hover:bg-gray-50 dark:hover:bg-[#1c2a47] transition items-center ${!alert.leida ? "bg-purple-500/[0.02]" : ""}`}
                  >
                    <div className="col-span-1">
                      <span className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-black ${sev.bg} ${sev.color} border`}>{sev.label}</span>
                    </div>
                    <div className="col-span-5">
                      <p className="text-xs font-bold text-campaign-text dark:text-white truncate">{alert.titulo}</p>
                    </div>
                    <div className="col-span-3">
                      <span className="text-[10px] text-slate-500 truncate block">{alert.fuente || "—"}</span>
                    </div>
                    <div className="col-span-2">
                      <span className="text-[10px] text-slate-500 flex items-center gap-1"><Clock size={9} />{timeAgo(alert.fecha)}</span>
                    </div>
                    <div className="col-span-1 text-right">
                      <Eye size={14} className="text-slate-500 inline" />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100 dark:border-[#1e3054]">
              <span className="text-[10px] text-slate-500">
                {filtered.length} alertas · Pagina {page + 1} de {Math.max(1, totalPages)}
              </span>
              <div className="flex items-center gap-1">
                <button onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}
                  className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 transition"
                ><ChevronLeft size={14} className="text-slate-400" /></button>
                <button onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1}
                  className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 transition"
                ><ChevronRight size={14} className="text-slate-400" /></button>
              </div>
            </div>
          </div>
        </>
      )}

      {tab === "normas" && (
        <div className="space-y-3">
          {norms.length === 0 ? (
            <div className="bg-white dark:bg-[#162036] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-8 text-center text-sm text-slate-500">Sin normas oficiales aún. Se descubren automáticamente desde SUIN-Juriscol.</div>
          ) : norms.map((n, i) => (
            <div key={`${n.id}-${i}`} className="bg-white dark:bg-[#162036] border border-gray-100 dark:border-[#1e3054] rounded-xl p-4">
              <div className="flex items-center gap-2 flex-wrap mb-2">
                <span className="text-[9px] font-black uppercase tracking-widest text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded-full">{n.tipo}</span>
                <span className={`w-2 h-2 rounded-full ${n.relevancia === "critica" ? "bg-red-500" : n.relevancia === "media" ? "bg-amber-500" : "bg-blue-500"}`} />
                <span className="text-[9px] font-bold text-slate-500 uppercase">{n.estado}</span>
                {n.verificado && <span className="text-[9px] font-black uppercase tracking-wider text-green-500 bg-green-500/10 px-2 py-0.5 rounded-full">✓ Verificada</span>}
              </div>
              <h3 className="font-bold text-sm text-campaign-text dark:text-white">{n.titulo}</h3>
              {n.entidad && <p className="text-[10px] font-bold text-purple-400 uppercase tracking-wider mt-0.5">{n.entidad}</p>}
              {n.resumen_ia && <p className="text-xs text-slate-400 mt-2">{n.resumen_ia}</p>}
              {(n.fuente_oficial || n.enlace) && (
                <a href={n.fuente_oficial || n.enlace} target="_blank" rel="noopener noreferrer"
                  className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-900/30 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/20 transition group"
                >
                  <ExternalLink size={12} className="text-campaign-primary" />
                  <span className="text-[11px] font-bold text-campaign-text dark:text-white">Ver fuente oficial (SUIN-Juriscol)</span>
                  <span className="text-[11px] text-campaign-primary font-bold group-hover:translate-x-0.5 transition-transform">&rarr;</span>
                </a>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Alert detail modal */}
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
                <X size={16} className="text-slate-400" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="bg-gray-50 dark:bg-[#162036] rounded-xl p-4">
                <h4 className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-2">Descripcion</h4>
                <p className="text-sm text-campaign-text dark:text-white leading-relaxed">{selectedAlert.descripcion}</p>
              </div>
              {selectedAlert.enlace && (
                <a href={selectedAlert.enlace} target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-3 p-3 bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-900/30 rounded-xl hover:bg-blue-100 dark:hover:bg-blue-900/20 transition group"
                >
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
