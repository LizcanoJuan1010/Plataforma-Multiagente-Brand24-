"use client";

import { useMemo } from "react";
import { GitCompare, Check, Plus } from "lucide-react";
import { Drawer } from "./shared/Drawer";
import { CandidateMetricsTable } from "@/components/dashboard/CandidateMetricsTable";
import { useCommandCenter } from "./CommandCenterContext";

export function ComparisonDrawer({ open, onClose, data }: { open: boolean; onClose: () => void; data: any }) {
  const { primary, comparableSubjects, comparisonSlugs, toggleComparison, setPrimarySlug, days } = useCommandCenter();

  const visibleSlugs = useMemo(() => {
    const s = new Set<string>(comparisonSlugs);
    if (primary) s.add(primary.slug);
    return s;
  }, [comparisonSlugs, primary]);

  const rows = useMemo(
    () => (data.candidateRows || []).filter((r: any) => visibleSlugs.has(r.candidate_id)),
    [data.candidateRows, visibleSlugs]
  );

  return (
    <Drawer open={open} onClose={onClose} title="Comparación de sujetos" icon={<GitCompare size={16} className="text-[#4A7AE5]" />} width="max-w-2xl">
      <div className="space-y-5">
        <div>
          <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-2">Agrega sujetos a comparar</p>
          <div className="flex flex-wrap gap-2">
            {comparableSubjects.map((s) => {
              const isPrimary = s.slug === primary?.slug;
              const isOn = comparisonSlugs.includes(s.slug) || isPrimary;
              return (
                <button
                  key={s.slug}
                  disabled={isPrimary}
                  onClick={() => toggleComparison(s.slug)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${
                    isOn ? "shadow-sm" : "border-slate-200 dark:border-[#1e3054] text-slate-400 opacity-60 hover:opacity-100"
                  } ${isPrimary ? "cursor-not-allowed" : ""}`}
                  style={isOn ? { backgroundColor: `${s.color}15`, borderColor: `${s.color}55`, color: s.color } : undefined}
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                  {s.label}
                  {isPrimary ? <span className="text-[9px] uppercase">(principal)</span> : isOn ? <Check size={11} /> : <Plus size={11} />}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-2">
            Métricas comparadas · últimos {days} días
          </p>
          <CandidateMetricsTable
            rows={rows}
            loading={data.loading && rows.length === 0}
            selectedCandidates={primary ? [primary.slug] : []}
            onCandidateClick={(id: string) => setPrimarySlug(id)}
          />
          <p className="text-[10px] text-slate-400 mt-2">Click en una fila para volverlo el sujeto principal.</p>
        </div>
      </div>
    </Drawer>
  );
}
