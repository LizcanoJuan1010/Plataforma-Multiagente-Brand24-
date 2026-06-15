"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SunburstChart } from "recharts";
import { ChevronRight, Home } from "lucide-react";
import { fmtCOP } from "@/lib/financiero/pgn-api";
import { budgetColor, EXEC_LEGEND } from "@/lib/financiero/budgetColor";
import type { PgnTreeSector, PgnTreeEntity, PgnEntity } from "@/lib/financiero/pgn-types";

interface Props {
  sectors: PgnTreeSector[];
  onSelectEntity: (e: PgnEntity) => void;
}

interface SunNode {
  name: string;
  value?: number;
  fill?: string;
  ejecucion_pct?: number;
  children?: SunNode[];
  __sectorName?: string;
  __entity?: PgnTreeEntity;
  __group?: boolean;
}

const ENTITIES_PER_SECTOR = 12;

function entityNode(e: PgnTreeEntity): SunNode {
  return {
    name: e.nombre_entidad || e.codigo_entidad || "—",
    value: Math.max(e.apropiacion_vigente || 0, 1),
    fill: budgetColor(e.ejecucion_pct || 0),
    ejecucion_pct: e.ejecucion_pct || 0,
    __entity: e,
  };
}

function sectorNode(s: PgnTreeSector): SunNode {
  const live = s.children.filter((e) => (e.apropiacion_vigente || 0) > 0);
  const top = live.slice(0, ENTITIES_PER_SECTOR);
  const rest = live.slice(ENTITIES_PER_SECTOR);
  const children = top.map(entityNode);
  if (rest.length) {
    const restApr = rest.reduce((a, e) => a + (e.apropiacion_vigente || 0), 0);
    children.push({ name: `Otras ${rest.length}`, value: Math.max(restApr, 1), fill: "#334155", __group: true });
  }
  return {
    name: s.nombre,
    // recharts SunburstChart NO suma children: cada nodo necesita su propio value.
    value: Math.max(s.apropiacion || 0, 1),
    fill: budgetColor(s.ejecucion_pct || 0),
    ejecucion_pct: s.ejecucion_pct || 0,
    __sectorName: s.nombre,
    children,
  };
}

export function BudgetSunburst({ sectors, onSelectEntity }: Props) {
  const [rootName, setRootName] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const height = 440;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setWidth(Math.max(280, Math.floor(w)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const data = useMemo<SunNode>(() => {
    const live = sectors.filter((s) => (s.apropiacion || 0) > 0);
    if (rootName) {
      const sec = live.find((s) => s.nombre === rootName);
      if (sec) return sectorNode(sec);
    }
    const sectorNodes = live.map(sectorNode);
    const total = sectorNodes.reduce((a, n) => a + (n.value || 0), 0);
    return { name: "PGN", value: Math.max(total, 1), fill: "#1e293b", children: sectorNodes };
  }, [sectors, rootName]);

  const handleClick = (node: SunNode) => {
    if (!node) return;
    if (node.__entity) {
      onSelectEntity(node.__entity as PgnEntity);
    } else if (node.__sectorName) {
      setRootName((prev) => (prev === node.__sectorName ? null : node.__sectorName ?? null));
    }
  };

  return (
    <div>
      {/* Breadcrumb */}
      <div className="flex items-center gap-1.5 mb-3 text-[11px]">
        <button
          onClick={() => setRootName(null)}
          className={`flex items-center gap-1 px-2 py-1 rounded-md transition-colors ${
            rootName ? "text-slate-400 hover:text-white hover:bg-[#1e3054]/40" : "text-emerald-300 font-bold"
          }`}
        >
          <Home size={11} /> PGN
        </button>
        {rootName && (
          <>
            <ChevronRight size={11} className="text-slate-600" />
            <span className="px-2 py-1 rounded-md text-amber-300 font-bold truncate max-w-[60%]">{rootName}</span>
          </>
        )}
        <span className="ml-auto text-[10px] text-slate-500">
          {rootName ? "Clic en el centro para volver · clic en entidad → detalle" : "Clic en un sector para profundizar"}
        </span>
      </div>

      <div ref={wrapRef} className="rounded-xl overflow-hidden bg-[#0f172a] border border-[#1e3054] flex items-center justify-center" style={{ height }}>
        <SunburstChart
          data={data as never}
          width={width}
          height={height}
          dataKey="value"
          innerRadius={54}
          ringPadding={3}
          stroke="#0f172a"
          // Etiquetas: blanco limpio, SIN el contorno negro por defecto de recharts
          // (su default es fill:black + stroke:#FFF con paintOrder 'stroke fill').
          textOptions={{ fill: "#ffffff", stroke: "transparent", strokeWidth: 0, fontWeight: 600, fontSize: "10px", pointerEvents: "none" } as never}
          onClick={handleClick as never}
        />
      </div>

      <div className="mt-2 flex flex-wrap gap-3 text-[10px] text-slate-500">
        <span className="text-slate-500">Total: <span className="text-cyan-300 font-bold">{fmtCOP(sectors.reduce((a, s) => a + (s.apropiacion || 0), 0))}</span></span>
        {EXEC_LEGEND.map((l) => (
          <span key={l.state} className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded" style={{ background: l.color }} />
            {l.label}
          </span>
        ))}
      </div>
    </div>
  );
}
