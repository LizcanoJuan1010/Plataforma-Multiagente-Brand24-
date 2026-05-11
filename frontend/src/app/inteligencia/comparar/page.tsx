"use client";

import { Suspense, useEffect, useState } from "react";
import { Users, X, Plus } from "lucide-react";
import { CandidateFiscalFootprint } from "@/components/inteligencia/CandidateFiscalFootprint";
import { ContractorTimelineModal } from "@/components/inteligencia/ContractorTimelineModal";
import { EntityProfileModal } from "@/components/inteligencia/EntityProfileModal";

const ALL_CANDIDATES = [
  "paloma_valencia", "abelardo_espriella", "ivan_cepeda", "pipe_cordoba",
  "claudia_lopez", "sergio_fajardo", "miguel_uribe", "roy_barreras",
  "clara_lopez", "oscar_lizcano", "raul_botero", "sondra_macollins",
];

function ComparePage() {
  const [selected, setSelected] = useState<string[]>([]);
  const [openNit, setOpenNit] = useState<string | null>(null);
  const [openEntity, setOpenEntity] = useState<string | null>(null);

  // Hidratar de query string si viene
  useEffect(() => {
    if (typeof window !== "undefined") {
      const ids = new URLSearchParams(window.location.search).get("ids");
      if (ids) setSelected(ids.split(",").filter(Boolean));
    }
  }, []);

  const add = (cid: string) => {
    if (selected.includes(cid)) return;
    if (selected.length >= 4) return;
    setSelected([...selected, cid]);
  };
  const remove = (cid: string) => setSelected(selected.filter(s => s !== cid));

  return (
    <div className="w-full min-h-screen bg-[#080E1A] text-white">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-5 sm:py-7 space-y-5">
        <header className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500/20 to-cyan-500/20 border border-violet-500/30 flex items-center justify-center shrink-0">
            <Users size={18} className="text-violet-300" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-black text-white">Comparar Candidatos</h1>
            <p className="text-xs text-slate-400 mt-1">
              Hasta 4 candidatos lado-a-lado: huella fiscal correlacionada (conservador, score≥0.5).
            </p>
          </div>
        </header>

        {/* Selector */}
        <div className="bg-[#162036] border border-[#1e3054] rounded-xl p-3">
          <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-2">
            Seleccionar (máx 4)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {ALL_CANDIDATES.map(cid => {
              const active = selected.includes(cid);
              return (
                <button
                  key={cid}
                  onClick={() => active ? remove(cid) : add(cid)}
                  disabled={!active && selected.length >= 4}
                  className={`text-[11px] px-2.5 py-1 rounded-full transition-colors ${
                    active
                      ? "bg-violet-500/20 border border-violet-400 text-violet-100"
                      : "bg-slate-800 border border-slate-700 text-slate-300 hover:border-violet-500/50 disabled:opacity-30"
                  }`}
                >
                  {active && <X size={10} className="inline mr-1" />}
                  {!active && <Plus size={10} className="inline mr-1" />}
                  {cid.replace(/_/g, " ")}
                </button>
              );
            })}
          </div>
        </div>

        {/* Grid de comparación */}
        {selected.length === 0 && (
          <p className="text-sm text-slate-500 italic text-center p-8">
            Selecciona al menos un candidato para comparar.
          </p>
        )}
        {selected.length > 0 && (
          <div className={`grid gap-4 ${
            selected.length === 1 ? "grid-cols-1" :
            selected.length === 2 ? "grid-cols-1 md:grid-cols-2" :
            "grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          }`}>
            {selected.map(cid => (
              <div key={cid} className="bg-[#0f172a] border border-[#1e3054] rounded-2xl p-4 min-w-0">
                <h3 className="text-base font-black text-white capitalize mb-3 truncate">
                  {cid.replace(/_/g, " ")}
                </h3>
                <CandidateFiscalFootprint
                  candidateId={cid}
                  onSelectNit={setOpenNit}
                  onSelectEntity={setOpenEntity}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {openNit && <ContractorTimelineModal nit={openNit} onClose={() => setOpenNit(null)} />}
      {openEntity && (
        <EntityProfileModal
          name={openEntity}
          onClose={() => setOpenEntity(null)}
          onSelectNit={(nit) => { setOpenEntity(null); setOpenNit(nit); }}
        />
      )}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="w-full h-screen bg-[#080E1A]" />}>
      <ComparePage />
    </Suspense>
  );
}
