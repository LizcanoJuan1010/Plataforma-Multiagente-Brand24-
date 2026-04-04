"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Search, X, Filter } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

interface DashboardFiltersProps {
  uniqueParties: string[];
  uniqueDeptos: string[];
  viewMode: string;
}

export function DashboardFilters({ uniqueParties, uniqueDeptos, viewMode }: DashboardFiltersProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [q, setQ] = useState(searchParams.get("q") || "");
  const [depto, setDepto] = useState(searchParams.get("departamento") || "");
  const [partido, setPartido] = useState(searchParams.get("partido") || "");
  const [status, setStatus] = useState(searchParams.get("status") || "");
  const [sort, setSort] = useState(searchParams.get("sort") || "desc");

  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    setQ(searchParams.get("q") || "");
    setDepto(searchParams.get("departamento") || "");
    setPartido(searchParams.get("partido") || "");
    setStatus(searchParams.get("status") || "");
    setSort(searchParams.get("sort") || "desc");
  }, [searchParams]);

  const applyFilters = useCallback((overrides?: Record<string, string>) => {
    const params = new URLSearchParams(searchParams.toString());
    const vals = { q, departamento: depto, partido, status, sort, ...overrides };

    if (vals.q) params.set("q", vals.q); else params.delete("q");
    if (vals.departamento) params.set("departamento", vals.departamento); else params.delete("departamento");
    if (vals.partido) params.set("partido", vals.partido); else params.delete("partido");
    if (vals.status) params.set("status", vals.status); else params.delete("status");
    if (vals.sort && vals.sort !== "desc") params.set("sort", vals.sort); else params.delete("sort");

    params.set("page", "1");
    router.push(`?${params.toString()}`);
  }, [searchParams, q, depto, partido, status, sort, router]);

  const handleSelectChange = useCallback((key: string, value: string, setter: (v: string) => void) => {
    setter(value);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => applyFilters({ [key]: value }), 80);
  }, [applyFilters]);

  const handleClear = () => {
    const params = new URLSearchParams();
    if (viewMode !== 'cards') params.set("view", viewMode);
    router.push(`?${params.toString()}`);
  };

  const statusOptions = ["Electo", "No Electo", "Actual"];

  return (
    <div className="p-5 border-b border-gray-100/50 dark:border-[#1e3054] bg-white/60 dark:bg-[#0f1729] flex flex-wrap gap-4 items-center">

      <div className="relative flex-1 min-w-0 w-full sm:min-w-[200px]">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && applyFilters()}
          placeholder="Buscar por nombre..."
          className="w-full pl-11 pr-4 py-3 bg-white/70 dark:bg-[#162036] border-0 ring-1 ring-gray-200 dark:ring-[#1e3054] rounded-xl text-sm font-semibold focus:ring-2 focus:ring-campaign-primary/50 dark:focus:ring-[#4A7AE5]/50 transition-all outline-none text-campaign-text dark:text-foreground dark:placeholder:text-slate-500"
        />
      </div>

      <select
        value={depto}
        onChange={(e) => handleSelectChange("departamento", e.target.value, setDepto)}
        className="text-sm font-bold border-0 ring-1 ring-gray-200 dark:ring-[#1e3054] rounded-xl px-4 py-3 bg-white/70 dark:bg-[#162036] text-campaign-text dark:text-foreground focus:ring-2 focus:ring-campaign-primary/50 dark:focus:ring-[#4A7AE5]/50 outline-none w-full sm:w-48 shadow-sm cursor-pointer transition-all appearance-none"
      >
        <option value="">Departamento</option>
        {uniqueDeptos.map(d => <option key={d} value={d}>{d}</option>)}
      </select>

      <select
        value={partido}
        onChange={(e) => handleSelectChange("partido", e.target.value, setPartido)}
        className="text-sm font-bold border-0 ring-1 ring-gray-200 dark:ring-[#1e3054] rounded-xl px-4 py-3 bg-white/70 dark:bg-[#162036] text-campaign-text dark:text-foreground focus:ring-2 focus:ring-campaign-primary/50 dark:focus:ring-[#4A7AE5]/50 outline-none w-full sm:w-48 shadow-sm cursor-pointer transition-all appearance-none"
      >
        <option value="">Partido</option>
        {uniqueParties.map(p => <option key={p} value={p}>{p}</option>)}
      </select>

      <select
        value={status}
        onChange={(e) => handleSelectChange("status", e.target.value, setStatus)}
        className="text-sm font-bold border-0 ring-1 ring-gray-200 dark:ring-[#1e3054] rounded-xl px-4 py-3 bg-white/70 dark:bg-[#162036] text-campaign-text dark:text-foreground focus:ring-2 focus:ring-campaign-primary/50 dark:focus:ring-[#4A7AE5]/50 outline-none w-full sm:w-40 shadow-sm cursor-pointer transition-all appearance-none"
      >
        <option value="">Estatus</option>
        {statusOptions.map(s => <option key={s} value={s}>{s}</option>)}
      </select>

      <select
        value={sort}
        onChange={(e) => handleSelectChange("sort", e.target.value, setSort)}
        className="text-sm font-bold border-0 ring-1 ring-gray-200 dark:ring-[#1e3054] rounded-xl px-4 py-3 bg-white/70 dark:bg-[#162036] text-campaign-text dark:text-foreground focus:ring-2 focus:ring-campaign-primary/50 dark:focus:ring-[#4A7AE5]/50 outline-none w-full sm:w-48 shadow-sm cursor-pointer transition-all appearance-none"
      >
        <option value="desc">Mayor Votacion</option>
        <option value="asc">Menor Votacion</option>
      </select>

      <button
        onClick={() => applyFilters()}
        className="p-3 bg-campaign-primary dark:bg-[#4A7AE5] text-white rounded-xl shadow-md hover:bg-campaign-dark dark:hover:bg-[#1F3F78] transition-all active:scale-95"
      >
        <Filter size={20} />
      </button>

      {(q || depto || partido || status) && (
        <button
          onClick={handleClear}
          className="text-xs font-black text-campaign-text-sec hover:text-campaign-red px-4 py-2 uppercase tracking-widest transition-colors flex items-center"
        >
          <X size={14} className="mr-1" /> Limpiar
        </button>
      )}
    </div>
  );
}
