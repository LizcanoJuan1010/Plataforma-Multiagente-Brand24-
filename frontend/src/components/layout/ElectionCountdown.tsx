"use client";

import { useSyncExternalStore } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CalendarClock } from "lucide-react";

const ELECTION_TS = Date.UTC(2026, 4, 31, 13, 0, 0);

function subscribeTick(cb: () => void) {
  const id = setInterval(cb, 1000);
  return () => clearInterval(id);
}
function getClientSnapshot() {
  return Math.floor(Date.now() / 1000);
}
function getServerSnapshot() {
  return 0;
}

function useCountdown() {
  const nowSec = useSyncExternalStore(subscribeTick, getClientSnapshot, getServerSnapshot);
  if (nowSec === 0) return null;

  const diff = Math.max(0, ELECTION_TS - nowSec * 1000);
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const finished = diff === 0;

  return { days, hours, minutes, seconds, finished };
}

interface UnitProps {
  value: number;
  suffix: string;
  pad?: boolean;
  accent?: boolean;
}

function Unit({ value, suffix, pad = true, accent = false }: UnitProps) {
  const text = pad ? value.toString().padStart(2, "0") : value.toString();
  const width = text.length === 3 ? "w-[26px]" : text.length === 2 ? "w-[18px]" : "w-[12px]";
  return (
    <span className="inline-flex items-baseline gap-[3px] font-black tabular-nums">
      <span className={`relative inline-block ${width} h-[14px] overflow-hidden`}>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={text}
            initial={{ y: -10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 10, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className={`absolute inset-0 flex items-center justify-center text-[13px] leading-none ${
              accent
                ? "text-amber-600 dark:text-campaign-yellow"
                : "text-slate-900 dark:text-white"
            }`}
          >
            {text}
          </motion.span>
        </AnimatePresence>
      </span>
      <span className="text-[9px] font-bold text-slate-600 dark:text-slate-400 leading-none">
        {suffix}
      </span>
    </span>
  );
}

/**
 * Full-width sub-navbar strip. Always visible, adapts on mobile.
 */
export function ElectionCountdownBar() {
  const data = useCountdown();

  return (
    <div className="election-countdown-bar relative w-full bg-gradient-to-r from-campaign-primary/[0.08] via-campaign-yellow/[0.06] to-campaign-primary/[0.08] dark:from-[#0b1426] dark:via-[#0b1426] dark:to-[#0b1426] border-b border-campaign-primary/15 dark:border-[#1e3054]">
      <div
        aria-hidden
        className="absolute inset-0 bg-gradient-to-r from-transparent via-campaign-primary/[0.05] to-transparent dark:via-[#4A7AE5]/[0.06] pointer-events-none"
      />
      <div className="relative flex items-center justify-center gap-2 sm:gap-3 px-3 py-1.5">
        {/* Icon with pulse */}
        <div className="relative flex items-center justify-center flex-shrink-0">
          <CalendarClock
            size={14}
            className="text-campaign-primary dark:text-[#4A7AE5]"
            strokeWidth={2.5}
          />
          <motion.span
            className="absolute -top-0.5 -right-1 w-1.5 h-1.5 rounded-full bg-campaign-red"
            animate={{ scale: [1, 1.4, 1], opacity: [0.6, 1, 0.6] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
            aria-hidden
          />
        </div>

        {/* Label — shortens on small screens */}
        <span className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-[0.15em] sm:tracking-[0.18em] text-campaign-dark dark:text-[#4A7AE5] whitespace-nowrap">
          <span className="hidden sm:inline">Elección presidencial</span>
          <span className="sm:hidden">Elecciones</span>
        </span>

        <span className="text-campaign-text-sec/40 dark:text-slate-500/60 text-[10px]">
          ·
        </span>

        {/* Countdown values */}
        {!data ? (
          <span className="text-[11px] font-bold tabular-nums text-campaign-text-sec dark:text-slate-400">
            --d --h --m --s
          </span>
        ) : data.finished ? (
          <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-campaign-yellow">
            Elecciones en curso
          </span>
        ) : (
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Unit value={data.days} suffix="d" pad={false} />
            <span className="text-campaign-text-sec/40 dark:text-slate-500/50 text-[11px] font-black">:</span>
            <Unit value={data.hours} suffix="h" />
            <span className="text-campaign-text-sec/40 dark:text-slate-500/50 text-[11px] font-black">:</span>
            <Unit value={data.minutes} suffix="m" />
            <span className="text-campaign-text-sec/40 dark:text-slate-500/50 text-[11px] font-black">:</span>
            <Unit value={data.seconds} suffix="s" accent />
          </div>
        )}

        {/* Date suffix — desktop only */}
        <span className="hidden md:inline text-campaign-text-sec/40 dark:text-slate-500/60 text-[10px]">
          ·
        </span>
        <span className="hidden md:inline text-[9.5px] font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500 whitespace-nowrap">
          31 may 2026 · 8:00 AM
        </span>
      </div>
    </div>
  );
}
