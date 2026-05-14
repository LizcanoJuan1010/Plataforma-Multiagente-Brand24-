"use client";

import { useState } from "react";
import { Landmark, BarChart3, Building2, AlertTriangle, Award, LineChart } from "lucide-react";
import { MainLayout } from "@/components/layout/MainLayout";
import { PgnOverview } from "@/components/financiero/pgn/PgnOverview";
import { PgnSectores } from "@/components/financiero/pgn/PgnSectores";
import { PgnAnomalias } from "@/components/financiero/pgn/PgnAnomalias";
import { PgnRanking } from "@/components/financiero/pgn/PgnRanking";
import { PgnHistorico } from "@/components/financiero/pgn/PgnHistorico";
import type { PgnEntity } from "@/lib/financiero/pgn-types";

type TabId = "overview" | "sectores" | "anomalias" | "ranking" | "historico";

const TABS: { id: TabId; label: string; icon: typeof BarChart3 }[] = [
  { id: "overview", label: "Vista General", icon: BarChart3 },
  { id: "sectores", label: "Sectores", icon: Building2 },
  { id: "anomalias", label: "Anomalías", icon: AlertTriangle },
  { id: "ranking", label: "Ranking", icon: Award },
  { id: "historico", label: "Histórico", icon: LineChart },
];

export default function PresupuestoNacionPage() {
  const [tab, setTab] = useState<TabId>("overview");
  const [drillEntity, setDrillEntity] = useState<PgnEntity | null>(null);

  const goToHistory = (e: PgnEntity) => {
    setDrillEntity(e);
    setTab("historico");
  };

  return (
    <MainLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Header */}
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500/20 to-emerald-500/20 border border-amber-500/30 flex items-center justify-center shrink-0">
            <Landmark size={20} className="text-amber-300" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              Presupuesto General de la Nación
            </h1>
            <p className="text-[12px] text-slate-400 mt-0.5">
              Ejecución fiscal en tiempo casi real · Fuente: datos.gov.co (xjxk-qhsc) ·
              Actualización diaria 6:35 AM Colombia.
            </p>
          </div>
        </div>

        {/* Tabs */}
        <div className="bg-[#162036] border border-[#1e3054] rounded-xl p-1 flex gap-1 overflow-x-auto">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
                  active
                    ? "bg-gradient-to-r from-amber-500/20 to-emerald-500/20 text-white border border-amber-500/30"
                    : "text-slate-400 hover:text-white hover:bg-[#1e3054]/40"
                }`}
              >
                <Icon size={12} />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div>
          {tab === "overview" && (
            <PgnOverview
              onJumpToSectors={() => setTab("sectores")}
              onJumpToAlerts={() => setTab("anomalias")}
            />
          )}
          {tab === "sectores" && <PgnSectores onSelectEntity={goToHistory} />}
          {tab === "anomalias" && <PgnAnomalias />}
          {tab === "ranking" && <PgnRanking onSelectEntity={goToHistory} />}
          {tab === "historico" && <PgnHistorico preselectedEntity={drillEntity} />}
        </div>
      </div>
    </MainLayout>
  );
}
