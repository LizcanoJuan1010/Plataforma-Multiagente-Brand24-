"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Users, X } from "lucide-react";
import { PlatformFilterBar } from "@/components/redes-sociales/PlatformFilterBar";
import { SourceTypeFilter } from "@/components/redes-sociales/SourceTypeFilter";
import { CandidateSelector, ALL_CANDIDATE_IDS, CANDIDATE_LABELS } from "@/components/redes-sociales/CandidateSelector";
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
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500 text-sm">Cargando…</div>}>
      <MencionesPageInner />
    </Suspense>
  );
}

function MencionesPageInner() {
  const searchParams = useSearchParams();
  const initialPlatform = searchParams.get("platform") || "all";
  const initialSentiment = searchParams.get("sentiment") || "all";
  const initialDays = Number(searchParams.get("days")) || 7;
  const initialCandidate = searchParams.get("candidate");
  const initialHashtag = searchParams.get("hashtag") || "";
  const initialQuery = searchParams.get("q") || "";
  const initialAuthor = searchParams.get("author") || "";
  const initialNewsSource = searchParams.get("news_source") || "all";
  const initialDate = searchParams.get("date") || "";
  const initialSourceType = searchParams.get("source_type") || "";
  const initialSort = searchParams.get("sort") || "";

  const { comments: streamComments } = useSocialMediaStream();
  const [storedComments, setStoredComments] = useState<SocialComment[]>([]);
  const [selectedPlatform, setSelectedPlatform] = useState(initialPlatform);
  const [sentiment, setSentiment] = useState(initialSentiment);
  const [days, setDays] = useState(initialDays);
  const [sortBy, setSortBy] = useState<"relevance" | "recent">(
    initialSort === "engagement" || initialSort === "recent" ? "recent" : "relevance"
  );

  // Client-side free-text / hashtag / author / date filters (from URL or user)
  const [textFilters, setTextFilters] = useState({
    hashtag: initialHashtag,
    q: initialQuery,
    author: initialAuthor,
    date: initialDate,
  });

  // Source type / news filtering
  const [sourceType, setSourceType] = useState<"all" | "social" | "news">(
    initialSourceType === "social" || initialSourceType === "news"
      ? (initialSourceType as "social" | "news")
      : initialNewsSource !== "all" ? "news" : "all"
  );
  const [selectedNewspaper, setSelectedNewspaper] = useState(initialNewsSource);
  const [newspapers, setNewspapers] = useState<Record<string, number>>({});

  // Candidate / entity filter
  const [candidates, setCandidates] = useState<Record<string, string>>({});
  const [selectedCandidates, setSelectedCandidates] = useState<string[]>(
    initialCandidate ? [initialCandidate] : []
  );

  // Derived effective source type
  const effectiveSourceType = selectedPlatform === "news" ? "news"
    : selectedPlatform !== "all" ? "social"
    : sourceType;

  // Fetch comments. Con filtros client-side (hashtag/q/author/date) subimos
  // el limit para que el filtro tenga suficientes candidatos a qué aplicar.
  const hasClientFilter = Boolean(
    textFilters.hashtag || textFilters.q || textFilters.author || textFilters.date
  );
  useEffect(() => {
    const params = new URLSearchParams({
      days: String(days),
      platform: selectedPlatform,
      sentiment,
      limit: hasClientFilter ? "2000" : "500",
      sort_by: sortBy,
    });
    if (effectiveSourceType !== "all") params.set("source_type", effectiveSourceType);
    if (effectiveSourceType === "news" && selectedNewspaper !== "all") {
      params.set("news_source", selectedNewspaper);
    }
    // Drilldown desde chart por día → backend filtra para reducir payload.
    if (textFilters.date) params.set("date", textFilters.date);
    fetch(`${PALOMA_OS_URL}/api/social/comments?${params}`)
      .then((r) => r.json())
      .then((data) => setStoredComments(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, [selectedPlatform, sentiment, days, effectiveSourceType, selectedNewspaper, sortBy, hasClientFilter, textFilters.date]);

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

  // Client-side hashtag / free-text / author / date filters (desde URL drilldown).
  // El backend guarda hashtags en dos campos: `c.hashtags[]` (sin `#`) y/o en el
  // texto (con `#`). Buscar en ambos para no perder matches.
  if (textFilters.hashtag) {
    const h = textFilters.hashtag.toLowerCase().replace(/^#/, "");
    allComments = allComments.filter((c) => {
      const inArr = (c.hashtags || []).some((t) => t.toLowerCase().replace(/^#/, "") === h);
      const inText = (c.text || "").toLowerCase().includes(`#${h}`);
      return inArr || inText;
    });
  }
  if (textFilters.q) {
    const q = textFilters.q.toLowerCase();
    allComments = allComments.filter((c) => (c.text || "").toLowerCase().includes(q));
  }
  if (textFilters.author) {
    const a = textFilters.author.toLowerCase().replace(/^@/, "");
    allComments = allComments.filter((c) => (c.author || "").toLowerCase().includes(a));
  }
  if (textFilters.date) {
    allComments = allComments.filter(
      (c) => (c.timestamp || "").slice(0, 10) === textFilters.date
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

  // Build candidate filter options with fallback labels
  const candidateFilterOptions = useMemo(() => {
    const opts: Record<string, string> = {};
    for (const id of ALL_CANDIDATE_IDS) {
      opts[id] = candidates[id] || CANDIDATE_LABELS[id] || id;
    }
    return opts;
  }, [candidates]);

  const showSourceTypeFilter = selectedPlatform === "all";

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-black text-campaign-text dark:text-white tracking-tight">
          Menciones
        </h1>
        <p className="text-sm text-campaign-text-sec dark:text-slate-400 mt-1">
          Todas las menciones de los candidatos presidenciales en redes sociales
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

      {/* ── Filtro de Candidatos (arriba) ── */}
      <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Users size={14} className="text-violet-500" />
            <span className="text-[10px] font-black uppercase tracking-[0.15em] text-campaign-text-sec dark:text-slate-500">
              Filtrar por Candidato
            </span>
            {selectedCandidates.length > 0 && (
              <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-500 border border-violet-500/20">
                {selectedCandidates.length} activo{selectedCandidates.length > 1 ? "s" : ""}
              </span>
            )}
          </div>
          {selectedCandidates.length > 0 && (
            <button
              onClick={() => setSelectedCandidates([])}
              className="text-[10px] font-bold text-campaign-primary hover:underline"
            >
              Mostrar todos
            </button>
          )}
        </div>
        <CandidateSelector
          candidates={candidateFilterOptions}
          selected={selectedCandidates}
          onToggle={handleCandidateToggle}
        />
        {selectedCandidates.length === 0 && (
          <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 mt-2">
            Selecciona un candidato para filtrar las menciones
          </p>
        )}
      </div>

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

      {/* ── Filtros de drill-down (hashtag, texto, autor, fecha) ── */}
      {(textFilters.hashtag || textFilters.q || textFilters.author || textFilters.date) && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 bg-violet-500/10 border border-violet-500/30 rounded-xl">
          <span className="text-[10px] font-black uppercase tracking-wider text-violet-400">
            Filtros activos:
          </span>
          {textFilters.hashtag && (
            <FilterPill
              label={`#${textFilters.hashtag.replace(/^#/, "")}`}
              onRemove={() => setTextFilters((t) => ({ ...t, hashtag: "" }))}
            />
          )}
          {textFilters.q && (
            <FilterPill
              label={`"${textFilters.q}"`}
              onRemove={() => setTextFilters((t) => ({ ...t, q: "" }))}
            />
          )}
          {textFilters.author && (
            <FilterPill
              label={`@${textFilters.author.replace(/^@/, "")}`}
              onRemove={() => setTextFilters((t) => ({ ...t, author: "" }))}
            />
          )}
          {textFilters.date && (
            <FilterPill
              label={textFilters.date}
              onRemove={() => setTextFilters((t) => ({ ...t, date: "" }))}
            />
          )}
          <button
            onClick={() => setTextFilters({ hashtag: "", q: "", author: "", date: "" })}
            className="ml-auto text-[10px] font-bold text-violet-400 hover:underline"
          >
            Limpiar drill-down
          </button>
        </div>
      )}

      {/* Sort toggle + Results count */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-1 bg-gray-100 dark:bg-[#0f1729] rounded-lg p-0.5">
          <button
            onClick={() => setSortBy("relevance")}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
              sortBy === "relevance"
                ? "bg-white dark:bg-[#1e3054] text-campaign-text dark:text-white shadow-sm"
                : "text-campaign-text-sec dark:text-slate-500 hover:text-campaign-text dark:hover:text-slate-300"
            }`}
          >
            Mas relevantes
          </button>
          <button
            onClick={() => setSortBy("recent")}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
              sortBy === "recent"
                ? "bg-white dark:bg-[#1e3054] text-campaign-text dark:text-white shadow-sm"
                : "text-campaign-text-sec dark:text-slate-500 hover:text-campaign-text dark:hover:text-slate-300"
            }`}
          >
            Mas recientes
          </button>
        </div>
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

function FilterPill({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-violet-500/20 border border-violet-500/40 text-[11px] font-bold text-violet-300">
      {label}
      <button
        onClick={onRemove}
        className="ml-0.5 p-0.5 rounded-full hover:bg-violet-500/30 transition-colors"
        aria-label="Quitar filtro"
      >
        <X size={10} />
      </button>
    </span>
  );
}
