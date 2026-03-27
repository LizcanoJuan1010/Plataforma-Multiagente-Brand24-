"use client";

import { useEffect, useState, useMemo } from "react";
import {
  Radar, Shield, AlertTriangle, Clock, Activity, Zap,
  CalendarDays, Target, TrendingDown, TrendingUp, Gauge,
  BarChart3, Brain, Minus,
} from "lucide-react";
import type {
  CrisisPrediction, BriefWithPrediction, CrisisRisk,
  QuantitativePrediction,
} from "@/types/crisis-predictor";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const alertLevelConfig = {
  verde: { color: "bg-emerald-500", glow: "shadow-emerald-500/30", text: "text-emerald-500", bg: "bg-emerald-500/10", border: "border-emerald-500/20", label: "VERDE — Vigilancia Normal" },
  amarillo: { color: "bg-yellow-500", glow: "shadow-yellow-500/30", text: "text-yellow-500", bg: "bg-yellow-500/10", border: "border-yellow-500/20", label: "AMARILLO — Precaucion" },
  naranja: { color: "bg-orange-500", glow: "shadow-orange-500/30", text: "text-orange-500", bg: "bg-orange-500/10", border: "border-orange-500/20", label: "NARANJA — Alerta" },
  rojo: { color: "bg-red-500", glow: "shadow-red-500/30", text: "text-red-500", bg: "bg-red-500/10", border: "border-red-500/20", label: "ROJO — Crisis Inminente" },
};

const probConfig = {
  alta: { color: "text-red-400", bg: "bg-red-400/10", border: "border-red-400/20" },
  media: { color: "text-yellow-500", bg: "bg-yellow-500/10", border: "border-yellow-500/20" },
  baja: { color: "text-emerald-500", bg: "bg-emerald-500/10", border: "border-emerald-500/20" },
};

function getRiskColor(score: number): string {
  if (score >= 75) return "text-red-500";
  if (score >= 50) return "text-orange-500";
  if (score >= 25) return "text-yellow-500";
  return "text-emerald-500";
}

function getRiskBg(score: number): string {
  if (score >= 75) return "from-red-500 to-red-600";
  if (score >= 50) return "from-orange-500 to-orange-600";
  if (score >= 25) return "from-yellow-500 to-yellow-600";
  return "from-emerald-500 to-emerald-600";
}

function SignalBadge({ value, label }: { value: number; label: string }) {
  const pct = Math.round(value * 100);
  const color = pct >= 70 ? "text-red-400 bg-red-400/10" : pct >= 40 ? "text-yellow-500 bg-yellow-500/10" : "text-emerald-500 bg-emerald-500/10";
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${color}`}>
      {label}: {pct}%
    </span>
  );
}

export default function PredictorCrisisPage() {
  const [prediction, setPrediction] = useState<CrisisPrediction | null>(null);
  const [quantitative, setQuantitative] = useState<QuantitativePrediction | null>(null);
  const [briefs, setBriefs] = useState<BriefWithPrediction[]>([]);
  const [loading, setLoading] = useState(true);
  const [briefDate, setBriefDate] = useState<string>("");

  useEffect(() => {
    // Fetch quantitative prediction + latest brief in parallel
    Promise.all([
      fetch(`${PALOMA_OS_URL}/api/prediction/current`).then((r) => r.json()).catch(() => null),
      fetch(`${PALOMA_OS_URL}/api/briefs?limit=7`).then((r) => r.json()).catch(() => []),
    ]).then(async ([predData, briefsList]) => {
      if (predData && predData.risk_score !== undefined) {
        setQuantitative(predData);
      }
      if (Array.isArray(briefsList) && briefsList.length > 0) {
        setBriefs(briefsList);
        const latestId = briefsList[0]?.id;
        if (latestId) {
          try {
            const full = await fetch(`${PALOMA_OS_URL}/api/briefs/${latestId}`).then((r) => r.json());
            if (full?.data?.prediccion_crisis) {
              setPrediction(full.data.prediccion_crisis);
              setBriefDate(full.date || "");
            }
          } catch { /* ignore */ }
        }
      }
      setLoading(false);
    });
  }, []);

  const q = quantitative;
  const riskScore = q?.risk_score ?? 0;
  const level = q?.nivel_alerta || prediction?.nivel_alerta || "verde";
  const levelCfg = alertLevelConfig[level] || alertLevelConfig.verde;

  const riskCounts = useMemo(() => {
    if (!prediction?.top_riesgos) return { alta: 0, media: 0, baja: 0 };
    let alta = 0, media = 0, baja = 0;
    for (const r of prediction.top_riesgos) {
      if (r.probabilidad === "alta") alta++;
      else if (r.probabilidad === "media") media++;
      else baja++;
    }
    return { alta, media, baja };
  }, [prediction]);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-campaign-yellow/10 border border-campaign-yellow/20 flex items-center justify-center">
              <Radar size={20} className="text-campaign-yellow" />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-campaign-yellow">Agente Predictor — Motor SOTA</p>
              <h1 className="text-2xl font-black text-campaign-text dark:text-white tracking-tight">
                Predictor de Crisis
              </h1>
            </div>
          </div>
          <p className="text-sm text-campaign-text-sec dark:text-slate-400 mt-1 max-w-3xl">
            CUSUM + EWMA + Sentiment Velocity + R0 Virality + Isolation Forest → Composite Risk Score
          </p>
        </div>
        {q?.generated_at && (
          <div className="text-right">
            <span className="text-[10px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider">
              Ultima prediccion
            </span>
            <p className="text-xs text-campaign-text dark:text-slate-300 font-medium">
              {new Date(q.generated_at).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" })}
            </p>
          </div>
        )}
      </div>

      {/* Risk Score Hero + Alert Level */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Risk Score Gauge */}
        <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-6 flex flex-col items-center justify-center">
          <p className="text-[10px] font-black uppercase tracking-widest text-campaign-text-sec dark:text-slate-500 mb-3">Risk Score</p>
          <div className="relative w-32 h-32">
            <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
              <circle cx="60" cy="60" r="52" fill="none" stroke="currentColor" strokeWidth="8" className="text-gray-100 dark:text-[#1e3054]" />
              <circle
                cx="60" cy="60" r="52" fill="none"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={`${(riskScore / 100) * 327} 327`}
                className={getRiskColor(riskScore)}
                stroke="currentColor"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className={`text-3xl font-black ${getRiskColor(riskScore)}`}>
                {loading ? "..." : Math.round(riskScore)}
              </span>
              <span className="text-[9px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase">/100</span>
            </div>
          </div>
          <p className={`text-xs font-black uppercase tracking-wider mt-3 ${levelCfg.text}`}>
            {level.toUpperCase()}
          </p>
        </div>

        {/* Alert Level Banner */}
        <div className={`md:col-span-2 ${levelCfg.bg} border ${levelCfg.border} rounded-2xl p-6 flex items-center gap-5`}>
          <div className={`w-14 h-14 rounded-full ${levelCfg.color} shadow-lg ${levelCfg.glow} flex items-center justify-center flex-shrink-0`}>
            <Shield size={24} className="text-white" />
          </div>
          <div className="flex-1">
            <p className={`text-sm font-black uppercase tracking-wider ${levelCfg.text}`}>
              {levelCfg.label}
            </p>
            <p className="text-sm text-campaign-text dark:text-slate-300 mt-1">
              {loading ? "Cargando prediccion..." : prediction?.resumen_nivel || "Generando prediccion cuantitativa..."}
            </p>
            {q?.data_summary && (
              <div className="flex flex-wrap gap-3 mt-3">
                <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
                  <strong>{q.data_summary.total_mentions_24h}</strong> menciones 24h
                </span>
                <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
                  <strong>{q.data_summary.negative_mentions_24h}</strong> negativas
                </span>
                <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
                  <strong>{q.data_summary.active_alerts}</strong> alertas activas
                </span>
                <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
                  <strong>{q.data_summary.sentiment_days}</strong> dias de datos
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Quantitative Indicators Grid */}
      {q?.indicators && (
        <section>
          <h2 className="text-lg font-black text-campaign-text dark:text-white mb-3 flex items-center gap-2">
            <Gauge size={18} className="text-campaign-primary" />
            Indicadores Cuantitativos (SOTA)
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {/* CUSUM */}
            <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">CUSUM Volumen</span>
                {q.indicators.cusum?.anomaly
                  ? <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-red-400/10 text-red-400">ANOMALIA</span>
                  : <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500">NORMAL</span>
                }
              </div>
              <p className={`text-2xl font-black ${q.indicators.cusum?.anomaly ? "text-red-400" : "text-campaign-text dark:text-white"}`}>
                {q.indicators.cusum?.latest_zscore?.toFixed(1) ?? "0"}σ
              </p>
              <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 mt-1">
                Z-score · Base: {q.indicators.cusum?.baseline_mean?.toFixed(0) ?? "?"} menciones/dia
              </p>
              <div className="mt-2">
                <SignalBadge value={q.indicators.cusum?.score ?? 0} label="Score" />
              </div>
            </div>

            {/* EWMA Sentiment */}
            <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">EWMA Sentimiento</span>
                {q.indicators.ewma?.anomaly
                  ? <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-red-400/10 text-red-400">DRIFT</span>
                  : <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500">NORMAL</span>
                }
              </div>
              <p className={`text-2xl font-black ${q.indicators.ewma?.anomaly ? "text-red-400" : "text-campaign-text dark:text-white"}`}>
                {((q.indicators.ewma?.ewma_value ?? 0) * 100).toFixed(1)}%
              </p>
              <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 mt-1">
                Ratio negativo EWMA · Limite: {((q.indicators.ewma?.upper_limit ?? 0) * 100).toFixed(1)}%
              </p>
              <div className="mt-2">
                <SignalBadge value={q.indicators.ewma?.score ?? 0} label="Score" />
              </div>
            </div>

            {/* Sentiment Velocity */}
            <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">Velocidad Sentimiento</span>
                {q.indicators.sentiment_velocity?.trend === "deteriorating"
                  ? <TrendingDown size={14} className="text-red-400" />
                  : q.indicators.sentiment_velocity?.trend === "improving"
                    ? <TrendingUp size={14} className="text-emerald-500" />
                    : <Minus size={14} className="text-slate-400" />
                }
              </div>
              <p className={`text-2xl font-black ${
                q.indicators.sentiment_velocity?.trend === "deteriorating" ? "text-red-400" :
                q.indicators.sentiment_velocity?.trend === "improving" ? "text-emerald-500" :
                "text-campaign-text dark:text-white"
              }`}>
                {q.indicators.sentiment_velocity?.trend === "deteriorating" ? "↓" :
                 q.indicators.sentiment_velocity?.trend === "improving" ? "↑" : "→"}{" "}
                {q.indicators.sentiment_velocity?.acceleration_zscore?.toFixed(1) ?? "0"}σ
              </p>
              <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 mt-1">
                Aceleracion · Tendencia: {q.indicators.sentiment_velocity?.trend ?? "stable"}
              </p>
              <div className="mt-2">
                <SignalBadge value={q.indicators.sentiment_velocity?.score ?? 0} label="Score" />
              </div>
            </div>

            {/* R0 Virality */}
            <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">R₀ Viralidad</span>
                <span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${
                  q.indicators.virality_r0?.status === "crisis" ? "bg-red-400/10 text-red-400" :
                  q.indicators.virality_r0?.status === "viral" ? "bg-orange-500/10 text-orange-500" :
                  q.indicators.virality_r0?.status === "growing" ? "bg-yellow-500/10 text-yellow-500" :
                  "bg-emerald-500/10 text-emerald-500"
                }`}>
                  {(q.indicators.virality_r0?.status ?? "stable").toUpperCase()}
                </span>
              </div>
              <p className={`text-2xl font-black ${
                (q.indicators.virality_r0?.r0 ?? 0) > 1.5 ? "text-red-400" :
                (q.indicators.virality_r0?.r0 ?? 0) > 1.0 ? "text-yellow-500" :
                "text-campaign-text dark:text-white"
              }`}>
                {q.indicators.virality_r0?.r0?.toFixed(2) ?? "0.00"}
              </p>
              <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 mt-1">
                Tasa reproduccion · {q.indicators.virality_r0?.doubling_time_hours
                  ? `Duplicacion: ${q.indicators.virality_r0.doubling_time_hours}h`
                  : "Sin crecimiento exponencial"}
              </p>
              <div className="mt-2">
                <SignalBadge value={q.indicators.virality_r0?.score ?? 0} label="Score" />
              </div>
            </div>

            {/* Isolation Forest */}
            <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">Isolation Forest</span>
                {q.indicators.isolation_forest?.anomaly
                  ? <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-red-400/10 text-red-400">ANOMALIA</span>
                  : <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500">NORMAL</span>
                }
              </div>
              <p className={`text-2xl font-black ${q.indicators.isolation_forest?.anomaly ? "text-red-400" : "text-campaign-text dark:text-white"}`}>
                P{q.indicators.isolation_forest?.percentile?.toFixed(0) ?? "50"}
              </p>
              <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 mt-1">
                Percentil anomalia multidimensional
              </p>
              <div className="mt-2">
                <SignalBadge value={q.indicators.isolation_forest?.anomaly_score ?? 0} label="Score" />
              </div>
            </div>

            {/* Composite Breakdown */}
            <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-xl p-4">
              <span className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">Composicion del Score</span>
              <div className="mt-3 space-y-1.5">
                {q.composite_breakdown && Object.entries(q.composite_breakdown).map(([key, val]) => {
                  const contribution = (val as { contribution: number }).contribution;
                  const weight = (val as { weight: number }).weight;
                  const barWidth = Math.min(100, Math.max(2, contribution));
                  return (
                    <div key={key} className="flex items-center gap-2">
                      <span className="text-[9px] text-campaign-text-sec dark:text-slate-500 w-14 truncate font-medium">{key.replace("_", " ")}</span>
                      <div className="flex-1 h-2 bg-gray-100 dark:bg-[#1e3054] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full bg-gradient-to-r ${getRiskBg(contribution / weight)}`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                      <span className="text-[9px] font-bold text-campaign-text dark:text-slate-400 w-8 text-right">{contribution.toFixed(0)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Top Riesgos */}
      <section>
        <h2 className="text-lg font-black text-campaign-text dark:text-white mb-3 flex items-center gap-2">
          <Target size={18} className="text-red-400" />
          Riesgos Identificados
        </h2>
        {prediction?.top_riesgos && prediction.top_riesgos.length > 0 ? (
          <div className="space-y-2">
            {prediction.top_riesgos.map((risk: CrisisRisk, i: number) => {
              const pc = probConfig[risk.probabilidad] || probConfig.media;
              return (
                <div key={i} className="flex items-start gap-4 bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-xl px-5 py-4">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-campaign-text dark:text-white">{risk.riesgo}</p>
                    <div className="flex items-center gap-4 mt-1.5">
                      <span className="text-[10px] text-campaign-text-sec dark:text-slate-500 flex items-center gap-1">
                        <Activity size={10} /> Fuente: {risk.fuente || "N/A"}
                      </span>
                      <span className="text-[10px] text-campaign-text-sec dark:text-slate-500 flex items-center gap-1">
                        <Clock size={10} /> Ventana: {risk.ventana_accion || "N/A"}
                      </span>
                    </div>
                  </div>
                  <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${pc.color} ${pc.bg} border ${pc.border} shrink-0`}>
                    {risk.probabilidad}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white dark:bg-[#0f1729] border border-dashed border-gray-200 dark:border-[#1e3054] rounded-2xl p-8 text-center">
            <Shield size={32} className="text-emerald-400 mx-auto mb-3" />
            <p className="text-sm font-bold text-campaign-text dark:text-slate-400">
              {loading ? "Cargando riesgos..." : "Sin riesgos identificados"}
            </p>
            <p className="text-xs text-campaign-text-sec dark:text-slate-500 mt-1">
              El predictor analiza riesgos como parte del briefing diario.
            </p>
          </div>
        )}
      </section>

      {/* Senales Debiles */}
      {prediction?.senales_debiles && prediction.senales_debiles.length > 0 && (
        <section>
          <h2 className="text-lg font-black text-campaign-text dark:text-white mb-3 flex items-center gap-2">
            <Zap size={18} className="text-yellow-500" />
            Senales Debiles Detectadas
          </h2>
          <div className="flex flex-wrap gap-2">
            {prediction.senales_debiles.map((senal: string, i: number) => (
              <span key={i} className="px-4 py-2 bg-yellow-50 dark:bg-yellow-500/10 border border-yellow-200 dark:border-yellow-500/20 rounded-xl text-xs font-semibold text-yellow-700 dark:text-yellow-400">
                <Zap size={10} className="inline mr-1" />
                {senal}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Fechas Sensibles + Escenario */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {prediction?.fechas_sensibles && prediction.fechas_sensibles.length > 0 && (
          <section>
            <h2 className="text-lg font-black text-campaign-text dark:text-white mb-3 flex items-center gap-2">
              <CalendarDays size={18} className="text-orange-500" />
              Fechas Sensibles
            </h2>
            <div className="space-y-2">
              {prediction.fechas_sensibles.map((fecha: string, i: number) => (
                <div key={i} className="flex items-center gap-3 bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-xl px-4 py-3">
                  <CalendarDays size={14} className="text-orange-500 shrink-0" />
                  <span className="text-xs text-campaign-text dark:text-slate-300 font-medium">{fecha}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {prediction?.escenario_principal && (
          <section>
            <h2 className="text-lg font-black text-campaign-text dark:text-white mb-3 flex items-center gap-2">
              <AlertTriangle size={18} className="text-campaign-primary" />
              Escenario Mas Probable
            </h2>
            <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-6">
              <div className="flex items-center gap-3 mb-3">
                <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-campaign-primary/10 text-campaign-primary border border-campaign-primary/20">
                  {prediction.escenario_principal.tipo}
                </span>
                <span className="text-xs font-bold text-campaign-text-sec dark:text-slate-400">
                  Probabilidad: {prediction.escenario_principal.probabilidad}
                </span>
              </div>
              <p className="text-sm text-campaign-text dark:text-slate-300 leading-relaxed">
                {prediction.escenario_principal.descripcion}
              </p>
            </div>
          </section>
        )}
      </div>

      {/* Historial */}
      {briefs.length > 1 && (
        <section>
          <h2 className="text-lg font-black text-campaign-text dark:text-white mb-3">
            Historial de Briefings Recientes
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {briefs.slice(0, 6).map((b) => {
              const sem = b.data?.semaforo || "verde";
              const semCfg = alertLevelConfig[sem as keyof typeof alertLevelConfig] || alertLevelConfig.verde;
              return (
                <div key={b.id} className="flex items-center gap-3 bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-xl px-4 py-3">
                  <span className={`w-3 h-3 rounded-full ${semCfg.color} shrink-0`} />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-campaign-text dark:text-white">{b.date}</p>
                    <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 truncate">
                      Semaforo: {sem.toUpperCase()}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
