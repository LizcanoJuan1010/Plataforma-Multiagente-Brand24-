"use client";

import { useEffect, useState } from "react";
import { CommentCard } from "@/components/redes-sociales/CommentCard";
import { useSocialMediaStream } from "@/hooks/useSocialMediaStream";
import type { SocialComment } from "@/types/social-media";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const platforms = ["all", "twitter", "instagram", "facebook", "tiktok", "youtube", "linkedin"];
const sentiments = ["all", "positive", "negative", "neutral"];

export default function MencionesPage() {
  const { comments: streamComments } = useSocialMediaStream();
  const [storedComments, setStoredComments] = useState<SocialComment[]>([]);
  const [platform, setPlatform] = useState("all");
  const [sentiment, setSentiment] = useState("all");
  const [days, setDays] = useState(7);

  useEffect(() => {
    const params = new URLSearchParams({ days: String(days), platform, sentiment, limit: "100" });
    fetch(`${PALOMA_OS_URL}/api/social/comments?${params}`)
      .then((r) => r.json())
      .then((data) => setStoredComments(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, [platform, sentiment, days]);

  const allComments = [...streamComments, ...storedComments];

  const handleGenerateResponse = (comment: SocialComment) => {
    // Navegar al agente responder con el comentario como contexto
    const msg = encodeURIComponent(
      `Genera una respuesta para este comentario de ${comment.platform}: "${comment.text}" (autor: ${comment.author}, ID: ${comment.id})`
    );
    window.open(`/paloma-os?agent=social_media_responder&message=${msg}`, "_blank");
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-black text-campaign-text dark:text-white tracking-tight">
          Menciones
        </h1>
        <p className="text-sm text-campaign-text-sec dark:text-slate-400 mt-1">
          Todas las menciones de Paloma Valencia en redes sociales
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <select
          value={platform}
          onChange={(e) => setPlatform(e.target.value)}
          className="text-xs px-3 py-2 rounded-xl bg-white dark:bg-[#162036] border border-gray-200 dark:border-[#1e3054] text-campaign-text dark:text-slate-300"
        >
          {platforms.map((p) => (
            <option key={p} value={p}>{p === "all" ? "Todas las plataformas" : p.charAt(0).toUpperCase() + p.slice(1)}</option>
          ))}
        </select>
        <select
          value={sentiment}
          onChange={(e) => setSentiment(e.target.value)}
          className="text-xs px-3 py-2 rounded-xl bg-white dark:bg-[#162036] border border-gray-200 dark:border-[#1e3054] text-campaign-text dark:text-slate-300"
        >
          {sentiments.map((s) => (
            <option key={s} value={s}>
              {s === "all" ? "Todo sentimiento" : s === "positive" ? "Positivo" : s === "negative" ? "Negativo" : "Neutro"}
            </option>
          ))}
        </select>
        <select
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          className="text-xs px-3 py-2 rounded-xl bg-white dark:bg-[#162036] border border-gray-200 dark:border-[#1e3054] text-campaign-text dark:text-slate-300"
        >
          <option value={1}>Ultimo dia</option>
          <option value={7}>Ultima semana</option>
          <option value={30}>Ultimo mes</option>
        </select>
      </div>

      {/* Comments list */}
      <div className="space-y-3">
        {allComments.length === 0 ? (
          <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-8 text-center">
            <p className="text-sm text-campaign-text-sec dark:text-slate-500">
              No hay menciones para estos filtros.
            </p>
          </div>
        ) : (
          allComments.map((comment, idx) => (
            <CommentCard
              key={`${comment.id}-${idx}`}
              comment={comment}
              onGenerateResponse={handleGenerateResponse}
            />
          ))
        )}
      </div>
    </div>
  );
}
