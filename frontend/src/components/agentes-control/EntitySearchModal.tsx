"use client";

import { useEffect, useState, useMemo } from "react";
import { X, Search, Loader2, Building2, ExternalLink } from "lucide-react";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

interface EntityRow {
  name: string;
  count: number;
  total_value: number;
}

function fmtCOP(n: number): string {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  return `$${n.toLocaleString("es-CO")}`;
}

export function EntitySearchModal({
  onSelect,
  onSelectProfile,
  onClose,
  initialQuery = "",
}: {
  /** Llamado al elegir una entidad para filtrar la tabla principal. */
  onSelect: (entityName: string) => void;
  /** Opcional: abrir el perfil completo de la entidad. */
  onSelectProfile?: (entityName: string) => void;
  onClose: () => void;
  initialQuery?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [allEntities, setAllEntities] = useState<EntityRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handleEsc);
    return () => document.removeEventListener("keydown", handleEsc);
  }, [onClose]);

  useEffect(() => {
    setLoading(true);
    fetch(`${PALOMA_OS_URL}/api/fiscal/entities?days=90&limit=500`)
      .then((r) => r.ok ? r.json() : null)
      .then((data) => {
        if (data && Array.isArray(data.entities)) {
          setAllEntities(data.entities);
        }
      })
      .catch(() => { /* silent */ })
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allEntities.slice(0, 200);
    return allEntities.filter((e) => e.name.toLowerCase().includes(q)).slice(0, 200);
  }, [allEntities, query]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />

      <div
        className="relative w-full max-w-2xl max-h-[85vh] flex flex-col bg-white dark:bg-[#0f1729] rounded-[24px] border border-gray-100 dark:border-[#1e3054] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-100 dark:border-[#1e3054] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <Building2 size={18} className="text-campaign-primary shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-black uppercase tracking-widest text-campaign-primary">
                Buscar entidad
              </p>
              <h2 className="text-sm font-black text-campaign-text dark:text-white">
                {allEntities.length} entidades en últimos 90 días
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-[#162036] transition-colors shrink-0"
          >
            <X size={18} className="text-campaign-text-sec dark:text-slate-400" />
          </button>
        </div>

        {/* Search input */}
        <div className="px-6 py-3 border-b border-gray-100 dark:border-[#1e3054]">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ministerio, hospital, alcaldía, departamento…"
              className="w-full bg-gray-50 dark:bg-[#0a1228] rounded-xl pl-10 pr-3 py-2.5 text-xs text-campaign-text dark:text-white border border-gray-100 dark:border-[#1e3054] outline-none focus:ring-1 focus:ring-campaign-primary"
            />
          </div>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto px-6 py-3">
          {loading ? (
            <p className="text-xs text-slate-500 flex items-center gap-2">
              <Loader2 size={12} className="animate-spin" /> Cargando entidades…
            </p>
          ) : filtered.length > 0 ? (
            <ul className="space-y-1">
              {filtered.map((e) => (
                <li key={e.name} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { onSelect(e.name); onClose(); }}
                    className="flex-1 text-left p-2.5 rounded-lg bg-gray-50 dark:bg-[#0a1228] hover:bg-gray-100 dark:hover:bg-[#162036] transition-colors group"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-xs text-campaign-text dark:text-slate-200 font-medium truncate flex-1">
                        {e.name}
                      </p>
                      <div className="flex flex-col items-end text-[10px] shrink-0">
                        <span className="font-bold text-campaign-primary">{e.count} contratos</span>
                        <span className="text-slate-500">{fmtCOP(e.total_value)}</span>
                      </div>
                    </div>
                  </button>
                  {onSelectProfile && (
                    <button
                      type="button"
                      onClick={() => { onSelectProfile(e.name); onClose(); }}
                      className="p-2 rounded-lg hover:bg-cyan-500/10 text-cyan-400 transition-colors shrink-0"
                      title="Ver perfil completo"
                    >
                      <ExternalLink size={12} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500 italic text-center py-8">
              {query ? `Sin coincidencias para "${query}"` : "Sin entidades"}
            </p>
          )}
        </div>

        <div className="px-6 py-3 border-t border-gray-100 dark:border-[#1e3054] text-[10px] text-slate-500 flex items-center justify-between">
          <span>{filtered.length} mostradas {query && `de ${allEntities.length}`}</span>
          <span>Click → filtra tabla · botón externo → perfil completo</span>
        </div>
      </div>
    </div>
  );
}
