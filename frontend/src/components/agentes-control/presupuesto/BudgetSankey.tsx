"use client";

import { useMemo, useState } from "react";
import { ResponsiveContainer, Sankey, Tooltip, Layer, Rectangle } from "recharts";
import { fmtCOP, fmtPct } from "@/lib/financiero/pgn-api";
import { budgetColor } from "@/lib/financiero/budgetColor";
import type { PgnTreeSector, PgnTotals } from "@/lib/financiero/pgn-types";

interface Props {
  sectors: PgnTreeSector[];
  totals: PgnTotals;
  /** Clic en un sector (modo "sectores") → la página salta al mapa drilleado. */
  onPickSector?: (sector: string) => void;
}

type Mode = "cadena" | "sectores";

interface SankeyNodeObj { name: string; color: string; sector?: string }
interface SankeyData { nodes: SankeyNodeObj[]; links: { source: number; target: number; value: number }[] }

const TOP_SECTORS = 12;

function buildChain(t: PgnTotals): SankeyData {
  const apr = t.apropiacion_vigente || 0;
  const com = t.compromisos || 0;
  const obl = t.obligaciones || 0;
  const pag = t.pagos || 0;
  const nodes: SankeyNodeObj[] = [];
  const links: { source: number; target: number; value: number }[] = [];
  const idx = (name: string, color: string) => {
    nodes.push({ name, color });
    return nodes.length - 1;
  };
  const nApr = idx("Apropiación", "#22d3ee");
  const nCom = idx("Compromiso", "#10b981");
  const nObl = idx("Obligación", "#f59e0b");
  const nPag = idx("Pago", "#a78bfa");
  const push = (s: number, target: number, v: number) => { if (v > 0) links.push({ source: s, target, value: v }); };
  push(nApr, nCom, com);
  push(nCom, nObl, obl);
  push(nObl, nPag, pag);
  // Fugas (lo que no avanza en cada etapa)
  const noCom = apr - com;
  const noObl = com - obl;
  const noPag = obl - pag;
  if (noCom > 0) push(nApr, idx("Sin comprometer", "#475569"), noCom);
  if (noObl > 0) push(nCom, idx("Sin obligar", "#64748b"), noObl);
  if (noPag > 0) push(nObl, idx("Pendiente de pago", "#7c8aa0"), noPag);
  return { nodes, links };
}

function buildSectors(sectors: PgnTreeSector[]): SankeyData {
  const live = sectors.filter((s) => (s.apropiacion || 0) > 0).slice(0, TOP_SECTORS);
  const nodes: SankeyNodeObj[] = [{ name: "PGN", color: "#1e293b" }];
  const links: { source: number; target: number; value: number }[] = [];
  live.forEach((s) => {
    nodes.push({ name: s.nombre, color: budgetColor(s.ejecucion_pct || 0), sector: s.nombre });
    links.push({ source: 0, target: nodes.length - 1, value: Math.max(s.apropiacion || 0, 1) });
  });
  return { nodes, links };
}

export function BudgetSankey({ sectors, totals, onPickSector }: Props) {
  const [mode, setMode] = useState<Mode>("cadena");
  const data = useMemo(() => (mode === "cadena" ? buildChain(totals) : buildSectors(sectors)), [mode, totals, sectors]);

  const handleClick = (item: { payload?: SankeyNodeObj }, type: string) => {
    if (type !== "node" || mode !== "sectores") return;
    const sector = item?.payload?.sector;
    if (sector && onPickSector) onPickSector(sector);
  };

  return (
    <div>
      <div className="flex items-center gap-1.5 mb-3">
        <ModeBtn active={mode === "cadena"} onClick={() => setMode("cadena")}>Cadena de gasto</ModeBtn>
        <ModeBtn active={mode === "sectores"} onClick={() => setMode("sectores")}>Top 12 sectores</ModeBtn>
        <span className="ml-auto text-[10px] text-slate-500">
          {mode === "cadena" ? "Dónde se estanca la plata: apropiado → comprometido → obligado → pagado" : "Clic en un sector → abre su mapa"}
        </span>
      </div>

      <div className="h-[440px] rounded-xl overflow-hidden bg-[#0f172a] border border-[#1e3054] p-2">
        <ResponsiveContainer width="100%" height="100%">
          <Sankey
            data={data}
            nodePadding={mode === "cadena" ? 40 : 12}
            nodeWidth={12}
            linkCurvature={0.5}
            iterations={32}
            margin={{ top: 14, right: 130, bottom: 14, left: 14 }}
            node={((props: NodeShapeProps) => <SankeyNodeShape {...props} />) as never}
            link={{ stroke: "#1e3054", strokeOpacity: 0.45 }}
            onClick={handleClick as never}
          >
            <Tooltip content={<SankeyTooltip />} />
          </Sankey>
        </ResponsiveContainer>
      </div>

      {mode === "cadena" && (
        <p className="mt-2 text-[10px] text-slate-500">
          Apropiación total <span className="text-cyan-300 font-bold">{fmtCOP(totals.apropiacion_vigente)}</span> ·
          ejecutado (comprometido) <span className="text-emerald-300 font-bold">{fmtPct(totals.ejecucion_pct, 1)}</span> ·
          pagado <span className="text-purple-300 font-bold">{fmtPct(totals.pagado_pct, 1)}</span>
        </p>
      )}
    </div>
  );
}

function ModeBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
        active ? "bg-amber-500/20 text-amber-200 border border-amber-500/40" : "text-slate-400 hover:text-white border border-transparent"
      }`}
    >
      {children}
    </button>
  );
}

interface NodeShapeProps {
  x?: number; y?: number; width?: number; height?: number;
  index?: number; payload?: SankeyNodeObj & { value?: number };
  containerWidth?: number;
}

function SankeyNodeShape({ x = 0, y = 0, width = 0, height = 0, payload }: NodeShapeProps) {
  const color = payload?.color || "#334155";
  const name = payload?.name || "";
  const value = payload?.value || 0;
  const isLeft = x < 120;
  return (
    <Layer>
      <Rectangle x={x} y={y} width={width} height={height} fill={color} fillOpacity={0.95} radius={2} style={{ cursor: payload?.sector ? "pointer" : "default" }} />
      <text
        x={isLeft ? x + width + 6 : x + width + 6}
        y={y + height / 2}
        textAnchor="start"
        dominantBaseline="middle"
        fontSize={10}
        fontWeight={700}
        fill="#e2e8f0"
        className="pointer-events-none"
      >
        {name.length > 22 ? name.slice(0, 22) + "…" : name}
      </text>
      {height > 16 && (
        <text x={x + width + 6} y={y + height / 2 + 12} textAnchor="start" dominantBaseline="middle" fontSize={9} fill="#94a3b8" className="pointer-events-none">
          {fmtCOP(value)}
        </text>
      )}
    </Layer>
  );
}

interface SankeyTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: { name?: string; value?: number; source?: { name?: string }; target?: { name?: string } } }>;
}

function SankeyTooltip({ active, payload }: SankeyTooltipProps) {
  if (!active || !payload?.length) return null;
  const p = payload[0]?.payload;
  if (!p) return null;
  const isLink = p.source && p.target;
  return (
    <div className="bg-[#162036] border border-[#1e3054] rounded-lg px-3 py-2 text-[11px] shadow-xl">
      {isLink ? (
        <p className="text-white font-bold">
          {p.source?.name} → {p.target?.name}
        </p>
      ) : (
        <p className="text-white font-bold max-w-[220px] truncate">{p.name}</p>
      )}
      <p className="text-cyan-300 tabular-nums mt-0.5">{fmtCOP(p.value || 0)}</p>
    </div>
  );
}
