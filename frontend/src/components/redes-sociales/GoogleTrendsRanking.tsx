"use client";

import { useEffect, useState } from "react";
import { TrendingUp, Search, Star, Loader2, RefreshCw } from "lucide-react";
import { CANDIDATE_COLORS } from "./CandidateSelector";

interface TrendCandidate {
  id: string;
  name: string;
  interest: number;
}

interface TrendsData {
  candidates: TrendCandidate[];
  updated_at: string;
  error?: string;
}

const API_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

export function GoogleTrendsRanking() {
  const [data, setData] = useState<TrendsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchTrends = () => {
    setLoading(true);
    setError("");
    fetch(`${API_URL}/api/social/trends/candidates`)
      .then((r) => r.json())
      .then((d) => {
        if (d.error && !d.candidates?.length) {
          setError(d.error);
        } else {
          setData(d);
        }
      })
      .catch((e) => setError("No se pudo conectar con Google Trends"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchTrends();
  }, []);

  const maxInterest = data?.candidates?.length
    ? Math.max(...data.candidates.map((c) => c.interest), 1)
    : 1;

  return (
    <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-blue-500/10 border border-blue-500/20">
            <Search size={16} className="text-blue-500" />
          </div>
          <div>
            <h3 className="text-sm font-black text-campaign-text dark:text-white">
              Google Trends
            </h3>
            <p className="text-[9px] font-bold text-campaign-text-sec dark:text-slate-500 uppercase tracking-wider">
              Interes de busqueda — Ultimos 7 dias
            </p>
          </div>
        </div>
        <button
          onClick={fetchTrends}
          disabled={loading}
          className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-[#1e3054] transition-colors disabled:opacity-50"
        >
          <RefreshCw size={14} className={`text-campaign-text-sec dark:text-slate-500 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {/* Loading */}
      {loading && !data && (
        <div className="flex items-center justify-center h-48 gap-2">
          <Loader2 size={16} className="animate-spin text-blue-500" />
          <span className="text-xs text-campaign-text-sec dark:text-slate-500">
            Consultando Google Trends...
          </span>
        </div>
      )}

      {/* Error */}
      {error && !data && (
        <div className="flex items-center justify-center h-32 text-xs text-campaign-text-sec dark:text-slate-500">
          {error}
        </div>
      )}

      {/* Results */}
      {data?.candidates && data.candidates.length > 0 && (
        <div className="space-y-2.5">
          {data.candidates.map((candidate, idx) => {
            const color = CANDIDATE_COLORS[candidate.id] || "#6B7280";
            const isPaloma = candidate.id === "paloma_valencia";
            const barWidth = maxInterest > 0 ? (candidate.interest / maxInterest) * 100 : 0;

            return (
              <div
                key={candidate.id}
                className={`flex items-center gap-3 py-2.5 px-3 rounded-xl transition-all ${
                  isPaloma
                    ? "bg-violet-500/5 border border-violet-500/20 ring-1 ring-violet-500/10"
                    : "hover:bg-gray-50 dark:hover:bg-[#0f1729]/50"
                }`}
              >
                {/* Rank */}
                <span className={`w-5 text-center text-xs font-black ${
                  idx === 0 ? "text-amber-500" : idx === 1 ? "text-slate-400" : idx === 2 ? "text-amber-700" : "text-campaign-text-sec dark:text-slate-600"
                }`}>
                  {idx + 1}
                </span>

                {/* Color dot + Name */}
                <div className="flex items-center gap-2 w-36 shrink-0">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                  <span className={`text-xs font-bold truncate ${
                    isPaloma ? "text-violet-600 dark:text-violet-300" : "text-campaign-text dark:text-slate-300"
                  }`}>
                    {candidate.name}
                  </span>
                  {isPaloma && <Star size={9} className="text-violet-500 shrink-0" fill="currentColor" />}
                </div>

                {/* Bar */}
                <div className="flex-1 h-3 rounded-full bg-gray-100 dark:bg-[#0f1729] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-700"
                    style={{
                      width: `${barWidth}%`,
                      backgroundColor: color,
                      opacity: 0.8,
                    }}
                  />
                </div>

                {/* Estimated volume */}
                <span className="w-12 text-right text-xs font-black text-campaign-text dark:text-white">
                  {candidate.interest > 0
                    ? (candidate.interest * 1.5).toFixed(1) + "K"
                    : "0"}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Footer */}
      {data?.updated_at && (
        <div className="flex items-center justify-between mt-4 pt-3 border-t border-gray-100 dark:border-[#1e3054]">
          <span className="text-[9px] text-campaign-text-sec dark:text-slate-500">
            Busquedas estimadas diarias en Colombia
          </span>
          <span className="text-[9px] text-campaign-text-sec dark:text-slate-500">
            Actualizado: {new Date(data.updated_at).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}
          </span>
        </div>
      )}
    </div>
  );
}
