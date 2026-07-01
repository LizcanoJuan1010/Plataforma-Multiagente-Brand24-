"use client";

import { useMemo, useState } from "react";
import { ResponsiveContainer, Treemap, Tooltip } from "recharts";
import { ChevronRight, Home } from "lucide-react";
import { fmtCOP, fmtPct } from "@/lib/financiero/pgn-api";
import { execState, type ExecState } from "@/lib/financiero/budgetColor";
import type { PgnTreeSector, PgnTreeEntity, PgnEntity } from "@/lib/financiero/pgn-types";

/* ----------------------------------------------------------------
   Paleta del heatmap — tonos profundos semi-translúcidos con
   gradiente vertical (claro arriba → profundo abajo) que se funden
   con el fondo `#0b1222`. Las métricas usan un acento brillante del
   mismo matiz. Mismas reglas de negocio que `execState`.
   ---------------------------------------------------------------- */
const CELL_PALETTE: Record<ExecState, { gid: string; from: string; to: string; metric: string; label: string }> = {
  normal:    { gid: "tm-grad-normal",    from: "#34d399", to: "#047857", metric: "#6ee7b7", label: "Normal (5–85%)" },
  acelerada: { gid: "tm-grad-acelerada", from: "#fb7185", to: "#9f1239", metric: "#fda4af", label: "Acelerada (>85%)" },
  estancada: { gid: "tm-grad-estancada", from: "#38bdf8", to: "#075985", metric: "#7dd3fc", label: "Estancada (<5%)" },
};
const PALETTE_ORDER: ExecState[] = ["normal", "acelerada", "estancada"];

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
  const [hovered, setHovered] = useState<string | null>(null);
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

      <div
        className="relative h-[440px] rounded-2xl overflow-hidden border border-[#1e3054]/80 bg-gradient-to-br from-[#0b1222] to-[#0f1b34] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.03)]"
        onMouseLeave={() => setHovered(null)}
      >
        {/* Defs SVG globales (gradientes + sombra de texto), referenciados por id. */}
        <svg width="0" height="0" aria-hidden className="absolute">
          <TreemapDefs />
        </svg>
        <ResponsiveContainer width="100%" height="100%">
          <Treemap
            data={current as never}
            dataKey="value"
            nameKey="name"
            stroke="none"
            isAnimationActive={false}
            content={<TreemapCell metaByName={metaByName} hovered={hovered} onHover={setHovered} />}
            onClick={((node: { name?: string }) => pick(node?.name)) as never}
          >
            <Tooltip content={<TreemapTooltip metaByName={metaByName} />} cursor={false} />
          </Treemap>
        </ResponsiveContainer>
      </div>

      {/* Legend */}
      <div className="mt-2.5 flex flex-wrap gap-3 text-[10px] text-slate-400">
        {PALETTE_ORDER.map((s) => {
          const p = CELL_PALETTE[s];
          return (
            <span key={s} className="flex items-center gap-1.5">
              <span
                className="w-3 h-3 rounded-[4px]"
                style={{ background: `linear-gradient(160deg, ${p.from}, ${p.to})` }}
              />
              {p.label}
            </span>
          );
        })}
      </div>
    </div>
  );
}

interface CellProps {
  x?: number; y?: number; width?: number; height?: number;
  name?: string; depth?: number;
  metaByName?: Record<string, TmNode>;
  hovered?: string | null;
  onHover?: (name: string | null) => void;
}

/** Definiciones SVG (gradientes + sombra de texto). Se montan una sola vez
 *  en un <svg> oculto del contenedor; las celdas las referencian por id. */
function TreemapDefs() {
  return (
    <defs>
      {PALETTE_ORDER.map((s) => {
        const p = CELL_PALETTE[s];
        return (
          <linearGradient key={p.gid} id={p.gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={p.from} stopOpacity={0.96} />
            <stop offset="100%" stopColor={p.to} stopOpacity={0.96} />
          </linearGradient>
        );
      })}
      {/* Sombra suave para garantizar legibilidad del texto sobre cualquier relleno. */}
      <filter id="tm-text-shadow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="1" stdDeviation="0.9" floodColor="#000" floodOpacity={0.6} />
      </filter>
    </defs>
  );
}

const GAP = 3; // separación real entre celdas (deja ver el fondo)

function TreemapCell({
  x = 0, y = 0, width = 0, height = 0, name = "",
  metaByName = {}, hovered = null, onHover,
}: CellProps) {
  const meta = metaByName[name];
  // El nodo raíz (y cualquier nodo sin metadata) no se dibuja: deja ver el fondo.
  if (!meta) return null;

  const state: ExecState = execState(meta.ejecucion_pct);
  const pal = CELL_PALETTE[state];

  // Celda con gap real (inset) + esquinas redondeadas.
  const ix = x + GAP, iy = y + GAP;
  const iw = Math.max(0, width - GAP * 2);
  const ih = Math.max(0, height - GAP * 2);
  const radius = Math.min(9, iw / 3, ih / 3);

  const isHover = hovered != null && hovered === name;
  const showText = iw > 60 && ih > 28;
  const showValue = iw > 64 && ih > 42;
  const showPct = iw > 92 && ih > 60;
  const maxChars = Math.max(3, Math.floor(iw / 7.2));

  return (
    <g
      style={{ cursor: "pointer" }}
      onMouseEnter={() => onHover?.(name)}
    >
      <rect
        x={ix}
        y={iy}
        width={iw}
        height={ih}
        rx={radius}
        ry={radius}
        fill={`url(#${pal.gid})`}
        stroke={isHover ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.07)"}
        strokeWidth={isHover ? 1.75 : 1}
        style={{
          transition: "filter .18s ease, stroke .18s ease",
          filter: isHover
            ? "brightness(1.14) saturate(1.05) drop-shadow(0 4px 10px rgba(0,0,0,0.45))"
            : "none",
        }}
      />
      {showText && (
        <g className="pointer-events-none" filter="url(#tm-text-shadow)">
          <text x={ix + 9} y={iy + 18} fill="#ffffff" fontSize={11.5} fontWeight={700}>
            {name.length > maxChars ? name.slice(0, maxChars) + "…" : name}
          </text>
          {showValue && meta && (
            <text x={ix + 9} y={iy + 34} fill="#eef2f7" fontSize={10.5} fontWeight={600}>
              {fmtCOP(meta.value)}
            </text>
          )}
          {showPct && meta && (
            <text x={ix + 9} y={iy + 49} fill={pal.metric} fontSize={9.5} fontWeight={700}>
              {fmtPct(meta.ejecucion_pct, 1)} ejec.
            </text>
          )}
        </g>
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
