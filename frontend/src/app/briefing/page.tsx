"use client";

import { useEffect, useState } from "react";
import { Newspaper, AlertTriangle, TrendingUp, Network, Users } from "lucide-react";
import { BudgetExecutionPanel } from "@/components/inteligencia/BudgetExecutionPanel";
import { CriticalContactsView } from "@/components/inteligencia/CriticalContactsView";
import { ContractorTimelineModal } from "@/components/inteligencia/ContractorTimelineModal";
import { EntityProfileModal } from "@/components/inteligencia/EntityProfileModal";

interface FacetsData {
  available: boolean;
  categories?: Record<string, number>;
  severities?: Record<string, number>;
  candidates?: Record<string, number>;
  entities_top10?: { nombre: string; count: number }[];
  contractors_top10?: { nit: string; count: number; is_pulpo: boolean }[];
}

export default function BriefingPage() {
  const [facets, setFacets] = useState<FacetsData | null>(null);
  const [openNit, setOpenNit] = useState<string | null>(null);
  const [openEntity, setOpenEntity] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/alerts/facets?days=1")
      .then(r => r.json())
      .then(setFacets);
  }, []);

  const today = new Date().toLocaleDateString("es-CO", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });

  return (
    <div className="w-full min-h-screen bg-[#080E1A] text-white">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 py-5 sm:py-7 space-y-5">
        <header className="border-b border-slate-800 pb-4">
          <p className="text-[10px] font-black uppercase tracking-[0.25em] text-amber-300/80 flex items-center gap-1.5">
            <Newspaper size={11} /> Briefing del día
          </p>
          <h1 className="text-xl sm:text-2xl font-black text-white mt-1 capitalize">{today}</h1>
        </header>

        {/* Sección 1: Alertas críticas + severidades */}
        <section>
          <h2 className="text-sm font-black text-white tracking-tight mb-3 flex items-center gap-2">
            <AlertTriangle size={14} className="text-red-400" />
            Pulso de alertas (últimas 24h)
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Stat label="Críticas" value={String(facets?.severities?.critical || facets?.severities?.["5"] || 0)} color="text-red-300" />
            <Stat label="Altas/Media" value={String((facets?.severities?.warning || 0) + (facets?.severities?.["3"] || 0))} color="text-amber-300" />
            <Stat label="Info" value={String(facets?.severities?.info || facets?.severities?.["1"] || 0)} color="text-cyan-300" />
            <Stat label="Total cat." value={String(Object.keys(facets?.categories || {}).length)} color="text-emerald-300" />
          </div>
        </section>

        {/* Sección 2: Top candidatos mencionados */}
        {facets?.candidates && Object.keys(facets.candidates).length > 0 && (
          <section>
            <h2 className="text-sm font-black text-white tracking-tight mb-3 flex items-center gap-2">
              <Users size={14} className="text-violet-400" />
              Top candidatos mencionados (24h)
            </h2>
            <div className="flex flex-wrap gap-2">
              {Object.entries(facets.candidates).slice(0, 12).map(([cid, count]) => (
                <span key={cid} className="text-xs px-3 py-1.5 rounded-full bg-violet-500/10 border border-violet-500/30 text-violet-200">
                  {cid.replace(/_/g, " ")} <span className="font-bold text-white">{count}</span>
                </span>
              ))}
            </div>
          </section>
        )}

        {/* Sección 3: Presupuesto */}
        <section>
          <h2 className="text-sm font-black text-white tracking-tight mb-3 flex items-center gap-2">
            <TrendingUp size={14} className="text-amber-400" />
            Estado del Presupuesto Nacional
          </h2>
          <BudgetExecutionPanel />
        </section>

        {/* Sección 4: Contactos críticos */}
        <section>
          <h2 className="text-sm font-black text-white tracking-tight mb-3 flex items-center gap-2">
            <Network size={14} className="text-red-400" />
            Actores fiscales críticos
          </h2>
          <CriticalContactsView
            onSelectNit={setOpenNit}
            onSelectEntity={setOpenEntity}
          />
        </section>
      </div>

      {openNit && <ContractorTimelineModal nit={openNit} onClose={() => setOpenNit(null)} />}
      {openEntity && (
        <EntityProfileModal
          name={openEntity}
          onClose={() => setOpenEntity(null)}
          onSelectNit={(nit) => {
            setOpenEntity(null);
            setOpenNit(nit);
          }}
        />
      )}
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="bg-[#162036] border border-[#1e3054] rounded-xl p-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`text-2xl font-black ${color} mt-1`}>{value}</p>
    </div>
  );
}
