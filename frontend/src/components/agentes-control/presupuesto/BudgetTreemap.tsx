"use client";

import { useMemo, useState } from "react";
import { ResponsiveContainer, Treemap, Tooltip } from "recharts";
import { ChevronRight, Home } from "lucide-react";
import { fmtCOP, fmtPct } from "@/lib/financiero/pgn-api";
import { budgetColor, EXEC_LEGEND } from "@/lib/financiero/budgetColor";
import type { PgnTreeSector, PgnTreeEntity, PgnEntity } from "@/lib/financiero/pgn-types";

interface Props {
  sectors: PgnTreeSector[];
  onSelectEntity: (e: PgnEntity) => void;
  /** Drill controlado (opcional). Si no se pasa, usa estado interno. */
  drill?: string | null;
  onDrillChange?: (d: string | null) => void;
}

interface TmNode {
  name: string;
  value: number;
  ejecucion_pct: number;
  kind: "sector" | "entity";
  sector?: PgnTreeSector;
  entity?: PgnTreeEntity;
}

export function BudgetTreemap({ sectors, onSelectEntity, drill: drillProp, onDrillChange }: Props) {
  const [internalDrill, setInternalDrill] = useState<string | null>(null);
  const drill = drillProp !== undefined ? drillProp : internalDrill;
  const setDrill = (d: string | null) => {
    if (onDrillChange) onDrillChange(d);
    else setInternalDrill(d);
  };

  const current = useMemo<TmNode[]>(() => {
    if (drill) {
      const sec = sectors.find((s) => s.nombre === drill);
      if (!sec) return [];
      return sec.children
        .filter((e) => (e.apropiacion_vigente || 0) > 0)
        .map((e) => ({
          name: e.nombre_entidad || e.codigo_entidad || "—",
          value: Math.max(e.apropiacion_vigente || 0, 1),
          ejecucion_pct: e.ejecucion_pct || 0,
          kind: "entity" as const,
          entity: e,
        }));
    }
    return sectors
      .filter((s) => (s.apropiacion || 0) > 0)
      .map((s) => ({
        name: s.nombre,
        value: Math.max(s.apropiacion || 0, 1),
        ejecucion_pct: s.ejecucion_pct || 0,
        kind: "sector" as const,
        sector: s,
      }));
  }, [sectors, drill]);

  const metaByName = useMemo(() => {
    const m: Record<string, TmNode> = {};
    current.forEach((n) => { m[n.name] = n; });
    return m;
  }, [current]);

  const pick = (name: string | undefined) => {
    if (!name) return;
    const node = metaByName[name];
    if (!node) return;
    if (node.kind === "sector") {
      setDrill(node.name);
    } else if (node.entity) {
      onSelectEntity(node.entity as PgnEntity);
    }
  };

  return (
    <div>
      {/* Breadcrumb */}
      <div className="flex items-center gap-1.5 mb-3 text-[11px]">
        <button
          onClick={() => setDrill(null)}
          className={`flex items-center gap-1 px-2 py-1 rounded-md transition-colors ${
            drill ? "text-slate-400 hover:text-white hover:bg-[#1e3054]/40" : "text-emerald-300 font-bold"
          }`}
        >
          <Home size={11} /> Sectores
        </button>
        {drill && (
          <>
            <ChevronRight size={11} className="text-slate-600" />
            <span className="px-2 py-1 rounded-md text-amber-300 font-bold truncate max-w-[60%]">{drill}</span>
          </>
        )}
        <span className="ml-auto text-[10px] text-slate-500">
          {drill ? "Clic en una entidad para el detalle" : "Clic en un sector para profundizar"}
        </span>
      </div>

      <div className="h-[440px] rounded-xl overflow-hidden bg-[#0f172a] border border-[#1e3054]">
        <ResponsiveContainer width="100%" height="100%">
          <Treemap
            data={current as never}
            dataKey="value"
            nameKey="name"
            stroke="#0f172a"
            isAnimationActive={false}
            content={<TreemapCell metaByName={metaByName} />}
            onClick={((node: { name?: string }) => pick(node?.name)) as never}
          >
            <Tooltip content={<TreemapTooltip metaByName={metaByName} />} />
          </Treemap>
        </ResponsiveContainer>
      </div>

      {/* Legend */}
      <div className="mt-2 flex flex-wrap gap-3 text-[10px] text-slate-500">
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

interface CellProps {
  x?: number; y?: number; width?: number; height?: number;
  name?: string; depth?: number;
  metaByName?: Record<string, TmNode>;
}

function TreemapCell({ x = 0, y = 0, width = 0, height = 0, name = "", metaByName = {} }: CellProps) {
  const meta = metaByName[name];
  const color = meta ? budgetColor(meta.ejecucion_pct) : "#1e3054";
  const showText = width > 64 && height > 30;
  const showPct = width > 90 && height > 48;
  return (
    <g style={{ cursor: "pointer" }}>
      <rect x={x} y={y} width={width} height={height} fill={color} fillOpacity={0.88} stroke="#0f172a" strokeWidth={2} rx={3} />
      {showText && (
        <>
          <text x={x + 7} y={y + 17} fill="#fff" fontSize={11} fontWeight={700} className="pointer-events-none">
            {name.length > Math.floor(width / 7) ? name.slice(0, Math.floor(width / 7)) + "…" : name}
          </text>
          <text x={x + 7} y={y + 32} fill="#e2e8f0" fontSize={10} className="pointer-events-none">
            {meta ? fmtCOP(meta.value) : ""}
          </text>
          {showPct && meta && (
            <text x={x + 7} y={y + 46} fill="#cbd5e1" fontSize={9} className="pointer-events-none">
              {fmtPct(meta.ejecucion_pct, 1)} ejec.
            </text>
          )}
        </>
      )}
    </g>
  );
}

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: { name?: string } }>;
  metaByName?: Record<string, TmNode>;
}

function TreemapTooltip({ active, payload, metaByName = {} }: TooltipProps) {
  if (!active || !payload?.length) return null;
  const name = payload[0]?.payload?.name;
  const meta = name ? metaByName[name] : undefined;
  if (!meta) return null;
  return (
    <div className="bg-[#162036] border border-[#1e3054] rounded-lg px-3 py-2 text-[11px] shadow-xl">
      <p className="text-white font-bold max-w-[220px] truncate">{meta.name}</p>
      <p className="text-cyan-300 tabular-nums mt-0.5">{fmtCOP(meta.value)} apropiación</p>
      <p className="text-slate-400 tabular-nums">{fmtPct(meta.ejecucion_pct, 1)} ejecución</p>
      <p className="text-[10px] text-slate-500 mt-1">
        {meta.kind === "sector" ? "Clic → ver entidades" : "Clic → detalle de entidad"}
      </p>
    </div>
  );
}
