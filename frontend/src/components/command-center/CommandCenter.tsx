"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { CommandCenterProvider, useCommandCenter } from "./CommandCenterContext";
import { useCommandCenterData } from "./hooks/useCommandCenterData";
import { CommandHeader } from "./CommandHeader";
import { ExecutiveSummary } from "./ExecutiveSummary";
import { InsightsPanel } from "./InsightsPanel";
import { AlertsBoard } from "./AlertsBoard";
import { ChartsGrid } from "./ChartsGrid";
import { NarrativePanel } from "./NarrativePanel";
import { ComparisonDrawer } from "./ComparisonDrawer";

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
    const el = document.getElementById("cc-alerts");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  return (
    <div className="space-y-5 pb-16 px-2 font-sans">
      <CommandHeader
        lastRefresh={data.lastRefresh}
        onOpenComparison={() => setComparisonOpen(true)}
        onRefresh={data.refetch}
      />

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
          <AlertsBoard data={data} primary={primary} loading={data.loading} />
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
