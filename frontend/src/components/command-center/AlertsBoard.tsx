"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Siren, ArrowRight } from "lucide-react";
import { BlockShell } from "./shared/BlockShell";
import { DetailModal } from "@/components/dashboard/DetailModal";
import { MarkdownRenderer } from "@/components/paloma-os/MarkdownRenderer";
import { alertsForSubject } from "./ExecutiveSummary";
import type { Subject } from "./types";

function sevMeta(sev: number) {
  if (sev >= 4) return { label: "CRÍTICA", cls: "border-red-500/40 bg-red-500/5", badge: "bg-red-500/20 text-red-400" };
  if (sev === 3) return { label: "ALTA", cls: "border-orange-500/40 bg-orange-500/5", badge: "bg-orange-500/20 text-orange-400" };
  if (sev === 2) return { label: "MEDIA", cls: "border-amber-500/30 bg-amber-500/5", badge: "bg-amber-500/20 text-amber-500" };
  return { label: "INFO", cls: "border-slate-500/30 bg-slate-500/5", badge: "bg-slate-500/20 text-slate-400" };
}

const FILTERS = [
  { id: "all", label: "Todas", min: 0 },
  { id: "crit", label: "Críticas", min: 4 },
  { id: "high", label: "Altas+", min: 3 },
];

export function AlertsBoard({ data, primary, loading }: { data: any; primary: Subject | null; loading?: boolean }) {
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<any | null>(null);

  const alerts = useMemo(() => {
    const subjectAlerts = alertsForSubject(data.allAlerts || [], primary);
    const min = FILTERS.find((f) => f.id === filter)?.min ?? 0;
    return subjectAlerts
      .filter((a: any) => (a.severity || 1) >= min)
      .sort((a: any, b: any) => (b.severity || 0) - (a.severity || 0) || String(b.timestamp || "").localeCompare(String(a.timestamp || "")));
  }, [data.allAlerts, primary, filter]);

  return (
    <div id="cc-alerts" className="scroll-mt-28">
      <BlockShell
        title="Alertas priorizadas"
        icon={<Siren size={15} className="text-red-500" />}
        subtitle={
          <div className="flex items-center gap-1 mt-1">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-colors ${filter === f.id ? "bg-[#4A7AE5] text-white" : "bg-slate-100 dark:bg-white/5 text-slate-500 hover:text-slate-700 dark:hover:text-white"}`}
              >
                {f.label}
              </button>
            ))}
          </div>
        }
        actions={[{ id: "all", label: "Centro de alertas", onSelect: () => { window.location.href = "/alertas"; } }]}
        loading={loading && alerts.length === 0}
        empty={!loading && alerts.length === 0}
        emptyTitle="Sin alertas para este sujeto"
        emptyHint="Las alertas que mencionen al sujeto principal aparecerán aquí, priorizadas por severidad."
      >
        <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
          {alerts.map((a: any, i: number) => {
            const m = sevMeta(a.severity || 1);
            return (
              <button
                key={a.id || i}
                onClick={() => setSelected(a)}
                className={`w-full text-left rounded-lg border ${m.cls} p-3 hover:shadow-sm transition-all`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-white flex-1 line-clamp-2">{a.title || "(sin título)"}</p>
                  <span className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-full shrink-0 ${m.badge}`}>{m.label}</span>
                </div>
                <div className="flex items-center gap-2 mt-1.5 text-[9px] text-slate-400">
                  <span>{(a.timestamp || "").slice(0, 16).replace("T", " ")}</span>
                  <span className="px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-white/5">{a._source || a.category || "monitor"}</span>
                  <span className="ml-auto font-bold text-[#4A7AE5]">Ver →</span>
                </div>
              </button>
            );
          })}
        </div>
      </BlockShell>

      <DetailModal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.title || "Alerta"}
        subtitle={selected ? `${sevMeta(selected.severity || 1).label} · ${(selected.timestamp || "").slice(0, 16).replace("T", " ")}` : ""}
        icon={<Siren size={18} />}
        maxWidth="max-w-2xl"
      >
        {selected && (
          <div className="space-y-3">
            {selected.message && <div className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed"><MarkdownRenderer>{selected.message}</MarkdownRenderer></div>}
            {selected.entities?.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selected.entities.map((e: string) => (
                  <span key={e} className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-500/15 text-violet-400">{e}</span>
                ))}
              </div>
            )}
            <div className="flex items-center gap-3 text-xs text-slate-400">
              <span>Fuente: {selected._source || selected.category || "monitor"}</span>
              {selected.source_name && <span>· {selected.source_name}</span>}
            </div>
            <div className="pt-2 flex gap-2">
              {selected.source_url && (
                <a href={selected.source_url} target="_blank" rel="noreferrer" className="text-xs font-bold text-[#4A7AE5] hover:underline inline-flex items-center gap-1">
                  Abrir fuente <ArrowRight size={12} />
                </a>
              )}
              <Link href={`/alertas${selected.id ? `?id=${encodeURIComponent(String(selected.id))}` : ""}`} className="text-xs font-bold text-slate-500 hover:underline inline-flex items-center gap-1">
                Ver en centro de alertas <ArrowRight size={12} />
              </Link>
            </div>
          </div>
        )}
      </DetailModal>
    </div>
  );
}
