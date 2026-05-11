"use client";

import { useState } from "react";
import { Network } from "lucide-react";
import { CriticalContactsView } from "@/components/inteligencia/CriticalContactsView";
import { ContractorTimelineModal } from "@/components/inteligencia/ContractorTimelineModal";
import { EntityProfileModal } from "@/components/inteligencia/EntityProfileModal";

export default function ContactosCriticosPage() {
  const [openNit, setOpenNit] = useState<string | null>(null);
  const [openEntity, setOpenEntity] = useState<string | null>(null);

  return (
    <div className="w-full min-h-screen bg-[#080E1A] text-white">
      <div className="max-w-5xl mx-auto px-3 sm:px-6 py-5 sm:py-7 space-y-5">
        <header className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-red-500/20 to-amber-500/20 border border-red-500/30 flex items-center justify-center shrink-0">
            <Network size={18} className="text-red-300" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-black text-white">Contactos Críticos</h1>
            <p className="text-xs text-slate-400 mt-1">
              Actores clave detectados: NITs pulpo (en ≥4 entidades distintas con anomalías) y entidades pesadas (≥5 contratos sospechosos).
            </p>
          </div>
        </header>

        <CriticalContactsView
          onSelectNit={setOpenNit}
          onSelectEntity={setOpenEntity}
        />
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
