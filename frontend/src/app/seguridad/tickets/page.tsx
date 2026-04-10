"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { apiUrl } from "@/lib/apiBase";
import {
  Bug,
  Search,
  Filter,
  Clock,
  AlertTriangle,
  ChevronRight,
  RefreshCw,
  BarChart3,
  ExternalLink,
  User,
  X,
} from "lucide-react";

interface Ticket {
  id: string;
  title: string;
  description: string;
  severity: string;
  urgency: string;
  status: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  current_route: string;
  comments: { id: string }[];
  environment: Record<string, string>;
}

const STATUS_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  abierto: { label: "Abierto", color: "text-blue-400", bg: "bg-blue-400/10 border-blue-400/30" },
  en_revision: { label: "En Revision", color: "text-purple-400", bg: "bg-purple-400/10 border-purple-400/30" },
  en_proceso: { label: "En Proceso", color: "text-amber-400", bg: "bg-amber-400/10 border-amber-400/30" },
  resuelto: { label: "Resuelto", color: "text-emerald-400", bg: "bg-emerald-400/10 border-emerald-400/30" },
  cerrado: { label: "Cerrado", color: "text-slate-400", bg: "bg-slate-400/10 border-slate-400/30" },
};

const SEVERITY_LABELS: Record<string, { label: string; color: string; dot: string }> = {
  baja: { label: "Baja", color: "text-green-400", dot: "bg-green-400" },
  media: { label: "Media", color: "text-yellow-400", dot: "bg-yellow-400" },
  alta: { label: "Alta", color: "text-orange-400", dot: "bg-orange-400" },
  critica: { label: "Critica", color: "text-red-400", dot: "bg-red-400" },
};

const URGENCY_LABELS: Record<string, { label: string; color: string }> = {
  baja: { label: "Baja", color: "text-emerald-400" },
  media: { label: "Media", color: "text-amber-400" },
  alta: { label: "Alta", color: "text-red-400" },
};

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function TicketsPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<Record<string, any>>({});

  // Filters
  const [filterStatus, setFilterStatus] = useState("");
  const [filterSeverity, setFilterSeverity] = useState("");
  const [filterSearch, setFilterSearch] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterStatus) params.set("status", filterStatus);
      if (filterSeverity) params.set("severity", filterSeverity);
      if (filterSearch) params.set("created_by", filterSearch);
      params.set("limit", "100");

      const res = await fetch(apiUrl(`/api/tickets?${params}`));
      const data = await res.json();
      setTickets(data.tickets || []);
      setTotal(data.total || 0);
    } catch (err) {
      console.error("Error fetching tickets:", err);
    } finally {
      setLoading(false);
    }
  }, [filterStatus, filterSeverity, filterSearch]);

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch(apiUrl("/api/tickets/stats"));
      const data = await res.json();
      setStats(data);
    } catch {}
  }, []);

  useEffect(() => {
    fetchTickets();
    fetchStats();
  }, [fetchTickets, fetchStats]);

  const activeFilters = [filterStatus, filterSeverity, filterSearch].filter(Boolean).length;

  return (
    <div className="space-y-6 pb-12 font-sans px-4">
      {/* Header */}
      <div>
        <div className="flex items-center space-x-3 mb-2">
          <div className="p-2 bg-rose-500/10 dark:bg-rose-500/15 text-rose-500 rounded-lg">
            <Bug size={20} />
          </div>
          <span className="text-[10px] font-black uppercase tracking-[0.3em] text-rose-500">
            Soporte
          </span>
        </div>
        <h1 className="text-4xl font-black text-campaign-dark dark:text-[#f1f5f9] tracking-tight">
          Tickets de Soporte
        </h1>
        <p className="text-sm text-campaign-text-sec mt-2 font-medium">
          Historial de reportes de fallos y seguimiento de incidencias.
        </p>
      </div>

      {/* Stats Cards */}
      {stats.total !== undefined && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="bg-white/80 dark:bg-[#162036] rounded-2xl p-4 border border-gray-100 dark:border-[#1e3054]">
            <div className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec mb-1">Total</div>
            <div className="text-2xl font-black text-campaign-dark dark:text-white">{stats.total}</div>
          </div>
          {Object.entries(STATUS_LABELS).slice(0, 4).map(([key, val]) => (
            <div key={key} className="bg-white/80 dark:bg-[#162036] rounded-2xl p-4 border border-gray-100 dark:border-[#1e3054]">
              <div className={`text-[10px] font-black uppercase tracking-wider ${val.color} mb-1`}>{val.label}</div>
              <div className="text-2xl font-black text-campaign-dark dark:text-white">
                {stats.by_status?.[key] || 0}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all ${
              showFilters || activeFilters > 0
                ? "border-rose-500/30 text-rose-400 bg-rose-500/10"
                : "border-[#1e3054] text-campaign-text-sec hover:text-white hover:border-[#2C3B55] dark:text-[#7B8CA6]"
            }`}
          >
            <Filter size={14} />
            Filtros{activeFilters > 0 && ` (${activeFilters})`}
          </button>
          {activeFilters > 0 && (
            <button
              onClick={() => { setFilterStatus(""); setFilterSeverity(""); setFilterSearch(""); }}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-[10px] font-bold text-[#7B8CA6] hover:text-white transition"
            >
              <X size={12} /> Limpiar
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-campaign-text-sec dark:text-[#7B8CA6] font-medium">
            {total} ticket{total !== 1 ? "s" : ""}
          </span>
          <button
            onClick={() => { fetchTickets(); fetchStats(); }}
            className="p-2 rounded-lg hover:bg-white/10 transition text-campaign-text-sec dark:text-[#7B8CA6]"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {/* Filters Panel */}
      {showFilters && (
        <div className="bg-white/80 dark:bg-[#162036] rounded-2xl p-4 border border-gray-100 dark:border-[#1e3054] space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Status Filter */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec dark:text-[#7B8CA6]">Estado</label>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="w-full bg-campaign-bg dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] rounded-xl px-3 py-2 text-xs text-campaign-dark dark:text-[#E1E7EF] outline-none"
              >
                <option value="">Todos</option>
                {Object.entries(STATUS_LABELS).map(([key, val]) => (
                  <option key={key} value={key}>{val.label}</option>
                ))}
              </select>
            </div>

            {/* Severity Filter */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec dark:text-[#7B8CA6]">Severidad</label>
              <select
                value={filterSeverity}
                onChange={(e) => setFilterSeverity(e.target.value)}
                className="w-full bg-campaign-bg dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] rounded-xl px-3 py-2 text-xs text-campaign-dark dark:text-[#E1E7EF] outline-none"
              >
                <option value="">Todas</option>
                {Object.entries(SEVERITY_LABELS).map(([key, val]) => (
                  <option key={key} value={key}>{val.label}</option>
                ))}
              </select>
            </div>

            {/* Search by user */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec dark:text-[#7B8CA6]">Buscar usuario</label>
              <div className="relative">
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-campaign-text-sec dark:text-[#7B8CA6]" />
                <input
                  type="text"
                  value={filterSearch}
                  onChange={(e) => setFilterSearch(e.target.value)}
                  placeholder="Nombre o email..."
                  className="w-full bg-campaign-bg dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] rounded-xl pl-8 pr-3 py-2 text-xs text-campaign-dark dark:text-[#E1E7EF] placeholder-campaign-text-sec/50 dark:placeholder-[#7B8CA6]/40 outline-none"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tickets List */}
      <div className="bg-white/80 dark:bg-[#162036] rounded-[24px] shadow-sm border border-gray-100 dark:border-[#1e3054] overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="flex items-center gap-3 text-campaign-text-sec dark:text-[#7B8CA6]">
              <RefreshCw size={18} className="animate-spin" />
              <span className="text-sm font-medium">Cargando tickets...</span>
            </div>
          </div>
        ) : tickets.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-14 h-14 rounded-2xl bg-rose-500/10 flex items-center justify-center mb-4">
              <Bug size={24} className="text-rose-400" />
            </div>
            <p className="text-sm font-bold text-campaign-dark dark:text-white mb-1">No hay tickets</p>
            <p className="text-xs text-campaign-text-sec dark:text-[#7B8CA6]">
              Aun no se han reportado fallos. Usa el boton <Bug size={10} className="inline" /> para reportar.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-50 dark:divide-[#1e3054]">
            {tickets.map((ticket) => {
              const statusInfo = STATUS_LABELS[ticket.status] || STATUS_LABELS.abierto;
              const severityInfo = SEVERITY_LABELS[ticket.severity] || SEVERITY_LABELS.media;
              const urgencyInfo = URGENCY_LABELS[ticket.urgency] || URGENCY_LABELS.media;

              return (
                <Link
                  key={ticket.id}
                  href={`/seguridad/tickets/${ticket.id}`}
                  className="flex items-center gap-4 px-6 py-4 hover:bg-gray-50/50 dark:hover:bg-[#1c2a47] transition-colors group"
                >
                  {/* Severity dot */}
                  <div className="flex-shrink-0">
                    <div className={`w-2.5 h-2.5 rounded-full ${severityInfo.dot} shadow-[0_0_8px] shadow-current`} />
                  </div>

                  {/* Main info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm font-bold text-campaign-dark dark:text-white truncate">
                        {ticket.title}
                      </span>
                      <span className="text-[9px] text-campaign-text-sec dark:text-[#7B8CA6] font-mono flex-shrink-0">
                        #{ticket.id}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-[10px] text-campaign-text-sec dark:text-[#7B8CA6]">
                      <span className="flex items-center gap-1">
                        <User size={10} />
                        {ticket.created_by}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock size={10} />
                        {formatDate(ticket.created_at)}
                      </span>
                      {ticket.current_route && (
                        <span className="flex items-center gap-1">
                          <ExternalLink size={10} />
                          {ticket.current_route}
                        </span>
                      )}
                      {ticket.comments?.length > 0 && (
                        <span className="flex items-center gap-1">
                          <BarChart3 size={10} />
                          {ticket.comments.length} comentario{ticket.comments.length !== 1 ? "s" : ""}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Badges */}
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className={`px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-wider border ${statusInfo.bg} ${statusInfo.color}`}>
                      {statusInfo.label}
                    </span>
                    <span className={`text-[9px] font-bold ${severityInfo.color}`}>
                      {severityInfo.label}
                    </span>
                  </div>

                  <ChevronRight size={14} className="text-campaign-text-sec dark:text-[#7B8CA6] opacity-0 group-hover:opacity-100 transition flex-shrink-0" />
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
