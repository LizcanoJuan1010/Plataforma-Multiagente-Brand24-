"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { CANDIDATE_COLORS } from "@/components/redes-sociales/CandidateSelector";

export interface CandidateRow {
  candidate_id: string;
  label: string;
  total: number;
  positive: number;
  negative: number;
  neutral: number;
  pos_pct: number;
  neg_pct: number;
  neu_pct: number;
  crisis: number;
  reach_total: number;
  engagement_total: number;
  top_platform: string;
  platform_diversity: number;
}

type SortKey = "total" | "pos_pct" | "neg_pct" | "reach_total" | "engagement_total" | "crisis";

interface Props {
  rows: CandidateRow[];
  loading?: boolean;
  onCandidateClick?: (id: string) => void;
  selectedCandidates?: string[];
}

const fmt = (n: number) => n >= 1_000_000 ? `${(n/1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n/1_000).toFixed(1)}K` : String(n);

export function CandidateMetricsTable({ rows, loading, onCandidateClick, selectedCandidates = [] }: Props) {
  const [sortBy, setSortBy] = useState<SortKey>("total");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const sorted = useMemo(() => {
    return [...rows].sort((a, b) => {
      const va = (a as any)[sortBy] || 0;
      const vb = (b as any)[sortBy] || 0;
      return sortDir === "desc" ? vb - va : va - vb;
    });
  }, [rows, sortBy, sortDir]);

  const handleSort = (key: SortKey) => {
    if (sortBy === key) setSortDir(d => d === "desc" ? "asc" : "desc");
    else { setSortBy(key); setSortDir("desc"); }
  };

  const SortHeader = ({ label, k, align = "right" }: { label: string; k: SortKey; align?: "left" | "right" }) => (
    <th className={`px-3 py-2 text-[10px] font-bold uppercase tracking-wider cursor-pointer hover:text-white ${align === "right" ? "text-right" : "text-left"} text-slate-500 select-none`}
        onClick={() => handleSort(k)}>
      <span className="inline-flex items-center gap-1">
        {label}
        {sortBy === k && (sortDir === "desc" ? <ChevronDown size={10} /> : <ChevronUp size={10} />)}
      </span>
    </th>
  );

  if (loading) {
    return <div className="animate-pulse h-48 bg-[#0f1729] rounded-lg" />;
  }

  if (!rows.length) {
    return <div className="text-xs text-slate-500 text-center py-6">Sin métricas por candidato aún.</div>;
  }

  const maxTotal = Math.max(...rows.map(r => r.total), 1);

  return (
    <div className="overflow-x-auto -mx-2">
      <table className="w-full min-w-[600px]">
        <thead className="border-b border-[#1e3054]">
          <tr>
            <th className="px-3 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-slate-500">Candidato</th>
            <SortHeader label="Menciones" k="total" />
            <SortHeader label="% Pos" k="pos_pct" />
            <SortHeader label="% Neg" k="neg_pct" />
            <SortHeader label="Alcance" k="reach_total" />
            <SortHeader label="Engagement" k="engagement_total" />
            <SortHeader label="Crisis" k="crisis" />
            <th className="px-3 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-slate-500">Top</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const color = CANDIDATE_COLORS[r.candidate_id] || "#6B7280";
            const isSelected = selectedCandidates.includes(r.candidate_id);
            const barPct = Math.min(100, (r.total / maxTotal) * 100);
            return (
              <tr
                key={r.candidate_id}
                onClick={() => onCandidateClick?.(r.candidate_id)}
                className={`border-b border-[#1e3054]/50 transition-colors ${
                  isSelected ? "bg-[#4A7AE5]/10" : "hover:bg-white/5"
                } ${onCandidateClick ? "cursor-pointer" : ""}`}
              >
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="w-1 h-8 rounded-full" style={{ backgroundColor: color }} />
                    <div>
                      <p className="text-xs font-bold text-white">{r.label}</p>
                      <p className="text-[9px] text-slate-500">{r.candidate_id}</p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-right">
                  <div className="inline-flex flex-col items-end gap-0.5">
                    <span className="text-xs font-black text-white">{fmt(r.total)}</span>
                    <div className="w-16 h-1 rounded-full bg-[#1e3054] overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${barPct}%`, backgroundColor: color }} />
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-right">
                  <span className="text-xs font-bold text-emerald-400">{r.pos_pct}%</span>
                </td>
                <td className="px-3 py-2.5 text-right">
                  <span className="text-xs font-bold text-red-400">{r.neg_pct}%</span>
                </td>
                <td className="px-3 py-2.5 text-right text-xs text-slate-300">{fmt(r.reach_total)}</td>
                <td className="px-3 py-2.5 text-right text-xs text-slate-300">{fmt(r.engagement_total)}</td>
                <td className="px-3 py-2.5 text-right">
                  {r.crisis > 0 ? (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-orange-500/20 text-orange-400">{r.crisis}</span>
                  ) : <span className="text-xs text-slate-600">—</span>}
                </td>
                <td className="px-3 py-2.5 text-[10px] text-slate-500 capitalize">{r.top_platform}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
