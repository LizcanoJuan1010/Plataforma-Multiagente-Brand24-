"use client";

import { useEffect, useRef, useState } from "react";
import { TrendingUp, ArrowRight } from "lucide-react";
import Link from "next/link";

const API_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

export function SentimentCard() {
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
        let p = 0, n = 0, u = 0;
        for (const c of arr) {
          if (c.sentiment === "positive") p++;
          else if (c.sentiment === "negative") n++;
          else if (c.sentiment === "neutral") u++;
        }
        setPos(p);
        setNeg(n);
        setNeu(u);

        // Auto-retry if empty (backend warming up)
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
    <Link href="/redes-sociales" className="block">
      <div className="relative bg-[#162036] border border-[#1e3054] rounded-[32px] p-6 overflow-hidden group hover:shadow-lg hover:shadow-emerald-500/10 transition-all duration-500 cursor-pointer hover:scale-[1.02]">
        <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/5 rounded-full blur-2xl group-hover:bg-emerald-500/10 transition-all" />
        <div className="flex justify-between items-start mb-2 relative z-10">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Sentimiento Total</p>
            <p className="text-[9px] font-semibold text-slate-600 mt-0.5">Todos los candidatos · {total > 0 ? total.toLocaleString("es-CO") : 0} menciones · 7 días</p>
          </div>
          <div className="p-2.5 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <TrendingUp size={18} />
          </div>
        </div>
        <h3 className="text-4xl font-black tracking-tighter text-white relative z-10 mt-3">{posPct}%</h3>
        <p className="text-[10px] font-bold text-emerald-400/80 relative z-10 mt-0.5">positivo agregado</p>
        <div className="flex items-center gap-1.5 mt-3 relative z-10">
          <div className="flex-1 h-2 rounded-full bg-[#0f1729] overflow-hidden flex">
            <div className="h-full bg-emerald-500 rounded-l-full transition-all duration-700" style={{ width: `${posPct}%` }} />
            <div className="h-full bg-slate-500 transition-all duration-700" style={{ width: `${neuPct}%` }} />
            <div className="h-full bg-red-500 rounded-r-full transition-all duration-700" style={{ width: `${negPct}%` }} />
          </div>
        </div>
        <div className="flex items-center gap-3 mt-2 relative z-10">
          <span className="text-[10px] font-bold text-emerald-400">{posPct}% pos</span>
          <span className="text-[10px] font-bold text-slate-500">{neuPct}% neu</span>
          <span className="text-[10px] font-bold text-red-400">{negPct}% neg</span>
        </div>
        <span className="mt-3 inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-[0.2em] text-emerald-400 relative z-10">Ver desglose por candidato <ArrowRight size={12} /></span>
      </div>
    </Link>
  );
}
