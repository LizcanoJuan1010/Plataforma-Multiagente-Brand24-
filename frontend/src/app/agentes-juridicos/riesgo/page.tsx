"use client";

import { useEffect, useState } from "react";
import { ShieldCheck, UserCheck, Zap, Lock, Eye } from "lucide-react";

const PALOMA_OS_URL = "";

const riesgos: { titulo: string; categoria: string; catColor: string; probabilidad: string; impacto: string; riesgoColor: string; estado: string; descripcion: string; recomendacion: string }[] = [];

const principios = [
  { icon: UserCheck, title: "IA asiste, abogado decide", desc: "Toda recomendacion requiere validacion humana antes de cualquier accion." },
  { icon: Zap, title: "Velocidad sin imprudencia", desc: "Primer borrador en 15 min, pero aprobacion obligatoria antes de actuar." },
  { icon: Lock, title: "Confidencialidad absoluta", desc: "Encriptacion E2E, acceso restringido solo al equipo juridico autorizado." },
  { icon: Eye, title: "Proactivo, no reactivo", desc: "Anticipar riesgos antes de que escalen a crisis publica o legal." },
];

interface LegalStats {
  riesgos_activos: number;
  riesgos_criticos: number;
}

export default function RiesgoLegalPage() {
  const [liveRisks, setLiveRisks] = useState<typeof riesgos>([]);
  const [stats, setStats] = useState<LegalStats | null>(null);

  useEffect(() => {
    fetch(`${PALOMA_OS_URL}/api/legal/stats`)
      .then((r) => r.json())
      .then((data) => setStats(data))
      .catch(() => {});
    fetch(`${PALOMA_OS_URL}/api/legal/risks?limit=10`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          const catColors: Record<string, string> = { penal: "bg-red-500", electoral: "bg-blue-500", administrativo: "bg-purple-500", disciplinario: "bg-amber-500", civil: "bg-gray-500" };
          const mapped = data.map((r: Record<string, string>) => ({
            titulo: r.titulo || "",
            categoria: (r.categoria || "").charAt(0).toUpperCase() + (r.categoria || "").slice(1),
            catColor: catColors[r.categoria] || "bg-gray-500",
            probabilidad: (r.probabilidad || "").charAt(0).toUpperCase() + (r.probabilidad || "").slice(1),
            impacto: (r.impacto || "").charAt(0).toUpperCase() + (r.impacto || "").slice(1),
            riesgoColor: r.probabilidad === "alta" && r.impacto === "alto" ? "bg-red-500" : r.probabilidad === "alta" || r.impacto === "alto" ? "bg-orange-500" : r.probabilidad === "media" ? "bg-yellow-500" : "bg-emerald-500",
            estado: (r.estado || "").charAt(0).toUpperCase() + (r.estado || "").slice(1),
            descripcion: r.descripcion || "",
            recomendacion: r.recomendacion_ia || "",
          }));
          setLiveRisks(mapped);
        }
      })
      .catch(() => {});
  }, []);

  const displayRisks = liveRisks;

  return (
    <div className="max-w-7xl mx-auto space-y-8">
      {/* Header */}
      <div>
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl bg-campaign-primary/10 border border-campaign-primary/20 flex items-center justify-center">
            <span className="text-sm font-black text-campaign-primary">02</span>
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-campaign-yellow">Modulo 02 — Escudo Legal</p>
            <h1 className="text-2xl font-black text-campaign-text dark:text-white tracking-tight">
              Analisis de Riesgo Legal
            </h1>
          </div>
        </div>
        <p className="text-sm text-campaign-text-sec dark:text-slate-400 mt-2 max-w-3xl">
          Evalua la probabilidad e impacto de cada riesgo juridico identificado. Clasifica, prioriza y genera recomendaciones con IA para el equipo legal.
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5 text-center">
          <p className="text-2xl font-black text-campaign-text dark:text-white">{stats?.riesgos_activos ?? "—"}</p>
          <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">Riesgos activos</p>
        </div>
        <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5 text-center">
          <p className="text-2xl font-black text-red-400">{stats?.riesgos_criticos ?? "—"}</p>
          <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">Criticos</p>
        </div>
      </div>

      {/* Matriz de Riesgo */}
      <section>
        <h2 className="text-lg font-black text-campaign-text dark:text-white mb-4">Matriz de Riesgo</h2>
        <div className="space-y-3">
          {displayRisks.map((r, i) => (
            <div key={i} className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-xl p-5">
              <div className="flex items-center gap-2 flex-wrap mb-2">
                <span className={`${r.catColor} text-white text-[9px] font-black px-2 py-0.5 rounded-full uppercase`}>{r.categoria}</span>
                <div className="flex items-center gap-1.5">
                  <span className={`w-2.5 h-2.5 rounded-full ${r.riesgoColor}`} />
                  <span className="text-[10px] font-bold text-campaign-text-sec dark:text-slate-500">
                    P: {r.probabilidad} · I: {r.impacto}
                  </span>
                </div>
                <span className="text-[9px] font-black uppercase tracking-widest text-campaign-text-sec dark:text-slate-600 bg-gray-100 dark:bg-[#1e3054] px-2 py-0.5 rounded-full">{r.estado}</span>
              </div>
              <h3 className="font-black text-sm text-campaign-text dark:text-white">{r.titulo}</h3>
              <p className="text-xs text-campaign-text-sec dark:text-slate-500 mt-1">{r.descripcion}</p>
              <div className="mt-3 bg-campaign-primary/5 dark:bg-campaign-primary/10 border border-campaign-primary/10 rounded-lg p-3">
                <p className="text-[10px] font-black uppercase tracking-widest text-campaign-primary mb-1">Recomendacion IA</p>
                <p className="text-xs text-campaign-text dark:text-slate-300">{r.recomendacion}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Principios */}
      <section>
        <h2 className="text-lg font-black text-campaign-text dark:text-white mb-4">Principios Clave</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {principios.map((p) => {
            const Icon = p.icon;
            return (
              <div key={p.title} className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-xl p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Icon size={16} className="text-campaign-yellow" />
                  <h3 className="font-black text-xs text-campaign-text dark:text-white">{p.title}</h3>
                </div>
                <p className="text-[11px] text-campaign-text-sec dark:text-slate-500">{p.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {displayRisks.length === 0 && (
        <div className="bg-white dark:bg-[#0f1729] border border-dashed border-gray-200 dark:border-[#1e3054] rounded-2xl p-8 text-center">
          <ShieldCheck size={32} className="text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-bold text-campaign-text dark:text-slate-400">Sin riesgos legales registrados</p>
          <p className="text-xs text-campaign-text-sec dark:text-slate-500 mt-1">
            Los riesgos se registraran aqui cuando el equipo juridico los identifique a traves del agente.
          </p>
        </div>
      )}
    </div>
  );
}
