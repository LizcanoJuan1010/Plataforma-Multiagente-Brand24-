"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { SentimentDonut } from "@/components/redes-sociales/SentimentChart";
import { CommentCard } from "@/components/redes-sociales/CommentCard";
import { useSocialMediaStream } from "@/hooks/useSocialMediaStream";
import type { SocialComment, SocialSettings } from "@/types/social-media";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

export default function RedesSocialesDashboard() {
  const { comments: streamComments, connected } = useSocialMediaStream();
  const [storedComments, setStoredComments] = useState<SocialComment[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [settings, setSettings] = useState<SocialSettings | null>(null);
  const [collecting, setCollecting] = useState(false);

  useEffect(() => {
    fetch(`${PALOMA_OS_URL}/api/social/comments?days=7&limit=20`)
      .then((r) => r.json())
      .then((data) => setStoredComments(Array.isArray(data) ? data : []))
      .catch(() => {});
    fetch(`${PALOMA_OS_URL}/api/social/pending`)
      .then((r) => r.json())
      .then((data) => setPendingCount(Array.isArray(data) ? data.length : 0))
      .catch(() => {});
    fetch(`${PALOMA_OS_URL}/api/social/settings`)
      .then((r) => r.json())
      .then(setSettings)
      .catch(() => {});
  }, []);

  const allComments = [...streamComments, ...storedComments];
  const pos = allComments.filter((c) => c.sentiment === "positive").length;
  const neg = allComments.filter((c) => c.sentiment === "negative").length;
  const neu = allComments.filter((c) => c.sentiment === "neutral").length;
  const crisisCount = allComments.filter((c) => c.is_crisis).length;

  const handleCollect = async () => {
    setCollecting(true);
    try {
      const res = await fetch(`${PALOMA_OS_URL}/api/social/collect?query=Paloma+Valencia`, { method: "POST" });
      const data = await res.json();
      if (data.comments) {
        setStoredComments((prev) => [...data.comments, ...prev].slice(0, 50));
      }
    } catch {}
    setCollecting(false);
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-campaign-text dark:text-white tracking-tight">
            Redes Sociales
          </h1>
          <p className="text-sm text-campaign-text-sec dark:text-slate-400 mt-1">
            Monitoreo, sentimiento y respuestas en todas las plataformas
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`w-2 h-2 rounded-full ${connected ? "bg-emerald-400" : "bg-red-400"}`} />
          <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
            {connected ? "Conectado" : "Desconectado"}
          </span>
          <button
            onClick={handleCollect}
            disabled={collecting}
            className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl bg-campaign-primary/10 text-campaign-primary hover:bg-campaign-primary/20 transition-colors disabled:opacity-50"
          >
            <RefreshCw size={14} className={collecting ? "animate-spin" : ""} />
            {collecting ? "Recolectando..." : "Recolectar"}
          </button>
        </div>
      </div>

      {/* Approval mode indicator */}
      {settings && !settings.human_approval_enabled && (
        <div className="flex items-center gap-2 px-4 py-2 bg-yellow-500/10 border border-yellow-500/20 rounded-xl">
          <AlertTriangle size={14} className="text-yellow-500" />
          <span className="text-xs text-yellow-500 font-bold">
            Modo automatico activo — las respuestas se publican sin aprobacion humana
          </span>
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {[
          { label: "Total", value: allComments.length, color: "#3B82F6" },
          { label: "Positivos", value: pos, color: "#10B981" },
          { label: "Negativos", value: neg, color: "#EF4444" },
          { label: "Neutros", value: neu, color: "#6B7280" },
          { label: "Crisis", value: crisisCount, color: "#F59E0B" },
        ].map((stat) => (
          <div
            key={stat.label}
            className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4"
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">
              {stat.label}
            </span>
            <p className="text-2xl font-black mt-1" style={{ color: stat.color }}>
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Main content: Donut + Recent comments */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Sentiment Donut */}
        <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
          <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500 mb-4">
            Sentimiento
          </h3>
          <SentimentDonut positive={pos} negative={neg} neutral={neu} />
          <div className="flex justify-center gap-4 mt-4">
            {[
              { label: "Positivo", color: "#10B981" },
              { label: "Negativo", color: "#EF4444" },
              { label: "Neutro", color: "#6B7280" },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
                <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">{item.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Recent comments feed */}
        <div className="lg:col-span-2 space-y-3">
          <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500">
            Menciones Recientes
          </h3>
          {allComments.length === 0 ? (
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-8 text-center">
              <p className="text-sm text-campaign-text-sec dark:text-slate-500">
                No hay menciones aun. Haz clic en &quot;Recolectar&quot; para buscar menciones.
              </p>
            </div>
          ) : (
            allComments.slice(0, 10).map((comment) => (
              <CommentCard key={comment.id} comment={comment} />
            ))
          )}
          {allComments.length > 10 && (
            <Link
              href="/redes-sociales/menciones"
              className="block text-center text-xs font-bold text-campaign-primary hover:underline py-2"
            >
              Ver todas las menciones ({allComments.length})
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
