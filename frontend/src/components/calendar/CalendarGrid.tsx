"use client";

import { useState, useMemo } from "react";
import { ChevronLeft, ChevronRight, Flag } from "lucide-react";

// ─── Types (permisivos para no acoplar con la página) ───
interface GridEvent {
  id: string;
  title: string;
  date: string;
  time?: string;
  category: string;
  priority?: string;
  status?: string;
}
interface GridMilestone {
  name: string;
  date: string;
  severity: string;
}

interface Props {
  events: GridEvent[];
  milestones: GridMilestone[];
  view: "mes" | "semana";
  onSelectEvent: (e: GridEvent) => void;
  onSelectDate: (dateStr: string) => void;
}

const MONTHS = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];
const DOW = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

const catColor: Record<string, string> = {
  reunion: "bg-blue-500",
  tarea: "bg-amber-500",
  hito: "bg-purple-500",
  otro: "bg-gray-400",
};
const priColor: Record<string, string> = {
  critica: "bg-red-500",
  alta: "bg-orange-500",
};

function fmt(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Lunes como primer día. getDay(): 0=dom..6=sáb → índice 0=lun..6=dom
function mondayIndex(d: Date): number {
  return (d.getDay() + 6) % 7;
}

export default function CalendarGrid({ events, milestones, view, onSelectEvent, onSelectDate }: Props) {
  const [cursor, setCursor] = useState(() => new Date());
  const todayStr = fmt(new Date());

  // Mapa fecha → { events, milestones }
  const byDate = useMemo(() => {
    const m: Record<string, { events: GridEvent[]; milestones: GridMilestone[] }> = {};
    for (const e of events) {
      (m[e.date] ??= { events: [], milestones: [] }).events.push(e);
    }
    for (const ms of milestones) {
      (m[ms.date] ??= { events: [], milestones: [] }).milestones.push(ms);
    }
    // ordenar eventos por hora dentro de cada día
    for (const k of Object.keys(m)) {
      m[k].events.sort((a, b) => (a.time || "99:99").localeCompare(b.time || "99:99"));
    }
    return m;
  }, [events, milestones]);

  function shift(delta: number) {
    const d = new Date(cursor);
    if (view === "mes") d.setMonth(d.getMonth() + delta);
    else d.setDate(d.getDate() + delta * 7);
    setCursor(d);
  }

  // ─── construir las celdas ───
  let cells: Date[] = [];
  let headerLabel = "";

  if (view === "mes") {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const start = new Date(first);
    start.setDate(first.getDate() - mondayIndex(first)); // retroceder al lunes
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      cells.push(d);
    }
    headerLabel = `${MONTHS[cursor.getMonth()]} ${cursor.getFullYear()}`;
  } else {
    const start = new Date(cursor);
    start.setDate(cursor.getDate() - mondayIndex(cursor));
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      cells.push(d);
    }
    const end = cells[6];
    headerLabel = `${cells[0].getDate()} ${MONTHS[cells[0].getMonth()].slice(0, 3)} – ${end.getDate()} ${MONTHS[end.getMonth()].slice(0, 3)} ${end.getFullYear()}`;
  }

  const monthOfCursor = cursor.getMonth();

  return (
    <div>
      {/* Navegación */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-1">
          <button onClick={() => shift(-1)} className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-[#0f1729] transition-colors">
            <ChevronLeft size={16} className="text-campaign-text-sec" />
          </button>
          <button onClick={() => shift(1)} className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-[#0f1729] transition-colors">
            <ChevronRight size={16} className="text-campaign-text-sec" />
          </button>
          <button
            onClick={() => setCursor(new Date())}
            className="ml-2 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider rounded-lg border border-gray-200 dark:border-[#1e3054] text-campaign-text-sec hover:bg-gray-100 dark:hover:bg-[#0f1729] transition-colors"
          >
            Hoy
          </button>
        </div>
        <h3 className="text-sm font-black text-campaign-text dark:text-foreground capitalize">{headerLabel}</h3>
      </div>

      {/* Encabezado de días */}
      <div className="grid grid-cols-7 gap-1 mb-1">
        {DOW.map(d => (
          <div key={d} className="text-center text-[9px] font-black uppercase tracking-wider text-campaign-text-sec/40 py-1">
            {d}
          </div>
        ))}
      </div>

      {/* Celdas */}
      {view === "mes" ? (
        <div className="grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            const ds = fmt(d);
            const data = byDate[ds];
            const isToday = ds === todayStr;
            const isOtherMonth = d.getMonth() !== monthOfCursor;
            const evs = data?.events || [];
            const mss = data?.milestones || [];
            return (
              <button
                key={i}
                onClick={() => onSelectDate(ds)}
                className={`min-h-[84px] text-left p-1.5 rounded-lg border transition-all ${
                  isToday
                    ? "border-campaign-primary dark:border-cyan-500 bg-campaign-primary/5 dark:bg-cyan-500/5"
                    : "border-gray-100 dark:border-[#1e3054] hover:border-gray-200 dark:hover:border-[#2a3f6a]"
                } ${isOtherMonth ? "opacity-40" : ""}`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className={`text-[11px] font-bold ${isToday ? "text-campaign-primary dark:text-cyan-400" : "text-campaign-text-sec"}`}>
                    {d.getDate()}
                  </span>
                  {mss.length > 0 && <Flag size={9} className="text-purple-500" />}
                </div>
                <div className="space-y-0.5">
                  {mss.slice(0, 1).map((ms, j) => (
                    <div key={`m${j}`} className="text-[8px] font-bold px-1 py-0.5 rounded bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-300 truncate">
                      {ms.name}
                    </div>
                  ))}
                  {evs.slice(0, 3).map(e => (
                    <div
                      key={e.id}
                      onClick={(ev) => { ev.stopPropagation(); onSelectEvent(e); }}
                      className={`text-[8px] font-semibold px-1 py-0.5 rounded text-white truncate cursor-pointer ${
                        priColor[e.priority || ""] || catColor[e.category] || catColor.otro
                      } ${e.status === "finalizado" ? "opacity-50 line-through" : ""}`}
                    >
                      {e.time ? `${e.time} ` : ""}{e.title}
                    </div>
                  ))}
                  {evs.length > 3 && (
                    <div className="text-[8px] font-bold text-campaign-text-sec/50 px-1">+{evs.length - 3} más</div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            const ds = fmt(d);
            const data = byDate[ds];
            const isToday = ds === todayStr;
            const evs = data?.events || [];
            const mss = data?.milestones || [];
            return (
              <div
                key={i}
                className={`min-h-[320px] p-1.5 rounded-lg border ${
                  isToday
                    ? "border-campaign-primary dark:border-cyan-500 bg-campaign-primary/5 dark:bg-cyan-500/5"
                    : "border-gray-100 dark:border-[#1e3054]"
                }`}
              >
                <button onClick={() => onSelectDate(ds)} className="w-full text-center mb-2">
                  <span className={`text-sm font-black ${isToday ? "text-campaign-primary dark:text-cyan-400" : "text-campaign-text-sec"}`}>
                    {d.getDate()}
                  </span>
                </button>
                <div className="space-y-1">
                  {mss.map((ms, j) => (
                    <div key={`m${j}`} className="text-[9px] font-bold px-1.5 py-1 rounded bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-300">
                      <Flag size={8} className="inline mr-0.5" />{ms.name}
                    </div>
                  ))}
                  {evs.map(e => (
                    <button
                      key={e.id}
                      onClick={() => onSelectEvent(e)}
                      className={`w-full text-left text-[9px] font-semibold px-1.5 py-1 rounded text-white truncate ${
                        priColor[e.priority || ""] || catColor[e.category] || catColor.otro
                      } ${e.status === "finalizado" ? "opacity-50 line-through" : ""}`}
                    >
                      {e.time ? `${e.time} · ` : ""}{e.title}
                    </button>
                  ))}
                  {evs.length === 0 && mss.length === 0 && (
                    <div className="text-[9px] text-campaign-text-sec/20 text-center pt-4">—</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
