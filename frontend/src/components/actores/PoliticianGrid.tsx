"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import {
  ArrowLeft, Search, MapPin, TrendingUp, X,
  ChevronLeft, ChevronRight, CheckCircle, XCircle,
} from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { NormalizedPoliticalRecord } from "@/lib/dataMapper";
import { IAProfile } from "@/types/profiler";
import { AnimatedCard } from "@/components/motion/AnimatedCard";

const ITEMS_PER_PAGE = 20;

interface PoliticianGridProps {
  moduleLabel: string;
  records: NormalizedPoliticalRecord[];
  profiles: Record<string, IAProfile>;
  onBack: () => void;
  onSelect: (record: NormalizedPoliticalRecord) => void;
}

function getScoreColor(score: number): string {
  if (score <= 30) return "bg-red-500";
  if (score <= 60) return "bg-yellow-500";
  return "bg-green-500";
}

export function PoliticianGrid({ moduleLabel, records, profiles, onBack, onSelect }: PoliticianGridProps) {
  const prefersReduced = useReducedMotion();
  const [searchQuery, setSearchQuery] = useState("");
  const [partyFilter, setPartyFilter] = useState("Todos");
  const [departmentFilter, setDepartmentFilter] = useState("Todos");
  const [page, setPage] = useState(1);

  // Extract unique values for filters
  const parties = useMemo(() => {
    const set = new Set(records.map(r => r.party).filter(Boolean));
    return ["Todos", ...Array.from(set).sort()];
  }, [records]);

  const departments = useMemo(() => {
    const set = new Set(records.map(r => r.department).filter(Boolean));
    return ["Todos", ...Array.from(set).sort()];
  }, [records]);

  // Filter records
  const filteredRecords = useMemo(() => {
    let result = records;

    if (partyFilter !== "Todos") {
      result = result.filter(r => r.party === partyFilter);
    }
    if (departmentFilter !== "Todos") {
      result = result.filter(r => r.department === departmentFilter);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      result = result.filter(r => {
        const text = `${r.name} ${r.department} ${r.party}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        return text.includes(q);
      });
    }

    // Sort by votes descending
    return [...result].sort((a, b) => b.numericVotes - a.numericVotes);
  }, [records, partyFilter, departmentFilter, searchQuery]);

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / ITEMS_PER_PAGE));
  const paginatedRecords = useMemo(() => {
    const start = (page - 1) * ITEMS_PER_PAGE;
    return filteredRecords.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredRecords, page]);

  // Reset page on filter change
  useEffect(() => { setPage(1); }, [searchQuery, partyFilter, departmentFilter]);

  const isImage = (url: string) => url && url.length > 5 && url.includes("http");

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, x: 30 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -30 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button
            onClick={onBack}
            className="w-12 h-12 rounded-2xl bg-white dark:bg-[#162036] border border-gray-200 dark:border-[#1e3054] flex items-center justify-center text-campaign-text-sec hover:text-campaign-primary dark:hover:text-[#4A7AE5] hover:border-campaign-primary dark:hover:border-[#4A7AE5] transition-all shadow-sm hover:shadow-md active:scale-95"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h2 className="text-3xl font-black text-campaign-dark dark:text-[#f1f5f9] tracking-tight capitalize">
              {moduleLabel}
            </h2>
            <p className="text-sm text-campaign-text-sec font-medium">
              {filteredRecords.length.toLocaleString()} actores
              {filteredRecords.length !== records.length && ` de ${records.length.toLocaleString()}`}
            </p>
          </div>
        </div>
      </div>

      {/* Search + Filters */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-campaign-text-sec/40" />
          <input
            type="text"
            placeholder="Buscar por nombre, departamento o partido..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full pl-11 pr-10 py-3.5 bg-white dark:bg-[#162036] rounded-2xl border border-gray-200 dark:border-[#1e3054] text-sm font-medium text-campaign-dark dark:text-slate-200 placeholder:text-campaign-text-sec/40 focus:outline-none focus:ring-2 focus:ring-campaign-primary/20 dark:focus:ring-[#4A7AE5]/20 focus:border-campaign-primary dark:focus:border-[#4A7AE5] shadow-sm transition-all"
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery("")} className="absolute right-4 top-1/2 -translate-y-1/2 text-campaign-text-sec/40 hover:text-campaign-text-sec transition-colors">
              <X size={16} />
            </button>
          )}
        </div>
        <select
          value={departmentFilter}
          onChange={e => setDepartmentFilter(e.target.value)}
          className="px-4 py-3.5 bg-white dark:bg-[#162036] rounded-2xl border border-gray-200 dark:border-[#1e3054] text-sm font-bold text-campaign-dark dark:text-slate-200 shadow-sm focus:outline-none focus:ring-2 focus:ring-campaign-primary/20 cursor-pointer"
        >
          {departments.map(d => <option key={d} value={d}>{d === "Todos" ? "Departamento" : d}</option>)}
        </select>
        <select
          value={partyFilter}
          onChange={e => setPartyFilter(e.target.value)}
          className="px-4 py-3.5 bg-white dark:bg-[#162036] rounded-2xl border border-gray-200 dark:border-[#1e3054] text-sm font-bold text-campaign-dark dark:text-slate-200 shadow-sm focus:outline-none focus:ring-2 focus:ring-campaign-primary/20 cursor-pointer"
        >
          {parties.map(p => <option key={p} value={p}>{p === "Todos" ? "Partido" : p}</option>)}
        </select>
      </div>

      {/* Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {paginatedRecords.map((record, idx) => {
          const profile = profiles[record.record_id];
          const reviewSnippet = record.review
            ? record.review.length > 80
              ? record.review.slice(0, 80) + "..."
              : record.review
            : null;

          return (
            <AnimatedCard key={record.record_id} index={idx}>
              <button
                onClick={() => onSelect(record)}
                className="w-full text-left bg-white dark:bg-[#162036] border border-gray-100 dark:border-[#1e3054] rounded-[32px] p-6 hover:border-campaign-primary/30 dark:hover:border-[#4A7AE5]/40 hover:shadow-[0_25px_50px_rgba(0,0,0,0.08)] transition-all duration-500 group flex flex-col relative overflow-hidden min-h-[380px]"
              >
                {/* Decorative dot pattern */}
                <div className="absolute inset-x-0 bottom-0 h-1/3 opacity-[0.03] pointer-events-none bg-[radial-gradient(circle,_currentColor_1px,_transparent_1px)] bg-[length:12px_12px]" />

                {/* Top: Status + Party */}
                <div className="flex items-center justify-between mb-5 relative z-10">
                  <span className={`text-[10px] font-black uppercase px-3 py-1.5 rounded-full tracking-widest border shadow-sm ${
                    record.status === "Electo" ? "bg-green-100 dark:bg-[#22C55E20] text-green-700 dark:text-[#4ADE80] border-green-200 dark:border-[#22C55E40]" :
                    record.status === "Actual" ? "bg-campaign-primary dark:bg-[#4A7AE5] text-white border-campaign-primary/20" :
                    "bg-gray-100 dark:bg-[#1c2a47] text-gray-500 dark:text-slate-400 border-gray-100 dark:border-[#1e3054]"
                  }`}>
                    {record.status}
                  </span>
                  <p className="text-[10px] text-campaign-text-sec font-black tracking-widest uppercase truncate max-w-[120px]" title={record.party || "SIN PARTIDO"}>
                    {record.party || "SIN PARTIDO"}
                  </p>
                </div>

                {/* Photo + Name */}
                <div className="flex flex-col items-center text-center mb-5 relative z-10 flex-1">
                  <div className="w-20 h-20 rounded-[26px] bg-white dark:bg-[#0f1729] flex items-center justify-center font-black text-campaign-primary dark:text-[#4A7AE5] text-2xl shadow-xl border border-gray-100 dark:border-[#1e3054] overflow-hidden mb-4 group-hover:scale-110 transition-transform duration-500 ease-out ring-4 ring-gray-50 dark:ring-[#0f1729]">
                    {isImage(record.photoUrl) ? (
                      <img src={record.photoUrl} alt={record.name} className="w-full h-full object-cover" loading="lazy" />
                    ) : (
                      record.name.split(" ").filter(Boolean).map(n => n[0]).slice(0, 2).join("").toUpperCase()
                    )}
                  </div>

                  <h3 className="text-lg font-black text-campaign-dark dark:text-[#f1f5f9] leading-tight group-hover:text-campaign-primary dark:group-hover:text-[#4A7AE5] transition-colors mb-1.5 line-clamp-2" title={record.name}>
                    {record.name}
                  </h3>

                  <p className="text-xs text-campaign-text-sec font-medium flex items-center gap-1">
                    <MapPin size={11} />
                    {record.department}
                  </p>

                  {/* Review Snippet */}
                  {reviewSnippet && (
                    <p className="text-[11px] text-campaign-text-sec/60 mt-3 leading-relaxed italic line-clamp-2 px-2">
                      &ldquo;{reviewSnippet}&rdquo;
                    </p>
                  )}
                </div>

                {/* Bottom: Votes + Score */}
                <div className="flex items-center gap-3 relative z-10">
                  {/* Votes */}
                  <div className="flex-1 bg-campaign-primary/5 dark:bg-[#4A7AE5]/10 p-3 rounded-2xl border border-campaign-primary/10 dark:border-[#4A7AE5]/20">
                    <p className="text-[9px] font-black text-campaign-primary/60 dark:text-[#4A7AE5]/70 uppercase tracking-widest mb-0.5">Votos</p>
                    <p className="text-base font-black text-campaign-primary dark:text-[#4A7AE5] tabular-nums tracking-tighter">{record.votes}</p>
                  </div>

                  {/* Score IA */}
                  <div className="flex-1 bg-white dark:bg-[#1c2a47] p-3 rounded-2xl border border-gray-100 dark:border-[#1e3054] shadow-sm">
                    <p className="text-[9px] font-black text-campaign-text-sec/50 uppercase tracking-widest mb-0.5">Score IA</p>
                    {profile ? (
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 bg-gray-100 dark:bg-[#0f1729] rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-700 ${getScoreColor(profile.score_influencia)}`}
                            style={{ width: `${profile.score_influencia}%` }}
                          />
                        </div>
                        <span className="text-xs font-black tabular-nums text-campaign-text-sec">{profile.score_influencia}</span>
                      </div>
                    ) : (
                      <p className="text-xs text-campaign-text-sec/30 font-bold">Sin analisis</p>
                    )}
                  </div>
                </div>

                {/* Viability badge (if profile exists) */}
                {profile && (
                  <div className="mt-3 flex justify-center relative z-10">
                    {profile.viabilidad_contacto ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase text-green-600 dark:text-[#4ADE80] bg-green-500/10 px-3 py-1 rounded-full border border-green-500/20">
                        <CheckCircle size={10} /> Contacto Viable
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase text-red-500 bg-red-500/10 px-3 py-1 rounded-full border border-red-500/20">
                        <XCircle size={10} /> No Viable
                      </span>
                    )}
                  </div>
                )}
              </button>
            </AnimatedCard>
          );
        })}
      </div>

      {/* Empty state */}
      {paginatedRecords.length === 0 && (
        <div className="py-20 text-center">
          <div className="w-20 h-20 bg-gray-50 dark:bg-[#162036] rounded-full flex items-center justify-center mx-auto mb-4 border border-gray-100 dark:border-[#1e3054]">
            <Search size={32} className="text-gray-300 dark:text-slate-600" />
          </div>
          <p className="text-campaign-text-sec/50 font-bold uppercase tracking-widest text-xs">
            No hay actores que coincidan con los filtros
          </p>
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            onClick={() => setPage(p => Math.max(1, p - 1))}
            disabled={page === 1}
            className="p-3 rounded-xl bg-white dark:bg-[#162036] border border-gray-200 dark:border-[#1e3054] text-campaign-text-sec hover:text-campaign-primary dark:hover:text-[#4A7AE5] disabled:opacity-30 transition-all shadow-sm hover:shadow-md"
          >
            <ChevronLeft size={18} />
          </button>
          <span className="text-sm font-bold text-campaign-text-sec px-4 tabular-nums">
            Pagina {page} de {totalPages}
          </span>
          <button
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="p-3 rounded-xl bg-white dark:bg-[#162036] border border-gray-200 dark:border-[#1e3054] text-campaign-text-sec hover:text-campaign-primary dark:hover:text-[#4A7AE5] disabled:opacity-30 transition-all shadow-sm hover:shadow-md"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      )}
    </motion.div>
  );
}
