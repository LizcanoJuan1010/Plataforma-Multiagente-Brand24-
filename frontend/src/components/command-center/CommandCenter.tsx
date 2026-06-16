"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, RefreshCw, Eye } from "lucide-react";
import { CommandCenterProvider, useCommandCenter } from "./CommandCenterContext";
import { useCommandCenterData } from "./hooks/useCommandCenterData";
import { CommandHeader } from "./CommandHeader";
import { SubjectStrip } from "./SubjectStrip";
import { ExecutiveSummary } from "./ExecutiveSummary";
import { InsightsPanel } from "./InsightsPanel";
import { AlertsBoard } from "./AlertsBoard";
import { ChartsGrid } from "./ChartsGrid";
import { NarrativePanel } from "./NarrativePanel";
import { ComparisonDrawer } from "./ComparisonDrawer";

function BackendSlowBanner({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/5 px-4 py-3">
      <AlertTriangle size={18} className="text-amber-500 shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-amber-600 dark:text-amber-400">El servidor está tardando en responder</p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Carga alta en el backend. Los datos pueden tardar; se actualizan automáticamente al llegar.
        </p>
      </div>
      <button onClick={onRetry} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/25 shrink-0">
        <RefreshCw size={13} /> Reintentar
      </button>
    </div>
  );
}

function CommandCenterInner() {
  const router = useRouter();
  const { primary, primarySlug, days, platform, tick, comparableSlugs } = useCommandCenter();
  const [comparisonOpen, setComparisonOpen] = useState(false);

  const data = useCommandCenterData({
    subjectSlug: primarySlug || "all",
    days, platform, tick, comparableSlugs,
  });

  const drill = useCallback(
    (params: Record<string, string>) => {
      const usp = new URLSearchParams();
      usp.set("days", String(days));
      if (primary) usp.set("candidate", primary.slug);
      for (const [k, v] of Object.entries(params)) if (v) usp.set(k, v);
      router.push(`/redes-sociales/menciones?${usp.toString()}`);
    },
    [router, days, primary]
  );

  const scrollToAlerts = useCallback(() => {
    document.getElementById("cc-alerts")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  return (
    <div className="space-y-5 pb-16 px-2 font-sans">
      <CommandHeader
        lastRefresh={data.lastRefresh}
        onOpenComparison={() => setComparisonOpen(true)}
        onRefresh={data.refetch}
      />

      {/* Sujeto actual + tira de sujetos (cambio claro + comparación directa) */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Eye size={13} />
          <span>Monitoreando:</span>
          <span className="font-black text-sm" style={{ color: primary?.color || undefined }}>{primary?.label ?? "—"}</span>
          <span className="text-slate-400">· últimos {days === 1 ? "24h" : `${days} días`}</span>
        </div>
        <SubjectStrip rows={data.candidateRows} loading={data.loading} />
      </div>

      {data.error && <BackendSlowBanner onRetry={data.refetch} />}

      <ExecutiveSummary
        data={data}
        primary={primary}
        onOpenAlerts={scrollToAlerts}
        onOpenMentions={() => drill({})}
      />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2">
          <InsightsPanel data={data} primary={primary} loading={data.loading} drill={drill} onOpenAlerts={scrollToAlerts} />
        </div>
        <div className="xl:col-span-1">
          <AlertsBoard data={data} primary={primary} loading={data.loading && data.allAlerts.length === 0} />
        </div>
      </div>

      <ChartsGrid data={data} drill={drill} />

      <NarrativePanel data={data} drill={drill} />

      <ComparisonDrawer open={comparisonOpen} onClose={() => setComparisonOpen(false)} data={data} />
    </div>
  );
}

export function CommandCenter() {
  return (
    <CommandCenterProvider>
      <CommandCenterInner />
    </CommandCenterProvider>
  );
}
