"use client";

import { useState } from "react";
import { Download, RefreshCw, Loader2 } from "lucide-react";

interface DashboardActionsProps {
  metrics: {
    totalRecords: number;
    byModule: Record<string, number>;
    missingParty: number;
    missingContactNetwork: number;
    departmentsCount: number;
  };
}

export function DashboardActions({ metrics }: DashboardActionsProps) {
  const [syncing, setSyncing] = useState(false);
  const [downloading, setDownloading] = useState(false);

  function downloadCSV(filename: string, headers: string[], rows: string[][]) {
    const bom = "\uFEFF";
    const csv = bom + [headers.join(","), ...rows.map(r => r.map(c => `"${(c ?? "").replace(/"/g, '""')}"`).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleDownloadReport() {
    setDownloading(true);
    try {
      const date = new Date().toISOString().split("T")[0];
      const modules = Object.entries(metrics.byModule);
      const totalIssues = metrics.missingParty + metrics.missingContactNetwork;
      const qualityPct = metrics.totalRecords > 0
        ? Math.max(0, 100 - Math.round(((metrics.missingParty + metrics.missingContactNetwork) / (metrics.totalRecords * 2)) * 100))
        : 0;

      const headers = ["Metrica", "Valor"];
      const rows: string[][] = [
        ["Fecha del Reporte", date],
        ["Total Registros", metrics.totalRecords.toString()],
        ["Cobertura Departamental", `${metrics.departmentsCount} / 32`],
        ["Indice de Completitud", `${qualityPct}%`],
        ["Registros Incompletos", totalIssues.toString()],
        ["Sin Identidad Partidista", metrics.missingParty.toString()],
        ["Sin Contacto/Redes", metrics.missingContactNetwork.toString()],
        ["", ""],
        ["Modulo", "Registros"],
        ...modules.map(([mod, count]) => [mod, count.toString()]),
      ];

      downloadCSV(`reporte_global_${date}.csv`, headers, rows);
    } finally {
      setDownloading(false);
    }
  }

  async function handleSync() {
    setSyncing(true);
    try {
      // Force page reload to re-fetch all metrics from Google Sheets
      window.location.reload();
    } catch {
      setSyncing(false);
    }
  }

  return (
    <div className="flex space-x-3">
      <button
        onClick={handleDownloadReport}
        disabled={downloading}
        className="flex items-center px-5 py-3 bg-white dark:bg-[#162036] border border-gray-200 dark:border-[#1e3054] text-campaign-text dark:text-foreground font-bold text-sm rounded-xl hover:bg-gray-50 dark:hover:bg-[#1c2a47] transition-all shadow-sm active:scale-95 disabled:opacity-50"
      >
        {downloading ? <Loader2 size={16} className="mr-2 animate-spin" /> : <Download size={16} className="mr-2 text-campaign-medium" />}
        Reporte Global
      </button>
      <button
        onClick={handleSync}
        disabled={syncing}
        className="flex items-center px-5 py-3 bg-gradient-to-r from-campaign-primary to-campaign-dark text-white font-bold text-sm rounded-xl shadow-lg hover:shadow-campaign-primary/30 transition-all active:scale-95 disabled:opacity-50"
      >
        {syncing ? <Loader2 size={16} className="mr-2 animate-spin text-campaign-yellow" /> : <RefreshCw size={16} className="mr-2 text-campaign-yellow" />}
        {syncing ? "Sincronizando..." : "Sincronizacion Total"}
      </button>
    </div>
  );
}

export function OmissionsReportButton({ metrics }: DashboardActionsProps) {
  const [downloading, setDownloading] = useState(false);

  async function handleDownload() {
    setDownloading(true);
    try {
      const date = new Date().toISOString().split("T")[0];
      const bom = "\uFEFF";
      const headers = ["Tipo de Omision", "Cantidad", "Porcentaje del Total"];
      const total = metrics.totalRecords;
      const rows = [
        ["Sin Identidad Partidista", metrics.missingParty.toString(), total > 0 ? `${((metrics.missingParty / total) * 100).toFixed(1)}%` : "0%"],
        ["Sin Contacto/Redes", metrics.missingContactNetwork.toString(), total > 0 ? `${((metrics.missingContactNetwork / total) * 100).toFixed(1)}%` : "0%"],
        ["Total Omisiones", (metrics.missingParty + metrics.missingContactNetwork).toString(), total > 0 ? `${(((metrics.missingParty + metrics.missingContactNetwork) / total) * 100).toFixed(1)}%` : "0%"],
      ];
      const csv = bom + [headers.join(","), ...rows.map(r => r.map(c => `"${c}"`).join(","))].join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `reporte_omisiones_${date}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <button
      onClick={handleDownload}
      disabled={downloading}
      className="w-full mt-6 py-3 bg-white dark:bg-[#1c2a47] text-campaign-text dark:text-foreground font-black text-sm rounded-xl border border-red-100 dark:border-[#1e3054] hover:border-red-300 dark:hover:border-[#EF4444]/40 transition-colors shadow-sm disabled:opacity-50 flex items-center justify-center gap-2"
    >
      {downloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
      Descargar Reporte de Omisiones
    </button>
  );
}
