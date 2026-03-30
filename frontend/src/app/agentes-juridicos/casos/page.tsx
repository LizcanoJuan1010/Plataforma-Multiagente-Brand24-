"use client";

import { useEffect, useState, useMemo } from "react";
import {
  Briefcase, Search, Calendar, User, ChevronLeft, ChevronRight,
  ShieldCheck, Swords, Shield, X,
} from "lucide-react";

/* ─── Types ─── */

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
  descripcion?: string;
  documentos_count?: number;
  fecha_creacion?: string;
}

/* ─── Config ─── */

const CASE_TYPES = ["all", "defensa", "ofensivo", "preventivo"] as const;
const CASE_STATES = ["all", "activo", "en_espera", "cerrado", "suspendido"] as const;

const TYPE_CONFIG: Record<string, { label: string; color: string; bg: string; icon: typeof ShieldCheck }> = {
  defensa:    { label: "Defensa",    color: "text-emerald-400", bg: "bg-emerald-500/10", icon: Shield },
  ofensivo:   { label: "Ofensivo",   color: "text-red-400",     bg: "bg-red-500/10",     icon: Swords },
  preventivo: { label: "Preventivo", color: "text-amber-400",   bg: "bg-amber-500/10",   icon: ShieldCheck },
};

const STATE_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  activo:     { label: "Activo",     color: "text-emerald-400", bg: "bg-emerald-500/10" },
  en_espera:  { label: "En Espera",  color: "text-amber-400",   bg: "bg-amber-500/10" },
  cerrado:    { label: "Cerrado",    color: "text-slate-400",   bg: "bg-slate-500/10" },
  suspendido: { label: "Suspendido", color: "text-red-400",     bg: "bg-red-500/10" },
};

const PRIORITY_COLORS: Record<string, string> = {
  alta: "text-red-400", media: "text-amber-400", baja: "text-blue-400",
  critica: "text-red-500", urgente: "text-red-400",
};

const CAT_COLORS: Record<string, string> = {
  penal: "bg-red-500", electoral: "bg-blue-500", administrativo: "bg-purple-500",
  disciplinario: "bg-amber-500", civil: "bg-gray-500",
};

const PER_PAGE = [10, 25, 50];
const PALOMA_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

/* ─── Component ─── */

export default function CasosLegalesPage() {
  const [cases, setCases] = useState<LegalCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<string>("all");
  const [filterState, setFilterState] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [perPage, setPerPage] = useState(25);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<LegalCase | null>(null);

  useEffect(() => {
    fetch(`${PALOMA_URL}/api/legal/cases?limit=200`)
      .then(r => r.json())
      .then(data => { if (Array.isArray(data)) setCases(data); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    let result = cases;
    if (filterType !== "all") result = result.filter(c => c.tipo === filterType);
    if (filterState !== "all") result = result.filter(c => c.estado === filterState);
    if (search) {
      const q = search.toLowerCase();
      result = result.filter(c =>
        c.titulo?.toLowerCase().includes(q) ||
        c.referencia?.toLowerCase().includes(q) ||
        c.abogado_responsable?.toLowerCase().includes(q)
      );
    }
    return result;
  }, [cases, filterType, filterState, search]);

  const totalPages = Math.ceil(filtered.length / perPage);
  const paginated = filtered.slice(page * perPage, (page + 1) * perPage);

  function fmtDate(ts: string): string {
    if (!ts) return "—";
    const d = new Date(ts);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });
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
          <Briefcase size={20} className="text-purple-400" />
          Casos Legales
        </h1>
        <p className="text-xs text-campaign-text-sec dark:text-slate-400 mt-1">
          Seguimiento centralizado de procesos juridicos: defensa, ofensivos y preventivos
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Total", value: cases.length, color: "text-white" },
          { label: "Activos", value: cases.filter(c => c.estado === "activo").length, color: "text-emerald-400" },
          { label: "Defensa", value: cases.filter(c => c.tipo === "defensa").length, color: "text-blue-400" },
          { label: "Ofensivos", value: cases.filter(c => c.tipo === "ofensivo").length, color: "text-red-400" },
        ].map(s => (
          <div key={s.label} className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-4 text-center">
            <p className={`text-2xl font-black ${s.color}`}>{s.value}</p>
            <p className="text-[10px] text-slate-500 uppercase tracking-wider mt-1 font-bold">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex items-center gap-2 flex-wrap bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-100 dark:border-[#1e3054] px-4 py-3">
        <div className="relative flex-1 min-w-[180px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input value={search} onChange={e => { setSearch(e.target.value); setPage(0); }}
            placeholder="Buscar por titulo, referencia o abogado..."
            className="w-full bg-gray-50 dark:bg-[#0c1425] rounded-lg pl-9 pr-3 py-2 text-xs text-campaign-text dark:text-white border border-gray-100 dark:border-[#1e3054] outline-none focus:ring-1 focus:ring-purple-500" />
        </div>
        <select value={filterType} onChange={e => { setFilterType(e.target.value); setPage(0); }}
          className="bg-gray-50 dark:bg-[#0c1425] rounded-lg px-3 py-2 text-[10px] text-slate-500 border border-gray-100 dark:border-[#1e3054] outline-none font-bold uppercase">
          {CASE_TYPES.map(t => (
            <option key={t} value={t}>{t === "all" ? "Todos los tipos" : TYPE_CONFIG[t]?.label || t}</option>
          ))}
        </select>
        <select value={filterState} onChange={e => { setFilterState(e.target.value); setPage(0); }}
          className="bg-gray-50 dark:bg-[#0c1425] rounded-lg px-3 py-2 text-[10px] text-slate-500 border border-gray-100 dark:border-[#1e3054] outline-none font-bold uppercase">
          {CASE_STATES.map(s => (
            <option key={s} value={s}>{s === "all" ? "Todos los estados" : STATE_CONFIG[s]?.label || s}</option>
          ))}
        </select>
        <select value={perPage} onChange={e => { setPerPage(Number(e.target.value)); setPage(0); }}
          className="bg-gray-50 dark:bg-[#0c1425] rounded-lg px-2 py-2 text-[10px] text-slate-500 border border-gray-100 dark:border-[#1e3054] outline-none">
          {PER_PAGE.map(n => <option key={n} value={n}>{n} por pag.</option>)}
        </select>
      </div>

      {/* Cases List */}
      <div className="space-y-3">
        {paginated.length === 0 ? (
          <div className="bg-white dark:bg-[#0f1729] border border-dashed border-gray-200 dark:border-[#1e3054] rounded-2xl p-8 text-center">
            <Briefcase size={32} className="text-slate-600 mx-auto mb-3" />
            <p className="text-sm font-bold text-campaign-text dark:text-slate-400">Sin casos para estos filtros</p>
            <p className="text-xs text-campaign-text-sec dark:text-slate-500 mt-1">
              Los casos se registraran aqui cuando el agente juridico los identifique.
            </p>
          </div>
        ) : paginated.map((c, i) => {
          const typeConf = TYPE_CONFIG[c.tipo] || { label: c.tipo, color: "text-slate-400", bg: "bg-slate-500/10", icon: Briefcase };
          const stateConf = STATE_CONFIG[c.estado] || { label: c.estado, color: "text-slate-400", bg: "bg-slate-500/10" };
          const catColor = CAT_COLORS[c.categoria] || "bg-gray-500";
          const prioColor = PRIORITY_COLORS[c.prioridad] || "text-slate-400";
          const TypeIcon = typeConf.icon;

          return (
            <button key={`${c.id}-${i}`} onClick={() => setSelected(c)}
              className="w-full text-left bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-xl p-5 hover:border-purple-500/30 transition">
              <div className="flex items-center gap-2 flex-wrap mb-2">
                <span className="text-[9px] font-black text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded-full">{c.referencia}</span>
                <span className={`${typeConf.bg} ${typeConf.color} px-1.5 py-0.5 rounded-full text-[8px] font-black uppercase flex items-center gap-1`}>
                  <TypeIcon size={8} />{typeConf.label}
                </span>
                {c.categoria && (
                  <span className={`${catColor} text-white text-[8px] font-black px-1.5 py-0.5 rounded-full uppercase`}>{c.categoria}</span>
                )}
                <span className={`${stateConf.bg} ${stateConf.color} px-1.5 py-0.5 rounded-full text-[8px] font-black uppercase`}>{stateConf.label}</span>
                {c.prioridad && (
                  <span className={`text-[8px] font-bold uppercase ${prioColor}`}>Prioridad: {c.prioridad}</span>
                )}
              </div>
              <h3 className="font-black text-sm text-campaign-text dark:text-white">{c.titulo}</h3>
              <div className="flex items-center gap-4 mt-2 flex-wrap">
                {c.abogado_responsable && (
                  <span className="text-[10px] text-slate-500 flex items-center gap-1">
                    <User size={9} /> {c.abogado_responsable}
                  </span>
                )}
                {c.proxima_actuacion && (
                  <span className="text-[10px] text-slate-500 flex items-center gap-1">
                    <Calendar size={9} /> {c.proxima_actuacion}
                    {c.fecha_proxima_actuacion ? ` — ${fmtDate(c.fecha_proxima_actuacion)}` : ""}
                  </span>
                )}
                {c.documentos_count != null && c.documentos_count > 0 && (
                  <span className="text-[10px] text-slate-500">{c.documentos_count} docs</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Pagination */}
      {filtered.length > perPage && (
        <div className="flex items-center justify-between bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-100 dark:border-[#1e3054] px-4 py-3">
          <span className="text-[10px] text-slate-500">
            {filtered.length} casos · Pagina {page + 1} de {Math.max(1, totalPages)}
          </span>
          <div className="flex items-center gap-1">
            <button onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}
              className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 transition">
              <ChevronLeft size={14} className="text-slate-400" />
            </button>
            <button onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1}
              className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 transition">
              <ChevronRight size={14} className="text-slate-400" />
            </button>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {selected && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-start justify-center pt-10 px-4 overflow-y-auto" onClick={() => setSelected(null)}>
          <div className="bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-200 dark:border-[#1e3054] w-full max-w-2xl shadow-2xl mb-10" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-gray-100 dark:border-[#1e3054] flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                  <span className="text-[10px] font-black text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded-full">{selected.referencia}</span>
                  {(() => {
                    const tc = TYPE_CONFIG[selected.tipo] || { label: selected.tipo, color: "text-slate-400", bg: "bg-slate-500/10" };
                    return <span className={`${tc.bg} ${tc.color} px-2 py-0.5 rounded-full text-[10px] font-black uppercase`}>{tc.label}</span>;
                  })()}
                  {(() => {
                    const sc = STATE_CONFIG[selected.estado] || { label: selected.estado, color: "text-slate-400", bg: "bg-slate-500/10" };
                    return <span className={`${sc.bg} ${sc.color} px-2 py-0.5 rounded-full text-[10px] font-black uppercase`}>{sc.label}</span>;
                  })()}
                </div>
                <h2 className="text-base font-black text-campaign-text dark:text-white leading-snug">{selected.titulo}</h2>
              </div>
              <button onClick={() => setSelected(null)} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800">
                <X size={16} className="text-slate-400" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: "Categoria", value: selected.categoria },
                  { label: "Prioridad", value: selected.prioridad },
                  { label: "Abogado", value: selected.abogado_responsable },
                  { label: "Documentos", value: selected.documentos_count != null ? `${selected.documentos_count}` : "—" },
                ].map(f => (
                  <div key={f.label} className="bg-gray-50 dark:bg-[#162036] rounded-xl p-3">
                    <p className="text-[9px] font-black uppercase tracking-wider text-slate-500 mb-1">{f.label}</p>
                    <p className="text-xs font-bold text-campaign-text dark:text-white capitalize">{f.value || "—"}</p>
                  </div>
                ))}
              </div>
              {selected.proxima_actuacion && (
                <div className="bg-purple-500/5 border border-purple-500/10 rounded-xl p-4">
                  <p className="text-[10px] font-black uppercase tracking-wider text-purple-400 mb-1">Proxima Actuacion</p>
                  <p className="text-sm text-campaign-text dark:text-white">{selected.proxima_actuacion}</p>
                  {selected.fecha_proxima_actuacion && (
                    <p className="text-xs text-slate-500 mt-1 flex items-center gap-1"><Calendar size={10} />{fmtDate(selected.fecha_proxima_actuacion)}</p>
                  )}
                </div>
              )}
              {selected.descripcion && (
                <div className="bg-gray-50 dark:bg-[#162036] rounded-xl p-4">
                  <p className="text-[9px] font-black uppercase tracking-wider text-slate-500 mb-2">Descripcion</p>
                  <p className="text-sm text-campaign-text dark:text-white leading-relaxed">{selected.descripcion}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
