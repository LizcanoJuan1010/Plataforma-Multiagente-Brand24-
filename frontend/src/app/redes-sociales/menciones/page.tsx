"use client";

import { useCallback, useEffect, useState } from "react";
import { PlatformFilterBar } from "@/components/redes-sociales/PlatformFilterBar";
import { SourceTypeFilter } from "@/components/redes-sociales/SourceTypeFilter";
import { CandidateSelector } from "@/components/redes-sociales/CandidateSelector";
import { CommentCard } from "@/components/redes-sociales/CommentCard";
import { useSocialMediaStream } from "@/hooks/useSocialMediaStream";
import type { SocialComment } from "@/types/social-media";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const sentimentOptions = [
  { key: "all", label: "Todo sentimiento" },
  { key: "positive", label: "Positivo", color: "#10B981" },
  { key: "negative", label: "Negativo", color: "#EF4444" },
  { key: "neutral", label: "Neutro", color: "#6B7280" },
];

export default function MencionesPage() {
  const { comments: streamComments } = useSocialMediaStream();
  const [storedComments, setStoredComments] = useState<SocialComment[]>([]);
  const [selectedPlatform, setSelectedPlatform] = useState("all");
  const [sentiment, setSentiment] = useState("all");
  const [days, setDays] = useState(7);

  // Source type / news filtering
  const [sourceType, setSourceType] = useState<"all" | "social" | "news">("all");
  const [selectedNewspaper, setSelectedNewspaper] = useState("all");
  const [newspapers, setNewspapers] = useState<Record<string, number>>({});

  // Candidate / entity filter
  const [candidates, setCandidates] = useState<Record<string, string>>({});
  const [selectedCandidates, setSelectedCandidates] = useState<string[]>([]);

  // Derived effective source type
  const effectiveSourceType = selectedPlatform === "news" ? "news"
    : selectedPlatform !== "all" ? "social"
    : sourceType;

  // Fetch comments
  useEffect(() => {
    const params = new URLSearchParams({
      days: String(days),
      platform: selectedPlatform,
      sentiment,
      limit: "500",
    });
    if (effectiveSourceType !== "all") params.set("source_type", effectiveSourceType);
    if (effectiveSourceType === "news" && selectedNewspaper !== "all") {
      params.set("news_source", selectedNewspaper);
    }
    fetch(`${PALOMA_OS_URL}/api/social/comments?${params}`)
      .then((r) => r.json())
      .then((data) => setStoredComments(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, [selectedPlatform, sentiment, days, effectiveSourceType, selectedNewspaper]);

  // Fetch candidates list (once)
  useEffect(() => {
    fetch(`${PALOMA_OS_URL}/api/social/sentiment/candidates?days=30`)
      .then((r) => r.json())
      .then((data) => setCandidates(data.candidates || {}))
      .catch(() => {});
  }, []);

  // Fetch news sources when news filter active
  useEffect(() => {
    if (effectiveSourceType !== "news") return;
    fetch(`${PALOMA_OS_URL}/api/social/news-sources?days=${days}`)
      .then((r) => r.json())
      .then((data) => setNewspapers(typeof data === "object" && data ? data : {}))
      .catch(() => {});
  }, [days, effectiveSourceType]);

  // Merge streamed + stored, filter stream client-side
  const filteredStream =
    selectedPlatform === "all"
      ? streamComments
      : streamComments.filter((c) => c.platform === selectedPlatform);
  let allComments = [...filteredStream, ...storedComments];

  // Filter by selected candidates (client-side on entities field)
  if (selectedCandidates.length > 0) {
    allComments = allComments.filter((c) =>
      c.entities?.some((e) => selectedCandidates.includes(e))
    );
  }

  // Platform counts (from unfiltered-by-candidate set for accurate filter badges)
  const platformCounts: Record<string, number> = {};
  for (const c of [...filteredStream, ...storedComments]) {
    platformCounts[c.platform] = (platformCounts[c.platform] || 0) + 1;
  }

  // Handlers
  const handlePlatformChange = useCallback((p: string) => {
    setSelectedPlatform(p);
    if (p !== "all") {
      setSourceType("all");
      setSelectedNewspaper("all");
    }
  }, []);

  const handleSourceTypeChange = useCallback((st: "all" | "social" | "news") => {
    setSourceType(st);
    setSelectedNewspaper("all");
  }, []);

  const handleCandidateToggle = useCallback((entityId: string) => {
    setSelectedCandidates((prev) =>
      prev.includes(entityId)
        ? prev.filter((id) => id !== entityId)
        : [...prev, entityId]
    );
  }, []);

  const handleGenerateResponse = (comment: SocialComment) => {
    const msg = encodeURIComponent(
      `Genera una respuesta para este comentario de ${comment.platform}: "${comment.text}" (autor: ${comment.author}, ID: ${comment.id})`
    );
    window.open(`/paloma-os?agent=social_media_responder&message=${msg}`, "_blank");
  };

  const showSourceTypeFilter = selectedPlatform === "all";

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-black text-campaign-text dark:text-white tracking-tight">
          Menciones
        </h1>
        <p className="text-sm text-campaign-text-sec dark:text-slate-400 mt-1">
          Todas las menciones del candidato en redes sociales
        </p>
      </div>

      {/* Platform + time filter */}
      <PlatformFilterBar
        selectedPlatform={selectedPlatform}
        onPlatformChange={handlePlatformChange}
        selectedDays={days}
        onDaysChange={setDays}
        platformCounts={platformCounts}
      />

      {/* Source type filter (only when platform is "all") */}
      {showSourceTypeFilter && (
        <SourceTypeFilter
          sourceType={sourceType}
          onSourceTypeChange={handleSourceTypeChange}
          selectedNewspaper={selectedNewspaper}
          onNewspaperChange={setSelectedNewspaper}
          newspapers={newspapers}
        />
      )}

      {/* Sentiment + Candidate filters */}
      <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4 space-y-3">
        {/* Sentiment filter */}
        <div className="flex flex-wrap gap-2">
          {sentimentOptions.map((s) => {
            const isActive = sentiment === s.key;
            return (
              <button
                key={s.key}
                onClick={() => setSentiment(s.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all duration-200 ${
                  isActive
                    ? "shadow-sm"
                    : "bg-transparent border-gray-200 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-500 hover:border-gray-300 dark:hover:border-[#2a4070]"
                }`}
                style={
                  isActive
                    ? {
                        backgroundColor: s.color ? `${s.color}15` : "#4A7AE515",
                        borderColor: s.color ? `${s.color}40` : "#4A7AE540",
                        color: s.color || "#4A7AE5",
                      }
                    : undefined
                }
              >
                {s.label}
              </button>
            );
          })}
        </div>

        {/* Candidate filter */}
        {Object.keys(candidates).length > 0 && (
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500 mb-1.5 block">
              Filtrar por candidato
            </span>
            <CandidateSelector
              candidates={candidates}
              selected={selectedCandidates}
              onToggle={handleCandidateToggle}
            />
          </div>
        )}
      </div>

      {/* Results count */}
      <div className="flex items-center gap-2">
        <span className="text-xs font-bold text-campaign-text-sec dark:text-slate-500">
          {allComments.length} menciones
        </span>
        {selectedCandidates.length > 0 && (
          <button
            onClick={() => setSelectedCandidates([])}
            className="text-[10px] font-bold text-campaign-primary hover:underline"
          >
            Limpiar filtro candidatos
          </button>
        )}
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
