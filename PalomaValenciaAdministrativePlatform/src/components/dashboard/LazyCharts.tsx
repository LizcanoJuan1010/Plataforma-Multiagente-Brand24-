"use client";

import dynamic from "next/dynamic";

const DashboardCharts = dynamic(
  () => import("@/components/dashboard/DashboardCharts").then(m => ({ default: m.DashboardCharts })),
  {
    ssr: false,
    loading: () => (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-8">
        <div className="h-[400px] bg-white/60 dark:bg-[#162036] rounded-3xl animate-pulse border border-gray-100 dark:border-[#1e3054]" />
        <div className="h-[400px] bg-white/60 dark:bg-[#162036] rounded-3xl animate-pulse border border-gray-100 dark:border-[#1e3054]" />
      </div>
    ),
  }
);

export function LazyCharts({ records, modulo }: { records: any[]; modulo: string }) {
  return <DashboardCharts records={records} modulo={modulo} />;
}
