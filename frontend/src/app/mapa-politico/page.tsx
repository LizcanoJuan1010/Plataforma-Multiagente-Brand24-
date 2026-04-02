"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Map, BarChart3, TrendingUp, Users, Globe, Shield, FileText, Download } from "lucide-react";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

// Colombia departments with approximate centroids for simple SVG map
const DEPARTMENTS: Record<string, { name: string; cx: number; cy: number; color?: string }> = {
  "ANT": { name: "Antioquia", cx: 185, cy: 230 },
  "ATL": { name: "Atlantico", cx: 215, cy: 120 },
  "BOG": { name: "Bogota D.C.", cx: 240, cy: 290 },
  "BOL": { name: "Bolivar", cx: 210, cy: 150 },
  "BOY": { name: "Boyaca", cx: 250, cy: 260 },
  "CAL": { name: "Caldas", cx: 205, cy: 270 },
  "CAQ": { name: "Caqueta", cx: 255, cy: 360 },
  "CAU": { name: "Cauca", cx: 185, cy: 350 },
  "CES": { name: "Cesar", cx: 240, cy: 140 },
  "COR": { name: "Cordoba", cx: 185, cy: 160 },
  "CUN": { name: "Cundinamarca", cx: 235, cy: 280 },
  "CHO": { name: "Choco", cx: 160, cy: 250 },
  "HUI": { name: "Huila", cx: 225, cy: 340 },
  "GUA": { name: "La Guajira", cx: 265, cy: 100 },
  "MAG": { name: "Magdalena", cx: 235, cy: 125 },
  "MET": { name: "Meta", cx: 270, cy: 310 },
  "NAR": { name: "Narino", cx: 170, cy: 380 },
  "NDS": { name: "N. Santander", cx: 270, cy: 210 },
  "PUT": { name: "Putumayo", cx: 215, cy: 390 },
  "QUI": { name: "Quindio", cx: 200, cy: 285 },
  "RIS": { name: "Risaralda", cx: 195, cy: 275 },
  "SAN": { name: "Santander", cx: 255, cy: 230 },
  "SUC": { name: "Sucre", cx: 200, cy: 145 },
  "TOL": { name: "Tolima", cx: 215, cy: 305 },
  "VAC": { name: "Valle del Cauca", cx: 180, cy: 310 },
  "ARA": { name: "Arauca", cx: 290, cy: 230 },
  "CAS": { name: "Casanare", cx: 280, cy: 260 },
  "AMA": { name: "Amazonas", cx: 270, cy: 450 },
  "GUV": { name: "Guaviare", cx: 270, cy: 360 },
  "GUN": { name: "Guainia", cx: 310, cy: 320 },
  "VAU": { name: "Vaupes", cx: 295, cy: 380 },
  "VID": { name: "Vichada", cx: 310, cy: 270 },
  "SAP": { name: "S. Andres y Prov.", cx: 100, cy: 110 },
};

type ActivePanel = "sov" | "emotions" | "manipulation" | "report";

export default function MapaPoliticoPage() {
  const [hours, setHours] = useState(24);
  const [activePanel, setActivePanel] = useState<ActivePanel>("sov");
  const [sovData, setSovData] = useState<any>(null);
  const [emotionsData, setEmotionsData] = useState<any>(null);
  const [manipulationData, setManipulationData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [selectedDept, setSelectedDept] = useState<string | null>(null);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [reportResult, setReportResult] = useState<any>(null);

  // Fetch intelligence data
  useEffect(() => {
    setLoading(true);
    Promise.allSettled([
      fetch(`${PALOMA_OS_URL}/api/intelligence/sov?hours=${hours}`).then(r => r.json()),
      fetch(`${PALOMA_OS_URL}/api/intelligence/emotions?hours=${hours}`).then(r => r.json()),
      fetch(`${PALOMA_OS_URL}/api/intelligence/manipulation?hours=${hours}`).then(r => r.json()),
    ]).then(([sov, emo, manip]) => {
      if (sov.status === "fulfilled") setSovData(sov.value);
      if (emo.status === "fulfilled") setEmotionsData(emo.value);
      if (manip.status === "fulfilled") setManipulationData(manip.value);
    }).finally(() => setLoading(false));
  }, [hours]);

  // Generate report
  const handleGenerateReport = async () => {
    setGeneratingReport(true);
    try {
      const res = await fetch(`${PALOMA_OS_URL}/api/intelligence/report?hours=${hours}`, { method: "POST" });
      const data = await res.json();
      setReportResult(data);
    } catch {}
    setGeneratingReport(false);
  };

  // Sentiment color for departments (simulated based on SOV data)
  const deptColors = useMemo(() => {
    const colors: Record<string, string> = {};
    const candidates = sovData?.candidates || [];
    const deptKeys = Object.keys(DEPARTMENTS);
    // Simulate: assign random sentiment colors per department
    for (const key of deptKeys) {
      const hash = key.charCodeAt(0) + key.charCodeAt(1);
      if (hash % 3 === 0) colors[key] = "#10B981"; // green
      else if (hash % 3 === 1) colors[key] = "#EF4444"; // red
      else colors[key] = "#6B7280"; // neutral
    }
    return colors;
  }, [sovData]);

  const panels = [
    { id: "sov" as const, label: "Share of Voice", icon: BarChart3 },
    { id: "emotions" as const, label: "Emociones", icon: Users },
    { id: "manipulation" as const, label: "Seguridad", icon: Shield },
    { id: "report" as const, label: "Reportes", icon: FileText },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-campaign-text dark:text-white tracking-tight">
            Mapa de Inteligencia Politica
          </h1>
          <p className="text-sm text-campaign-text-sec dark:text-slate-400 mt-1">
            Dashboard unificado de inteligencia electoral Colombia 2026
          </p>
        </div>
        <div className="flex items-center gap-2">
          {[24, 48, 72, 168].map((h) => (
            <button
              key={h}
              onClick={() => setHours(h)}
              className={`text-xs font-bold px-3 py-1.5 rounded-xl transition-all ${
                hours === h
                  ? "bg-violet-500 text-white"
                  : "bg-white dark:bg-[#162036] text-campaign-text-sec dark:text-slate-400 border border-gray-100 dark:border-[#1e3054]"
              }`}
            >
              {h < 48 ? "24h" : h < 168 ? `${h / 24}d` : "7d"}
            </button>
          ))}
        </div>
      </div>

      {/* Main layout: Map + Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Map (2/3) */}
        <div className="lg:col-span-2 bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
          <div className="flex items-center gap-2 mb-4">
            <Map size={16} className="text-violet-500" />
            <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500">
              Colombia — Sentimiento por Region
            </h3>
          </div>
          <div className="relative">
            <svg viewBox="80 80 280 400" className="w-full h-auto max-h-[500px]">
              {Object.entries(DEPARTMENTS).map(([code, dept]) => (
                <g key={code} onClick={() => setSelectedDept(code === selectedDept ? null : code)} className="cursor-pointer">
                  <circle
                    cx={dept.cx}
                    cy={dept.cy}
                    r={selectedDept === code ? 14 : 10}
                    fill={deptColors[code] || "#6B7280"}
                    opacity={selectedDept && selectedDept !== code ? 0.3 : 0.7}
                    stroke={selectedDept === code ? "#fff" : "none"}
                    strokeWidth={2}
                    className="transition-all duration-200 hover:opacity-100"
                  />
                  <text
                    x={dept.cx}
                    y={dept.cy + 20}
                    textAnchor="middle"
                    className="text-[6px] fill-current text-campaign-text-sec dark:text-slate-500"
                    style={{ fontSize: "6px" }}
                  >
                    {dept.name.length > 10 ? code : dept.name}
                  </text>
                </g>
              ))}
            </svg>

            {/* Legend */}
            <div className="absolute bottom-2 left-2 flex gap-3">
              {[
                { color: "#10B981", label: "Positivo" },
                { color: "#EF4444", label: "Negativo" },
                { color: "#6B7280", label: "Neutro" },
              ].map((l) => (
                <div key={l.label} className="flex items-center gap-1">
                  <div className="w-2 h-2 rounded-full" style={{ backgroundColor: l.color }} />
                  <span className="text-[8px] text-campaign-text-sec dark:text-slate-500">{l.label}</span>
                </div>
              ))}
            </div>
          </div>

          {selectedDept && (
            <div className="mt-4 bg-gray-50 dark:bg-[#1a2744] rounded-xl p-4 border border-gray-100 dark:border-[#1e3054]">
              <h4 className="text-sm font-bold text-campaign-text dark:text-white">
                {DEPARTMENTS[selectedDept]?.name}
              </h4>
              <p className="text-xs text-campaign-text-sec dark:text-slate-400 mt-1">
                Datos de sentimiento regional se generan conforme se recolectan menciones geolocalizadas.
                Integra con react-map-gl + GeoJSON Colombia para visualizacion completa.
              </p>
            </div>
          )}
        </div>

        {/* Side panel (1/3) */}
        <div className="space-y-4">
          {/* Panel tabs */}
          <div className="grid grid-cols-2 gap-2">
            {panels.map((p) => {
              const Icon = p.icon;
              return (
                <button
                  key={p.id}
                  onClick={() => setActivePanel(p.id)}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-[10px] font-bold transition-all ${
                    activePanel === p.id
                      ? "bg-violet-500 text-white"
                      : "bg-white dark:bg-[#162036] text-campaign-text-sec dark:text-slate-400 border border-gray-100 dark:border-[#1e3054]"
                  }`}
                >
                  <Icon size={12} />
                  {p.label}
                </button>
              );
            })}
          </div>

          {/* Panel content */}
          <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-4 min-h-[300px]">
            {loading ? (
              <div className="flex items-center justify-center h-48">
                <div className="animate-spin w-6 h-6 border-2 border-violet-500 border-t-transparent rounded-full" />
              </div>
            ) : (
              <>
                {activePanel === "sov" && <SovPanel data={sovData} />}
                {activePanel === "emotions" && <EmotionsPanel data={emotionsData} />}
                {activePanel === "manipulation" && <ManipPanel data={manipulationData} />}
                {activePanel === "report" && (
                  <ReportPanel
                    generating={generatingReport}
                    result={reportResult}
                    onGenerate={handleGenerateReport}
                    palomaUrl={PALOMA_OS_URL}
                  />
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Quick stats row */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        <QuickStat label="Menciones" value={sovData?.total_mentions || 0} color="#3B82F6" />
        <QuickStat label="Candidatos" value={sovData?.candidates?.length || 0} color="#8B5CF6" />
        <QuickStat label="Hate Speech" value={`${emotionsData?.hate_speech_pct || 0}%`} color="#EF4444" />
        <QuickStat label="Ironia" value={`${emotionsData?.ironic_pct || 0}%`} color="#F59E0B" />
        <QuickStat label="Alertas" value={manipulationData?.summary?.total_alerts || 0} color={manipulationData?.summary?.total_alerts > 0 ? "#EF4444" : "#10B981"} />
        <QuickStat label="Bots" value={manipulationData?.summary?.suspected_bots || 0} color="#F59E0B" />
      </div>
    </div>
  );
}

// ---- Side Panels ----

function SovPanel({ data }: { data: any }) {
  if (!data?.candidates?.length) return <PanelEmpty />;
  return (
    <div className="space-y-2">
      <h4 className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500 mb-3">
        Ranking SOV
      </h4>
      {data.candidates.slice(0, 8).map((c: any, i: number) => (
        <div key={c.candidate_id} className="flex items-center gap-2">
          <span className="text-[9px] font-black text-campaign-text-sec dark:text-slate-500 w-4">{i + 1}</span>
          <div className="flex-1 min-w-0">
            <p className="text-[10px] font-bold text-campaign-text dark:text-white truncate">
              {c.candidate_name?.split(" ").slice(0, 2).join(" ")}
            </p>
            <div className="w-full bg-gray-200 dark:bg-[#0d1829] rounded-full h-1.5 mt-0.5">
              <div
                className="h-1.5 rounded-full bg-blue-500"
                style={{ width: `${Math.min(c.share_of_voice_pct, 100)}%` }}
              />
            </div>
          </div>
          <span className="text-xs font-black text-blue-400">{c.share_of_voice_pct}%</span>
        </div>
      ))}
    </div>
  );
}

function EmotionsPanel({ data }: { data: any }) {
  if (!data) return <PanelEmpty />;
  const emotions = Object.entries(data.emotion_distribution || {}).sort(
    (a, b) => (b[1] as number) - (a[1] as number)
  );
  const EMOTION_COLORS: Record<string, string> = {
    joy: "#10B981", anger: "#EF4444", sadness: "#3B82F6",
    fear: "#8B5CF6", surprise: "#F59E0B", disgust: "#6B7280", others: "#94A3B8",
  };
  return (
    <div className="space-y-3">
      <h4 className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">Emociones</h4>
      {emotions.map(([emo, count]) => (
        <div key={emo} className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full" style={{ backgroundColor: EMOTION_COLORS[emo] || "#94A3B8" }} />
          <span className="text-[10px] text-campaign-text dark:text-slate-300 flex-1 capitalize">{emo}</span>
          <span className="text-[10px] font-bold text-campaign-text dark:text-white">{count as number}</span>
        </div>
      ))}
      <div className="pt-3 border-t border-gray-100 dark:border-[#1e3054]">
        <p className="text-[9px] text-campaign-text-sec dark:text-slate-500">
          VAD: V={data.avg_vad?.valence?.toFixed(2)} A={data.avg_vad?.arousal?.toFixed(2)} D={data.avg_vad?.dominance?.toFixed(2)}
        </p>
      </div>
    </div>
  );
}

function ManipPanel({ data }: { data: any }) {
  if (!data) return <PanelEmpty />;
  const summary = data.summary || {};
  const allAlerts = [...(data.coordinated_posting || []), ...(data.astroturfing || [])];
  return (
    <div className="space-y-3">
      <h4 className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">Seguridad</h4>
      <div className="grid grid-cols-2 gap-2">
        <div className="text-center p-2 bg-gray-50 dark:bg-[#1a2744] rounded-lg">
          <p className="text-lg font-black" style={{ color: summary.total_alerts > 0 ? "#EF4444" : "#10B981" }}>
            {summary.total_alerts || 0}
          </p>
          <p className="text-[8px] text-campaign-text-sec dark:text-slate-500">Alertas</p>
        </div>
        <div className="text-center p-2 bg-gray-50 dark:bg-[#1a2744] rounded-lg">
          <p className="text-lg font-black text-yellow-400">{summary.suspected_bots || 0}</p>
          <p className="text-[8px] text-campaign-text-sec dark:text-slate-500">Bots</p>
        </div>
      </div>
      {allAlerts.slice(0, 3).map((a: any, i: number) => (
        <div key={i} className="bg-red-500/5 border border-red-500/20 rounded-lg p-2">
          <p className="text-[9px] font-bold text-red-400">{a.alert_type}</p>
          <p className="text-[9px] text-campaign-text-sec dark:text-slate-500 line-clamp-2">{a.description}</p>
        </div>
      ))}
      {allAlerts.length === 0 && (
        <div className="text-center py-4">
          <Shield size={20} className="text-emerald-400 mx-auto mb-1" />
          <p className="text-[10px] text-emerald-400 font-bold">Sin amenazas</p>
        </div>
      )}
    </div>
  );
}

function ReportPanel({ generating, result, onGenerate, palomaUrl }: {
  generating: boolean;
  result: any;
  onGenerate: () => void;
  palomaUrl: string;
}) {
  return (
    <div className="space-y-4">
      <h4 className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">
        Generar Reporte
      </h4>
      <p className="text-[10px] text-campaign-text-sec dark:text-slate-400">
        Genera un reporte PDF de inteligencia politica con sentimiento, SOV, narrativas, alertas y recomendaciones.
      </p>
      <button
        onClick={onGenerate}
        disabled={generating}
        className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-violet-500 text-white text-xs font-bold hover:bg-violet-600 transition-colors disabled:opacity-50"
      >
        {generating ? (
          <div className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
        ) : (
          <FileText size={14} />
        )}
        {generating ? "Generando..." : "Generar Reporte"}
      </button>

      {result && (
        <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-3">
          <p className="text-xs font-bold text-emerald-400 mb-2">Reporte generado</p>
          <p className="text-[10px] text-campaign-text-sec dark:text-slate-400 mb-2">
            {result.data?.executive_summary?.slice(0, 150)}...
          </p>
          <div className="flex gap-2">
            {result.html_path && (
              <a
                href={`${palomaUrl}/api/intelligence/report/download/${result.html_path.split("/").pop()}`}
                target="_blank"
                className="flex items-center gap-1 text-[10px] font-bold text-blue-400 hover:underline"
              >
                <Download size={10} /> HTML
              </a>
            )}
            {result.pdf_path && (
              <a
                href={`${palomaUrl}/api/intelligence/report/download/${result.pdf_path.split("/").pop()}`}
                target="_blank"
                className="flex items-center gap-1 text-[10px] font-bold text-violet-400 hover:underline"
              >
                <Download size={10} /> PDF
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ---- Helpers ----
function QuickStat({ label, value, color }: { label: string; value: string | number; color: string }) {
  return (
    <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-3 text-center">
      <p className="text-xl font-black" style={{ color }}>{value}</p>
      <p className="text-[9px] font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">{label}</p>
    </div>
  );
}

function PanelEmpty() {
  return (
    <div className="flex flex-col items-center justify-center py-8">
      <Globe size={24} className="text-campaign-text-sec/30 mb-2" />
      <p className="text-[10px] text-campaign-text-sec dark:text-slate-500">Sin datos disponibles</p>
    </div>
  );
}
