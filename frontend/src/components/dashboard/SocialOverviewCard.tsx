"use client";

import { useEffect, useRef, useState } from "react";
import { Globe, ArrowRight } from "lucide-react";
import Link from "next/link";

const API_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const PLATFORM_COLORS: Record<string, { dot: string; label: string }> = {
  twitter: { dot: "bg-cyan-400", label: "Twitter/X" },
  x: { dot: "bg-cyan-400", label: "X" },
  instagram: { dot: "bg-pink-500", label: "Instagram" },
  facebook: { dot: "bg-blue-600", label: "Facebook" },
  youtube: { dot: "bg-red-500", label: "YouTube" },
  tiktok: { dot: "bg-fuchsia-500", label: "TikTok" },
};

function SentimentBar({ label, percent, color, textColor }: { label: string; percent: number; color: string; textColor: string }) {
  return (
    <div>
      <div className="flex justify-between items-center mb-1">
        <span className={`text-[10px] font-black uppercase tracking-[0.15em] ${textColor}`}>{label}</span>
        <span className={`text-xs font-black ${textColor}`}>{percent}%</span>
      </div>
      <div className="h-2 rounded-full bg-[#0f1729] overflow-hidden">
        <div className={`h-full ${color} rounded-full transition-all duration-700`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export function SocialOverviewCard() {
  const [totalMentions, setTotalMentions] = useState(0);
  const [platforms, setPlatforms] = useState<Record<string, number>>({});
  const [pos, setPos] = useState(0);
  const [neg, setNeg] = useState(0);
  const [neu, setNeu] = useState(0);
  const retryRef = useRef(0);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    fetch(`${API_URL}/api/social/comments?days=7&limit=1000`)
      .then((r) => r.json())
      .then((data) => {
        const arr = Array.isArray(data) ? data : [];
        const plats: Record<string, number> = {};
        let p = 0, n = 0, u = 0;
        for (const c of arr) {
          const plat = (c.platform || "other").toLowerCase();
          plats[plat] = (plats[plat] || 0) + 1;
          if (c.sentiment === "positive") p++;
          else if (c.sentiment === "negative") n++;
          else if (c.sentiment === "neutral") u++;
        }
        setTotalMentions(arr.length);
        setPlatforms(plats);
        setPos(p);
        setNeg(n);
        setNeu(u);

        if (arr.length === 0 && retryRef.current < 5) {
          const delay = 3000 * Math.pow(2, retryRef.current);
          retryRef.current += 1;
          timer = setTimeout(() => setTick((t) => t + 1), delay);
        } else if (arr.length > 0) {
          retryRef.current = 0;
        }
      })
      .catch(() => {});

    return () => { if (timer) clearTimeout(timer); };
  }, [tick]);

  const total = pos + neg + neu;
  const posPct = total > 0 ? Math.round((pos / total) * 100) : 0;
  const negPct = total > 0 ? Math.round((neg / total) * 100) : 0;
  const neuPct = total > 0 ? 100 - posPct - negPct : 0;

  return (
    <Link href="/redes-sociales" className="block h-full">
      <div className="relative bg-[#162036] border border-[#1e3054] rounded-[32px] p-8 overflow-hidden group hover:shadow-lg hover:shadow-cyan-500/10 transition-all duration-500 h-full cursor-pointer hover:scale-[1.01]">
        <div className="absolute -top-20 -right-20 w-60 h-60 bg-cyan-500/5 rounded-full blur-3xl" />
        <div className="flex items-center justify-between mb-6 relative z-10">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-blue-500/20 border border-cyan-500/20">
              <Globe size={20} className="text-cyan-400" />
            </div>
            <div>
              <h2 className="text-lg font-black text-white tracking-tight">Redes Sociales</h2>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Ultimos 7 dias</p>
            </div>
          </div>
          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-400 flex items-center gap-1">
            Ver Redes Sociales <ArrowRight size={12} />
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 relative z-10">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-2">Menciones Totales</p>
            <p className="text-3xl font-black tracking-tighter text-white">{totalMentions.toLocaleString()}</p>
            <div className="flex flex-wrap gap-2 mt-4">
              {Object.entries(platforms).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([plat, count]) => {
                const pc = PLATFORM_COLORS[plat] || { dot: "bg-slate-400", label: plat };
                return (
                  <div key={plat} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0f1729] border border-[#1e3054]">
                    <span className={`w-2 h-2 rounded-full ${pc.dot}`} />
                    <span className="text-[10px] font-bold text-slate-400">{pc.label}</span>
                    <span className="text-[10px] font-black text-white">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-2">Distribucion Sentimiento</p>
            <div className="space-y-3">
              <SentimentBar label="Positivo" percent={posPct} color="bg-emerald-500" textColor="text-emerald-400" />
              <SentimentBar label="Neutro" percent={neuPct} color="bg-slate-500" textColor="text-slate-400" />
              <SentimentBar label="Negativo" percent={negPct} color="bg-red-500" textColor="text-red-400" />
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}
