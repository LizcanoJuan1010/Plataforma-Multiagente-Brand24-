"use client";

import { useEffect, useState, useMemo } from "react";
import {
  FileText, Search, ChevronLeft, ChevronRight, CheckCircle2, XCircle,
  Clock, Filter, Send,
} from "lucide-react";

/* ─── Types ─── */

interface LegalCommunication {
  id: string;
  tipo: string;
  titulo: string;
  estado: string;
  fecha_creacion: string;
  destinatario?: string;
  contenido?: string;
  abogado_revisor?: string;
  fecha_aprobacion?: string;
}

/* ─── Config ─── */

const COMM_TYPES = ["all", "derecho_peticion", "tutela", "denuncia_penal", "queja_disciplinaria", "demanda_electoral"] as const;
const COMM_STATES = ["all", "borrador_ia", "pendiente_revision", "aprobado", "rechazado"] as const;

const TYPE_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  derecho_peticion:    { label: "D. Peticion",    color: "text-blue-400",   bg: "bg-blue-500/10" },
  tutela:              { label: "Tutela",          color: "text-red-400",    bg: "bg-red-500/10" },
  denuncia_penal:      { label: "Denuncia Penal",  color: "text-rose-400",   bg: "bg-rose-500/10" },
  queja_disciplinaria: { label: "Queja Disc.",     color: "text-amber-400",  bg: "bg-amber-500/10" },
  demanda_electoral:   { label: "Dem. Electoral",   color: "text-purple-400", bg: "bg-purple-500/10" },
};

const STATE_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  borrador_ia:         { label: "Borrador IA",      color: "text-slate-400",  bg: "bg-slate-500/10" },
  pendiente_revision:  { label: "Pend. Revision",   color: "text-amber-400",  bg: "bg-amber-500/10" },
  aprobado:            { label: "Aprobado",          color: "text-emerald-400", bg: "bg-emerald-500/10" },
  rechazado:           { label: "Rechazado",         color: "text-red-400",    bg: "bg-red-500/10" },
};

const PER_PAGE = [10, 25, 50];
const PALOMA_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

/* ─── Component ─── */

export default function ComunicacionesPage() {
  const [comms, setComms] = useState<LegalCommunication[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<string>("all");
  const [filterState, setFilterState] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [perPage, setPerPage] = useState(25);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<LegalCommunication | null>(null);

  useEffect(() => {
    fetch(`${PALOMA_URL}/api/legal/communications?limit=200`)
      .then(r => r.json())
      .then(data => { if (Array.isArray(data)) setComms(data); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    let result = comms;
    if (filterType !== "all") result = result.filter(c => c.tipo === filterType);
    if (filterState !== "all") result = result.filter(c => c.estado === filterState);
    if (search) {
      const q = search.toLowerCase();
      result = result.filter(c =>
        c.titulo?.toLowerCase().includes(q) || c.destinatario?.toLowerCase().includes(q)
      );
    }
    return result;
  }, [comms, filterType, filterState, search]);

  const totalPages = Math.ceil(filtered.length / perPage);
  const paginated = filtered.slice(page * perPage, (page + 1) * perPage);

  async function handleAction(id: string, action: "approve" | "reject") {
    try {
      await fetch(`${PALOMA_URL}/api/legal/communications/${id}/${action}`, { method: "POST" });
      setComms(prev => prev.map(c => c.id === id ? { ...c, estado: action === "approve" ? "aprobado" : "rechazado" } : c));
    } catch { /* ignore */ }
  }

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
          <FileText size={20} className="text-purple-400" />
          Comunicaciones Juridicas
        </h1>
        <p className="text-xs text-campaign-text-sec dark:text-slate-400 mt-1">
          Derechos de peticion, tutelas, denuncias y demas comunicaciones generadas por IA
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Total", value: comms.length, color: "text-white" },
          { label: "Pendientes", value: comms.filter(c => c.estado === "borrador_ia" || c.estado === "pendiente_revision").length, color: "text-amber-400" },
          { label: "Aprobadas", value: comms.filter(c => c.estado === "aprobado").length, color: "text-emerald-400" },
          { label: "Rechazadas", value: comms.filter(c => c.estado === "rechazado").length, color: "text-red-400" },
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
            placeholder="Buscar comunicaciones..."
            className="w-full bg-gray-50 dark:bg-[#0c1425] rounded-lg pl-9 pr-3 py-2 text-xs text-campaign-text dark:text-white border border-gray-100 dark:border-[#1e3054] outline-none focus:ring-1 focus:ring-purple-500" />
        </div>
        <select value={filterType} onChange={e => { setFilterType(e.target.value); setPage(0); }}
          className="bg-gray-50 dark:bg-[#0c1425] rounded-lg px-3 py-2 text-[10px] text-slate-500 border border-gray-100 dark:border-[#1e3054] outline-none font-bold uppercase">
          {COMM_TYPES.map(t => (
            <option key={t} value={t}>{t === "all" ? "Todos los tipos" : TYPE_CONFIG[t]?.label || t}</option>
          ))}
        </select>
        <select value={filterState} onChange={e => { setFilterState(e.target.value); setPage(0); }}
          className="bg-gray-50 dark:bg-[#0c1425] rounded-lg px-3 py-2 text-[10px] text-slate-500 border border-gray-100 dark:border-[#1e3054] outline-none font-bold uppercase">
          {COMM_STATES.map(s => (
            <option key={s} value={s}>{s === "all" ? "Todos los estados" : STATE_CONFIG[s]?.label || s}</option>
          ))}
        </select>
        <select value={perPage} onChange={e => { setPerPage(Number(e.target.value)); setPage(0); }}
          className="bg-gray-50 dark:bg-[#0c1425] rounded-lg px-2 py-2 text-[10px] text-slate-500 border border-gray-100 dark:border-[#1e3054] outline-none">
          {PER_PAGE.map(n => <option key={n} value={n}>{n} por pag.</option>)}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-100 dark:border-[#1e3054] overflow-hidden">
        <div className="grid grid-cols-12 gap-2 px-4 py-2.5 border-b border-gray-100 dark:border-[#1e3054] text-[10px] font-black uppercase tracking-wider text-slate-500">
          <div className="col-span-2">Tipo</div>
          <div className="col-span-4">Titulo</div>
          <div className="col-span-2">Estado</div>
          <div className="col-span-2">Fecha</div>
          <div className="col-span-2 text-right">Acciones</div>
        </div>

        <div className="divide-y divide-gray-50 dark:divide-[#1e3054]/50">
          {paginated.length === 0 ? (
            <div className="p-8 text-center">
              <FileText size={28} className="text-slate-600 mx-auto mb-2" />
              <p className="text-sm text-slate-500">Sin comunicaciones para estos filtros</p>
            </div>
          ) : paginated.map((comm, i) => {
            const typeConf = TYPE_CONFIG[comm.tipo] || { label: comm.tipo, color: "text-slate-400", bg: "bg-slate-500/10" };
            const stateConf = STATE_CONFIG[comm.estado] || { label: comm.estado, color: "text-slate-400", bg: "bg-slate-500/10" };
            const isPending = comm.estado === "borrador_ia" || comm.estado === "pendiente_revision";
            return (
              <div key={`${comm.id}-${i}`} className="grid grid-cols-12 gap-2 px-4 py-3 items-center hover:bg-gray-50 dark:hover:bg-[#1c2a47] transition">
                <div className="col-span-2">
                  <span className={`${typeConf.bg} ${typeConf.color} px-2 py-0.5 rounded-full text-[9px] font-black`}>{typeConf.label}</span>
                </div>
                <div className="col-span-4">
                  <button onClick={() => setSelected(comm)} className="text-left">
                    <p className="text-xs font-bold text-campaign-text dark:text-white truncate hover:underline">{comm.titulo || "Sin titulo"}</p>
                    {comm.destinatario && <p className="text-[9px] text-slate-500 truncate">{comm.destinatario}</p>}
                  </button>
                </div>
                <div className="col-span-2">
                  <span className={`${stateConf.bg} ${stateConf.color} px-2 py-0.5 rounded-full text-[9px] font-black`}>{stateConf.label}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-[10px] text-slate-500 flex items-center gap-1"><Clock size={9} />{fmtDate(comm.fecha_creacion)}</span>
                </div>
                <div className="col-span-2 flex items-center justify-end gap-1">
                  {isPending && (
                    <>
                      <button onClick={() => handleAction(comm.id, "approve")} title="Aprobar"
                        className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 transition">
                        <CheckCircle2 size={12} />
                      </button>
                      <button onClick={() => handleAction(comm.id, "reject")} title="Rechazar"
                        className="p-1.5 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 transition">
                        <XCircle size={12} />
                      </button>
                    </>
                  )}
                  {comm.estado === "aprobado" && (
                    <span className="text-[9px] text-emerald-400 font-bold flex items-center gap-1"><CheckCircle2 size={10} />OK</span>
                  )}
                  {comm.estado === "rechazado" && (
                    <span className="text-[9px] text-red-400 font-bold flex items-center gap-1"><XCircle size={10} />No</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100 dark:border-[#1e3054]">
          <span className="text-[10px] text-slate-500">
            {filtered.length} comunicaciones · Pagina {page + 1} de {Math.max(1, totalPages)}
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
      </div>

      {/* Detail Modal */}
      {selected && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-start justify-center pt-10 px-4 overflow-y-auto" onClick={() => setSelected(null)}>
          <div className="bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-200 dark:border-[#1e3054] w-full max-w-2xl shadow-2xl mb-10" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-gray-100 dark:border-[#1e3054] flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  {(() => {
                    const tc = TYPE_CONFIG[selected.tipo] || { label: selected.tipo, color: "text-slate-400", bg: "bg-slate-500/10" };
                    return <span className={`${tc.bg} ${tc.color} px-2 py-0.5 rounded-full text-[10px] font-black`}>{tc.label}</span>;
                  })()}
                  {(() => {
                    const sc = STATE_CONFIG[selected.estado] || { label: selected.estado, color: "text-slate-400", bg: "bg-slate-500/10" };
                    return <span className={`${sc.bg} ${sc.color} px-2 py-0.5 rounded-full text-[10px] font-black`}>{sc.label}</span>;
                  })()}
                </div>
                <h2 className="text-base font-black text-campaign-text dark:text-white leading-snug">{selected.titulo || "Sin titulo"}</h2>
                {selected.destinatario && <p className="text-xs text-slate-400 mt-1">Para: {selected.destinatario}</p>}
                <p className="text-[10px] text-slate-500 mt-1">{fmtDate(selected.fecha_creacion)}</p>
              </div>
              <button onClick={() => setSelected(null)} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800">
                <XCircle size={16} className="text-slate-400" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {selected.contenido && (
                <div className="bg-gray-50 dark:bg-[#162036] rounded-xl p-4">
                  <h4 className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-2">Contenido</h4>
                  <p className="text-sm text-campaign-text dark:text-white leading-relaxed whitespace-pre-wrap">{selected.contenido}</p>
                </div>
              )}
              {selected.abogado_revisor && (
                <p className="text-xs text-slate-400">Revisado por: <strong className="text-white">{selected.abogado_revisor}</strong></p>
              )}
              {(selected.estado === "borrador_ia" || selected.estado === "pendiente_revision") && (
                <div className="flex items-center gap-3 pt-2">
                  <button onClick={() => { handleAction(selected.id, "approve"); setSelected(null); }}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/10 text-emerald-400 text-xs font-bold hover:bg-emerald-500/20 transition">
                    <CheckCircle2 size={14} /> Aprobar Comunicacion
                  </button>
                  <button onClick={() => { handleAction(selected.id, "reject"); setSelected(null); }}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-red-500/10 text-red-400 text-xs font-bold hover:bg-red-500/20 transition">
                    <XCircle size={14} /> Rechazar
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
