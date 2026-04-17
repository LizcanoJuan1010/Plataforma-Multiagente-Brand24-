"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ComposedChart, Line, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer,
  LineChart,
} from "recharts";
import { TrendingUp, Loader2 } from "lucide-react";
import { CANDIDATE_COLORS, CANDIDATE_LABELS, ALL_CANDIDATE_IDS } from "./CandidateSelector";

interface TimelineDay {
  date: string;
  [candidateId: string]: any; // { interest: number, volume: number }
}

interface TrendsTimelineData {
  timeline: TimelineDay[];
  volume_factor: number;
  note: string;
  updated_at: string;
  error?: string;
}

const API_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

function formatVolume(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

type ViewMode = "volume" | "interest" | "combo";

export function GoogleTrendsTimeline() {
  const [data, setData] = useState<TrendsTimelineData | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>("combo");
  // Para modo combo: seleccionar UN solo candidato (para que las 2 líneas se lean bien)
  const [selectedCandidate, setSelectedCandidate] = useState<string>("");

  useEffect(() => {
    setLoading(true);
    fetch(`${API_URL}/api/social/trends/timeline`)
      .then((r) => r.json())
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // Catalogar candidatos disponibles en el response
  const candidateIds = useMemo(() => {
    const s = new Set<string>();
    for (const day of data?.timeline || []) {
      for (const [k, v] of Object.entries(day)) {
        if (k !== "date" && typeof v === "object" && v !== null) s.add(k);
      }
    }
    return s;
  }, [data]);

  // Modos volume / interest: grafica multi-candidato (una linea por candidato)
  const chartDataMulti = useMemo(() => {
    if (viewMode === "combo") return [];
    return (data?.timeline || []).map((day) => {
      const point: Record<string, number | string> = { date: day.date };
      for (const [key, val] of Object.entries(day)) {
        if (key === "date") continue;
        if (typeof val === "object" && val !== null) {
          point[key] = viewMode === "volume" ? (val.volume || 0) : (val.interest || 0);
        }
      }
      return point;
    });
  }, [data, viewMode]);

  const activeCandidatesMulti = useMemo(() =>
    Array.from(candidateIds).filter((cid) =>
      chartDataMulti.some((d) => (d[cid] as number) > 0)
    ),
    [candidateIds, chartDataMulti]
  );

  // Modo combo: Volumen + Indice del candidato seleccionado, doble eje Y
  const chartDataCombo = useMemo(() => {
    const cid = selectedCandidate || Array.from(candidateIds)[0] || "";
    if (!cid) return [];
    return (data?.timeline || []).map((day) => {
      const v = (day[cid] && typeof day[cid] === "object") ? day[cid] : {};
      return {
        date: day.date,
        volume: v.volume || 0,
        interest: v.interest || 0,
      };
    });
  }, [data, selectedCandidate, candidateIds]);

  // Candidato default para modo combo: el de mayor interés total
  useEffect(() => {
    if (selectedCandidate || !data?.timeline?.length) return;
    const totals: Record<string, number> = {};
    for (const day of data.timeline) {
      for (const [k, v] of Object.entries(day)) {
        if (k === "date" || typeof v !== "object" || !v) continue;
        totals[k] = (totals[k] || 0) + ((v as any).interest || 0);
      }
    }
    const top = Object.entries(totals).sort((a, b) => b[1] - a[1])[0];
    if (top) setSelectedCandidate(top[0]);
  }, [data, selectedCandidate]);

  const hasAnyData = chartDataCombo.some((d) => d.volume > 0 || d.interest > 0)
    || chartDataMulti.length > 0;

  return (
    <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
            <TrendingUp size={16} className="text-emerald-500" />
          </div>
          <div>
            <h3 className="text-sm font-black text-campaign-text dark:text-white">
              Google Trends — Timeline Diaria
            </h3>
            <p className="text-[9px] font-bold text-campaign-text-sec dark:text-slate-500 uppercase tracking-wider">
              {viewMode === "combo" ? "Volumen de búsquedas + Índice de interés (mismo candidato)"
                : viewMode === "volume" ? "Busquedas estimadas por dia"
                : "Indice de interes relativo (0-100)"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 bg-gray-100 dark:bg-[#0f1729] rounded-lg p-0.5">
          {(["combo", "volume", "interest"] as ViewMode[]).map((m) => (
            <button
              key={m}
              onClick={() => setViewMode(m)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                viewMode === m
                  ? "bg-white dark:bg-[#1e3054] text-campaign-text dark:text-white shadow-sm"
                  : "text-campaign-text-sec dark:text-slate-500"
              }`}
            >
              {m === "combo" ? "Volumen vs Índice" : m === "volume" ? "Solo Volumen" : "Solo Índice"}
            </button>
          ))}
        </div>
      </div>

      {/* Selector de candidato — solo en modo combo */}
      {viewMode === "combo" && candidateIds.size > 0 && (
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <span className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">
            Candidato:
          </span>
          {ALL_CANDIDATE_IDS.filter(id => candidateIds.has(id)).map((cid) => (
            <button
              key={cid}
              onClick={() => setSelectedCandidate(cid)}
              className={`text-[10px] font-bold px-2.5 py-1 rounded-full border transition-colors ${
                selectedCandidate === cid
                  ? "border-emerald-500 text-emerald-500 bg-emerald-500/10"
                  : "border-gray-200 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-500 hover:border-emerald-500/50"
              }`}
              style={selectedCandidate === cid ? { borderColor: CANDIDATE_COLORS[cid], color: CANDIDATE_COLORS[cid] } : {}}
            >
              {CANDIDATE_LABELS[cid] || cid}
            </button>
          ))}
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center h-48 gap-2">
          <Loader2 size={16} className="animate-spin text-emerald-500" />
          <span className="text-xs text-campaign-text-sec dark:text-slate-500">
            Consultando Google Trends...
          </span>
        </div>
      )}

      {/* Error */}
      {data?.error && !data.timeline?.length && (
        <div className="flex items-center justify-center h-32 text-xs text-campaign-text-sec dark:text-slate-500">
          {data.error}
        </div>
      )}

      {/* COMBO: Volumen (barras) + Índice (línea) con doble eje Y */}
      {!loading && viewMode === "combo" && chartDataCombo.length > 0 && (
        <>
          <ResponsiveContainer width="100%" height={320}>
            <ComposedChart data={chartDataCombo} margin={{ left: 10, right: 10, top: 5, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e3054" opacity={0.3} />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11, fill: "#94a3b8" }}
                tickFormatter={(v) => {
                  const d = new Date(v);
                  return `${d.getDate()} ${d.toLocaleString("es", { month: "short" })}`;
                }}
              />
              <YAxis
                yAxisId="volume"
                orientation="left"
                tick={{ fontSize: 11, fill: "#10B981" }}
                tickFormatter={formatVolume}
                label={{ value: "Volumen", angle: -90, position: "insideLeft", fill: "#10B981", fontSize: 10 }}
              />
              <YAxis
                yAxisId="interest"
                orientation="right"
                tick={{ fontSize: 11, fill: "#8B5CF6" }}
                domain={[0, 100]}
                label={{ value: "Índice (0-100)", angle: 90, position: "insideRight", fill: "#8B5CF6", fontSize: 10 }}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#162036",
                  border: "1px solid #1e3054",
                  borderRadius: "12px",
                  fontSize: 12,
                }}
                labelFormatter={(label) => {
                  const d = new Date(label);
                  return d.toLocaleDateString("es-CO", { dateStyle: "medium" });
                }}
                formatter={((value: any, name: any) => {
                  if (name === "volume") return [formatVolume(Number(value)) + " búsquedas", "Volumen"];
                  return [Number(value) + " pts", "Índice de interés"];
                }) as any}
              />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Bar yAxisId="volume" dataKey="volume" fill="#10B981" fillOpacity={0.6} name="Volumen" />
              <Line yAxisId="interest" type="monotone" dataKey="interest" stroke="#8B5CF6" strokeWidth={3}
                    dot={{ r: 4, fill: "#8B5CF6" }} name="Índice" />
            </ComposedChart>
          </ResponsiveContainer>

          {data?.note && (
            <p className="text-[9px] text-campaign-text-sec dark:text-slate-500 mt-3 text-center">
              {data.note}
              {" · "} Mostrando: {CANDIDATE_LABELS[selectedCandidate] || selectedCandidate}
            </p>
          )}
        </>
      )}

      {/* MULTI: Una linea por candidato (solo volumen O solo indice) */}
      {!loading && viewMode !== "combo" && chartDataMulti.length > 0 && activeCandidatesMulti.length > 0 && (
        <>
          <ResponsiveContainer width="100%" height={320}>
            <LineChart data={chartDataMulti} margin={{ left: 10, right: 10, top: 5, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e3054" opacity={0.3} />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11, fill: "#94a3b8" }}
                tickFormatter={(v) => {
                  const d = new Date(v);
                  return `${d.getDate()} ${d.toLocaleString("es", { month: "short" })}`;
                }}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "#94a3b8" }}
                tickFormatter={viewMode === "volume" ? formatVolume : (v) => String(v)}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#162036",
                  border: "1px solid #1e3054",
                  borderRadius: "12px",
                  fontSize: 12,
                }}
                labelFormatter={(label) => {
                  const d = new Date(label);
                  return d.toLocaleDateString("es-CO", { dateStyle: "medium" });
                }}
                formatter={((value: any, name: any) => [
                  viewMode === "volume" ? formatVolume(Number(value)) + " busquedas" : Number(value) + " pts",
                  CANDIDATE_LABELS[name] || name,
                ]) as any}
              />
              <Legend
                wrapperStyle={{ fontSize: "10px" }}
                formatter={(value) => CANDIDATE_LABELS[value] || value}
              />
              {activeCandidatesMulti.map((cid) => (
                <Line
                  key={cid}
                  type="monotone"
                  dataKey={cid}
                  stroke={CANDIDATE_COLORS[cid] || "#6B7280"}
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                />
              ))}
            </LineChart>
          </ResponsiveContainer>

          {data?.note && (
            <p className="text-[9px] text-campaign-text-sec dark:text-slate-500 mt-3 text-center">
              {data.note}
            </p>
          )}
        </>
      )}

      {/* No data */}
      {!loading && !hasAnyData && !data?.error && (
        <div className="flex items-center justify-center h-32 text-xs text-campaign-text-sec dark:text-slate-500">
          Sin datos de timeline
        </div>
      )}
    </div>
  );
}
