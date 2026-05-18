"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { Search, AlertTriangle, X, Loader2 } from "lucide-react";
import type { AllergenSubstance } from "@/lib/salud/allergy-types";
import { searchSubstances } from "@/lib/salud/allergy-api";
import { NIVEL_RIESGO_COLORS, TIPO_ALERGIA_COLORS } from "@/lib/salud/allergy-constants";
import CrossReactivityPanel from "./CrossReactivityPanel";

interface SubstanceSearchProps {
  tipo?: string;
  value: AllergenSubstance | null;
  freeText?: string;
  onSelect: (substance: AllergenSubstance | null, freeText?: string) => void;
}

export default function SubstanceSearch({
  tipo,
  value,
  freeText = "",
  onSelect,
}: SubstanceSearchProps) {
  const [query, setQuery] = useState(freeText || value?.nombre_principal || "");
  const [results, setResults] = useState<AllergenSubstance[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [showFreeText, setShowFreeText] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const inputCls =
    "w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors";

  const doSearch = useCallback(
    async (q: string) => {
      if (q.length < 2) {
        setResults([]);
        return;
      }
      setLoading(true);
      try {
        const data = await searchSubstances(q, tipo);
        setResults(data);
        if (data.length === 0) {
          setShowFreeText(true);
        } else {
          setShowFreeText(false);
        }
      } catch {
        setResults([]);
        setShowFreeText(true);
      } finally {
        setLoading(false);
      }
    },
    [tipo]
  );

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (query.length >= 2) {
      debounceRef.current = setTimeout(() => doSearch(query), 300);
    } else {
      setResults([]);
    }
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query, doSearch]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const handleSelect = (substance: AllergenSubstance) => {
    setQuery(substance.nombre_principal);
    setOpen(false);
    setShowFreeText(false);
    onSelect(substance);
  };

  const handleFreeText = () => {
    onSelect(null, query);
    setOpen(false);
  };

  const handleClear = () => {
    setQuery("");
    setResults([]);
    setShowFreeText(false);
    onSelect(null, "");
  };

  return (
    <div ref={containerRef} className="space-y-3">
      {/* Search input */}
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
        <input
          className={`${inputCls} pl-9 pr-8`}
          placeholder="Buscar sustancia o alergeno..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            // Also pass free text as user types if no substance selected
            if (!value) {
              onSelect(null, e.target.value);
            }
          }}
          onFocus={() => setOpen(true)}
        />
        {query && (
          <button
            type="button"
            onClick={handleClear}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
          >
            <X size={14} />
          </button>
        )}
        {loading && (
          <Loader2
            size={14}
            className="absolute right-8 top-1/2 -translate-y-1/2 text-blue-400 animate-spin"
          />
        )}

        {/* Dropdown */}
        {open && query.length >= 2 && (
          <div className="absolute z-[60] left-0 right-0 mt-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg shadow-2xl max-h-64 overflow-y-auto">
            {loading && results.length === 0 && (
              <div className="flex items-center justify-center py-4">
                <Loader2 size={16} className="animate-spin text-blue-400" />
                <span className="text-xs text-slate-400 ml-2">Buscando...</span>
              </div>
            )}

            {!loading && results.length === 0 && query.length >= 2 && (
              <div className="p-3 space-y-2">
                <p className="text-xs text-slate-500">
                  No se encontraron sustancias para &ldquo;{query}&rdquo;
                </p>
                <button
                  type="button"
                  onClick={handleFreeText}
                  className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/50 hover:bg-slate-800 transition-colors"
                >
                  <span className="text-xs text-blue-400 font-semibold">
                    Usar texto libre: &ldquo;{query}&rdquo;
                  </span>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    Se registrara sin enlace al catalogo
                  </p>
                </button>
              </div>
            )}

            {results.map((substance) => {
              const riskColor = NIVEL_RIESGO_COLORS[substance.nivel_riesgo_base] ?? NIVEL_RIESGO_COLORS.bajo;
              const tipoColor = TIPO_ALERGIA_COLORS[substance.tipo_alergia] ?? TIPO_ALERGIA_COLORS.otro;

              return (
                <button
                  key={substance.id}
                  type="button"
                  className="w-full text-left px-3 py-2.5 hover:bg-slate-800 transition-colors border-b border-slate-800/50 last:border-0"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(substance);
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-slate-200 font-medium">
                      {substance.nombre_principal}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {substance.puede_causar_anafilaxia && (
                        <AlertTriangle size={12} className="text-rose-400" />
                      )}
                      <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${riskColor.bg} ${riskColor.text}`}>
                        {substance.nivel_riesgo_base}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${tipoColor.bg} ${tipoColor.text}`}>
                      {substance.tipo_alergia}
                    </span>
                    {substance.nombre_cientifico && (
                      <span className="text-[10px] text-slate-500 italic">
                        {substance.nombre_cientifico}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}

            {!loading && results.length > 0 && showFreeText && (
              <button
                type="button"
                onClick={handleFreeText}
                className="w-full text-left px-3 py-2 hover:bg-slate-800 transition-colors border-t border-slate-700"
              >
                <span className="text-xs text-blue-400 font-semibold">
                  Usar texto libre: &ldquo;{query}&rdquo;
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Selected substance detail */}
      {value && (
        <div className="rounded-lg border border-slate-700 bg-slate-950/60 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-slate-100">{value.nombre_principal}</p>
              {value.nombre_cientifico && (
                <p className="text-xs text-slate-500 italic">{value.nombre_cientifico}</p>
              )}
            </div>
            <button
              type="button"
              onClick={handleClear}
              className="text-slate-500 hover:text-slate-300 transition-colors"
            >
              <X size={14} />
            </button>
          </div>

          {/* Aliases */}
          {value.aliases && value.aliases.length > 0 && (
            <div>
              <p className="text-[10px] text-slate-500 mb-1">Tambien conocido como:</p>
              <div className="flex flex-wrap gap-1">
                {value.aliases.map((a, i) => (
                  <span
                    key={i}
                    className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400"
                  >
                    {a.alias}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Cross-reactivity */}
          {value.reactividad_cruzada && value.reactividad_cruzada.length > 0 && (
            <CrossReactivityPanel reactividad={value.reactividad_cruzada} />
          )}

          {/* Components */}
          {value.componentes && value.componentes.length > 0 && (
            <div>
              <p className="text-[10px] text-slate-500 mb-1">Componentes:</p>
              <div className="space-y-1">
                {value.componentes.map((c, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between text-[10px] px-2 py-1 rounded bg-slate-800/50"
                  >
                    <span className="text-slate-300">{c.nombre}</span>
                    {c.causa_reaccion && (
                      <span className="text-rose-400 font-semibold">Causa reaccion</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Free text indicator */}
      {!value && freeText && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-yellow-500/10 border border-yellow-500/20">
          <AlertTriangle size={12} className="text-yellow-400 shrink-0" />
          <p className="text-[10px] text-yellow-400">
            Texto libre: &ldquo;{freeText}&rdquo; - No enlazado al catalogo de sustancias
          </p>
        </div>
      )}
    </div>
  );
}
