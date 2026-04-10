"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  X, MapPin, Loader2, RefreshCw, Shield, Users, Briefcase,
  TrendingUp, ExternalLink, AlertTriangle, CheckCircle, XCircle,
  Newspaper, Link2, Clock,
} from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import { NormalizedPoliticalRecord } from "@/lib/dataMapper";
import { IAProfile } from "@/types/profiler";
import { InfluenceGauge } from "./InfluenceGauge";
import { apiUrl } from "@/lib/apiBase";

interface ProfileCardProps {
  record: NormalizedPoliticalRecord;
  cachedProfile?: IAProfile | null;
  onClose: () => void;
  onProfileUpdated?: (profile: IAProfile) => void;
}

function timeAgo(dateStr: string): string {
  try {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    if (diffDays === 0) return "hoy";
    if (diffDays === 1) return "hace 1 dia";
    if (diffDays < 30) return `hace ${diffDays} dias`;
    const diffMonths = Math.floor(diffDays / 30);
    return `hace ${diffMonths} mes${diffMonths > 1 ? "es" : ""}`;
  } catch {
    return "";
  }
}

export function ProfileCard({ record, cachedProfile, onClose, onProfileUpdated }: ProfileCardProps) {
  const [profile, setProfile] = useState<IAProfile | null>(cachedProfile || null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const prefersReduced = useReducedMotion();
  const abortRef = useRef<AbortController | null>(null);

  const isImage = record.photoUrl && record.photoUrl.length > 5 && record.photoUrl.includes("http");

  // Escape key handler
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [onClose]);

  // Abort on unmount
  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  const generateProfile = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);

    abortRef.current = new AbortController();

    try {
      const url = refresh
        ? `/api/profile/${record.record_id}/refresh`
        : `/api/profile/${record.record_id}`;

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: record.name,
          module: record.module,
          department: record.department,
          party: record.party,
          votes: record.votes,
          status: record.status,
          review: record.review || "",
        }),
        signal: abortRef.current.signal,
      });

      if (!res.ok) throw new Error("Error al generar perfil");

      const data: IAProfile = await res.json();
      if (data._error) {
        toast.error("Error parcial en el analisis IA");
      }
      data.record_id = record.record_id; // Ensure record_id consistency
      setProfile(data);
      onProfileUpdated?.(data);
      toast.success(refresh ? "Perfil actualizado" : "Perfil generado exitosamente");
    } catch (e: unknown) {
      if (e instanceof Error && e.name === "AbortError") return;
      // Profile might have been saved on backend despite response error — try cache
      try {
        const cacheRes = await fetch(apiUrl(`/api/profiles/batch?ids=${encodeURIComponent(record.record_id)}`));
        if (cacheRes.ok) {
          const cached = await cacheRes.json();
          const p = cached[record.record_id] as IAProfile | undefined;
          if (p) {
            p.record_id = record.record_id;
            setProfile(p);
            onProfileUpdated?.(p);
            toast.success("Perfil generado exitosamente");
            return;
          }
        }
      } catch { /* fallback fetch failed, show original error */ }
      toast.error("Error al generar el perfil IA");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [record, onProfileUpdated]);

  const riesgoConfig = {
    bajo: { color: "text-green-500", bg: "bg-green-500/10 border-green-500/20", icon: <CheckCircle size={14} /> },
    medio: { color: "text-yellow-500", bg: "bg-yellow-500/10 border-yellow-500/20", icon: <AlertTriangle size={14} /> },
    alto: { color: "text-red-500", bg: "bg-red-500/10 border-red-500/20", icon: <XCircle size={14} /> },
  };

  const sentimientoColor = {
    positivo: "bg-green-500",
    neutro: "bg-gray-400",
    negativo: "bg-red-500",
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      {/* Backdrop */}
      <motion.div
        initial={prefersReduced ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.15 }}
        className="absolute inset-0 bg-campaign-dark/70"
        onClick={onClose}
      />

      {/* Modal Content */}
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, scale: 0.97, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
        className="relative bg-white dark:bg-[#162036] rounded-[40px] shadow-2xl w-full max-w-5xl max-h-[92vh] overflow-hidden flex flex-col border border-white/20 dark:border-[#1e3054] ring-1 ring-black/5"
      >
        {/* Header Ribbon */}
        <div className="absolute top-0 left-0 w-full h-40 bg-gradient-to-br from-campaign-primary/20 via-campaign-dark/5 to-transparent dark:from-[#4A7AE5]/15 dark:via-[#162036]/5 pointer-events-none" />

        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-6 right-6 p-4 bg-white dark:bg-[#1c2a47] hover:bg-campaign-red text-campaign-text-sec dark:text-slate-400 hover:text-white rounded-2xl transition-all z-[60] shadow-xl border border-gray-100 dark:border-[#1e3054] hover:scale-110 active:scale-95 group"
          title="Cerrar (Esc)"
        >
          <X size={24} className="group-hover:rotate-90 transition-transform duration-300" />
        </button>

        <div className="flex-1 overflow-y-auto no-scrollbar relative z-10">
          {/* Top Profile Section */}
          <div className="p-10 pb-0">
            <div className="flex flex-col md:flex-row gap-8 items-start">
              {/* Photo */}
              <div className="w-32 h-32 md:w-40 md:h-40 rounded-[38px] bg-campaign-bg dark:bg-[#0f1729] shadow-2xl border-4 border-white dark:border-[#162036] ring-1 ring-gray-100 dark:ring-[#1e3054] flex-shrink-0 flex items-center justify-center font-black text-4xl md:text-5xl text-campaign-primary overflow-hidden group">
                {isImage ? (
                  <img src={record.photoUrl} alt={record.name} className="w-full h-full object-cover transition-transform group-hover:scale-110 duration-500" loading="lazy" />
                ) : (
                  record.name.split(" ").map(n => n[0]).slice(0, 2).join("")
                )}
              </div>

              {/* Core Info */}
              <div className="flex-1 pt-2 md:pt-4">
                <div className="flex flex-wrap gap-2.5 mb-3">
                  <span className={`text-[11px] font-black uppercase px-4 py-1.5 rounded-full tracking-widest border shadow-sm ${
                    record.status === "Electo" ? "bg-green-100 text-green-700 border-green-200" :
                    record.status === "Actual" ? "bg-campaign-primary text-white border-campaign-primary/20 shadow-campaign-primary/20" :
                    "bg-gray-100 dark:bg-[#1c2a47] text-gray-500 border-gray-200 dark:border-[#1e3054]"
                  }`}>
                    {record.status}
                  </span>
                  <span className="text-[11px] bg-campaign-dark text-white font-black uppercase px-4 py-1.5 rounded-full tracking-widest shadow-md">
                    {record.party || "Sin Partido"}
                  </span>
                </div>
                <h2 className="text-3xl md:text-4xl font-black text-campaign-dark dark:text-[#f1f5f9] tracking-tight leading-tight mb-3">
                  {record.name}
                </h2>
                <p className="text-base text-campaign-text-sec font-bold flex items-center opacity-80">
                  <MapPin size={18} className="mr-2 text-campaign-primary" />
                  {record.department} <span className="mx-3 opacity-30">|</span> {record.module}
                </p>
              </div>

              {/* Votes Block */}
              <div className="bg-gradient-to-br from-white to-campaign-bg dark:from-[#162036] dark:to-[#1c2a47] border border-campaign-primary/10 dark:border-[#2a4170] rounded-3xl p-6 min-w-[160px] text-center shadow-xl shadow-campaign-primary/5 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-12 h-12 bg-campaign-primary/5 rounded-full -mr-6 -mt-6" />
                <p className="text-[11px] font-black uppercase tracking-[0.2em] text-campaign-text-sec mb-2 opacity-60">Votos</p>
                <p className="text-4xl md:text-5xl font-black text-campaign-primary dark:text-[#4A7AE5] tabular-nums tracking-tighter drop-shadow-sm">
                  {record.votes}
                </p>
              </div>
            </div>
          </div>

          {/* Profile IA Content */}
          <div className="p-6 md:p-10 pt-8">
            {!profile && !loading && (
              <div className="flex flex-col items-center justify-center py-16 space-y-6">
                <div className="w-24 h-24 rounded-full bg-campaign-primary/10 dark:bg-[#4A7AE5]/10 flex items-center justify-center">
                  <TrendingUp size={40} className="text-campaign-primary dark:text-[#4A7AE5]" />
                </div>
                <div className="text-center space-y-2">
                  <h3 className="text-xl font-black text-campaign-dark dark:text-[#f1f5f9]">
                    Analisis de Inteligencia Politica
                  </h3>
                  <p className="text-sm text-campaign-text-sec max-w-md">
                    Genera un perfil completo usando OSINT: noticias, tendencias, gremios, riesgo reputacional y recomendacion de acercamiento.
                  </p>
                </div>
                <button
                  onClick={() => generateProfile(false)}
                  className="px-8 py-4 bg-campaign-primary hover:bg-campaign-dark text-white font-black text-sm uppercase tracking-widest rounded-2xl shadow-xl shadow-campaign-primary/20 hover:shadow-2xl hover:scale-105 active:scale-95 transition-all"
                >
                  Generar Perfil IA
                </button>
              </div>
            )}

            {loading && (
              <div className="flex flex-col items-center justify-center py-16 space-y-4">
                <Loader2 size={48} className="text-campaign-primary dark:text-[#4A7AE5] animate-spin" />
                <p className="text-sm font-bold text-campaign-text-sec animate-pulse">
                  Analizando perfil politico con IA...
                </p>
                <p className="text-xs text-campaign-text-sec/60">
                  Buscando noticias, analizando tendencias y generando recomendaciones
                </p>
              </div>
            )}

            {profile && !loading && (
              <AnimatePresence mode="wait">
                <motion.div
                  key="profile-content"
                  initial={prefersReduced ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3 }}
                  className="space-y-8"
                >
                  {/* Top Row: Gauge + Badges */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {/* Influence Gauge */}
                    <div className="flex justify-center md:justify-start">
                      <InfluenceGauge score={profile.score_influencia} size={140} />
                    </div>

                    {/* Key Badges */}
                    <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-4">
                      {/* Tendencia Politica */}
                      <div className="bg-white dark:bg-[#1c2a47] rounded-2xl p-4 border border-gray-100 dark:border-[#1e3054] shadow-sm">
                        <p className="text-[10px] font-black uppercase tracking-widest text-campaign-text-sec/60 mb-2">Tendencia</p>
                        <p className="text-sm font-black text-campaign-dark dark:text-[#f1f5f9]">
                          {profile.tendencia_politica}
                        </p>
                      </div>

                      {/* Viabilidad */}
                      <div className="bg-white dark:bg-[#1c2a47] rounded-2xl p-4 border border-gray-100 dark:border-[#1e3054] shadow-sm">
                        <p className="text-[10px] font-black uppercase tracking-widest text-campaign-text-sec/60 mb-2">Viabilidad</p>
                        <span className={`inline-flex items-center gap-1.5 text-xs font-black uppercase px-3 py-1.5 rounded-full border ${
                          profile.viabilidad_contacto
                            ? "bg-green-500/10 text-green-600 border-green-500/20"
                            : "bg-red-500/10 text-red-500 border-red-500/20"
                        }`}>
                          {profile.viabilidad_contacto ? <CheckCircle size={12} /> : <XCircle size={12} />}
                          {profile.viabilidad_contacto ? "Viable" : "No Viable"}
                        </span>
                      </div>

                      {/* Riesgo */}
                      <div className="bg-white dark:bg-[#1c2a47] rounded-2xl p-4 border border-gray-100 dark:border-[#1e3054] shadow-sm">
                        <p className="text-[10px] font-black uppercase tracking-widest text-campaign-text-sec/60 mb-2">Riesgo</p>
                        <span className={`inline-flex items-center gap-1.5 text-xs font-black uppercase px-3 py-1.5 rounded-full border ${riesgoConfig[profile.riesgo_reputacional]?.bg || riesgoConfig.medio.bg}`}>
                          {riesgoConfig[profile.riesgo_reputacional]?.icon || riesgoConfig.medio.icon}
                          <span className={riesgoConfig[profile.riesgo_reputacional]?.color || riesgoConfig.medio.color}>
                            {profile.riesgo_reputacional}
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Viabilidad Reason */}
                  <div className="bg-white dark:bg-[#1c2a47] rounded-2xl p-5 border border-gray-100 dark:border-[#1e3054] shadow-sm">
                    <p className="text-[10px] font-black uppercase tracking-widest text-campaign-text-sec/60 mb-2 flex items-center">
                      <Shield size={12} className="mr-2" />
                      Razon de Viabilidad
                    </p>
                    <p className="text-sm text-campaign-dark dark:text-slate-300 leading-relaxed">
                      {profile.razon_viabilidad}
                    </p>
                  </div>

                  {/* Gremio + Temas Row */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Gremio */}
                    <div className="bg-white dark:bg-[#1c2a47] rounded-2xl p-5 border border-gray-100 dark:border-[#1e3054] shadow-sm">
                      <p className="text-[10px] font-black uppercase tracking-widest text-campaign-text-sec/60 mb-3 flex items-center">
                        <Briefcase size={12} className="mr-2" />
                        Gremio Principal
                      </p>
                      <span className="inline-flex items-center gap-2 bg-campaign-primary/10 dark:bg-[#4A7AE5]/10 text-campaign-primary dark:text-[#4A7AE5] text-sm font-black px-4 py-2 rounded-xl">
                        <Briefcase size={14} />
                        {profile.gremio_principal}
                      </span>
                    </div>

                    {/* Temas Clave */}
                    <div className="bg-white dark:bg-[#1c2a47] rounded-2xl p-5 border border-gray-100 dark:border-[#1e3054] shadow-sm">
                      <p className="text-[10px] font-black uppercase tracking-widest text-campaign-text-sec/60 mb-3 flex items-center">
                        <TrendingUp size={12} className="mr-2" />
                        Temas Clave
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {profile.temas_clave.map((tema, i) => (
                          <span key={i} className="text-xs font-bold bg-gray-100 dark:bg-[#0f1729] text-campaign-text-sec dark:text-slate-400 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-[#1e3054]">
                            {tema}
                          </span>
                        ))}
                        {profile.temas_clave.length === 0 && (
                          <span className="text-xs text-campaign-text-sec/50">Sin temas identificados</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Conexiones */}
                  {profile.conexiones_detectadas.length > 0 && (
                    <div className="bg-white dark:bg-[#1c2a47] rounded-2xl p-5 border border-gray-100 dark:border-[#1e3054] shadow-sm">
                      <p className="text-[10px] font-black uppercase tracking-widest text-campaign-text-sec/60 mb-3 flex items-center">
                        <Link2 size={12} className="mr-2" />
                        Conexiones Detectadas
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {profile.conexiones_detectadas.map((con, i) => (
                          <span key={i} className="inline-flex items-center gap-1.5 text-xs font-bold bg-campaign-dark/5 dark:bg-[#4A7AE5]/10 text-campaign-dark dark:text-[#4A7AE5] px-3 py-1.5 rounded-lg border border-campaign-dark/10 dark:border-[#4A7AE5]/20">
                            <Users size={11} />
                            {con}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Recomendacion de Acercamiento */}
                  <div className="bg-gradient-to-br from-campaign-primary/5 to-campaign-dark/5 dark:from-[#4A7AE5]/10 dark:to-[#162036] rounded-2xl p-6 border border-campaign-primary/15 dark:border-[#4A7AE5]/20 shadow-sm">
                    <p className="text-[10px] font-black uppercase tracking-widest text-campaign-primary dark:text-[#4A7AE5] mb-3 flex items-center">
                      <Users size={12} className="mr-2" />
                      Recomendacion de Acercamiento
                    </p>
                    <p className="text-sm text-campaign-dark dark:text-slate-200 leading-relaxed font-medium">
                      {profile.recomendacion_acercamiento}
                    </p>
                  </div>

                  {/* Noticias Recopiladas */}
                  {profile.noticias_recopiladas.length > 0 && (
                    <div className="bg-white dark:bg-[#1c2a47] rounded-2xl p-5 border border-gray-100 dark:border-[#1e3054] shadow-sm">
                      <p className="text-[10px] font-black uppercase tracking-widest text-campaign-text-sec/60 mb-4 flex items-center">
                        <Newspaper size={12} className="mr-2" />
                        Noticias Recopiladas ({profile.noticias_recopiladas.length})
                      </p>
                      <div className="space-y-3">
                        {profile.noticias_recopiladas.map((noticia, i) => (
                          <a
                            key={i}
                            href={noticia.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-start gap-3 p-3 rounded-xl hover:bg-gray-50 dark:hover:bg-[#0f1729] transition-colors group"
                          >
                            <div className={`w-2.5 h-2.5 rounded-full mt-1.5 flex-shrink-0 ${sentimientoColor[noticia.sentimiento] || sentimientoColor.neutro}`} />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-bold text-campaign-dark dark:text-slate-200 group-hover:text-campaign-primary dark:group-hover:text-[#4A7AE5] transition-colors line-clamp-2">
                                {noticia.titulo}
                              </p>
                              <p className="text-xs text-campaign-text-sec/60 mt-1">
                                {noticia.fuente} {noticia.fecha && `· ${noticia.fecha}`}
                              </p>
                            </div>
                            <ExternalLink size={14} className="text-campaign-text-sec/30 group-hover:text-campaign-primary dark:group-hover:text-[#4A7AE5] transition-colors flex-shrink-0 mt-1" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Footer: Timestamp + Refresh */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2 border-t border-gray-100 dark:border-[#1e3054]">
                    {profile.updated_at && (
                      <p className="text-xs text-campaign-text-sec/50 flex items-center gap-1.5">
                        <Clock size={12} />
                        Ultima actualizacion: {timeAgo(profile.updated_at)}
                      </p>
                    )}
                    <button
                      onClick={() => generateProfile(true)}
                      disabled={refreshing}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-white dark:bg-[#0f1729] text-campaign-text-sec dark:text-slate-400 text-xs font-black uppercase tracking-widest rounded-xl border border-gray-200 dark:border-[#1e3054] hover:border-campaign-primary dark:hover:border-[#4A7AE5] hover:text-campaign-primary dark:hover:text-[#4A7AE5] transition-all shadow-sm hover:shadow-md disabled:opacity-50"
                    >
                      {refreshing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                      Refrescar Analisis
                    </button>
                  </div>
                </motion.div>
              </AnimatePresence>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
