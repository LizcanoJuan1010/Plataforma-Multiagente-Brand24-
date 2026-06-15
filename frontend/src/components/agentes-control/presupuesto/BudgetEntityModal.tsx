"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  X, Activity, Building2, FileSearch, LineChart as LineIcon,
} from "lucide-react";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend,
} from "recharts";
import { fetchPgnHistory, fmtCOP, fmtPct } from "@/lib/financiero/pgn-api";
import { execMeta } from "@/lib/financiero/budgetColor";
import type { PgnEntity, PgnHistoryRow } from "@/lib/financiero/pgn-types";
import { EntityProfileModal } from "@/components/inteligencia/EntityProfileModal";

interface Props {
  entity: PgnEntity;
  onClose: () => void;
}

function pct(n: number | undefined, apr: number, val: number): number {
  if (typeof n === "number" && isFinite(n)) return n;
  return apr > 0 ? (val / apr) * 100 : 0;
}

export function BudgetEntityModal({ entity, onClose }: Props) {
  const [history, setHistory] = useState<PgnHistoryRow[]>([]);
  // Init perezoso: sin código de entidad no hay histórico que cargar.
  const [loadingHist, setLoadingHist] = useState<boolean>(() => Boolean(entity.codigo_entidad));
  const [showContracts, setShowContracts] = useState(false);

  const apr = entity.apropiacion_vigente || 0;
  const com = entity.compromisos || 0;
  const obl = entity.obligaciones || 0;
  const pag = entity.pagos || 0;
  const ejec = pct(entity.ejecucion_pct, apr, com);
  const oblPct = pct(entity.obligado_pct, apr, obl);
  const pagPct = pct(entity.pagado_pct, apr, pag);
  const meta = execMeta(ejec);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handleEsc);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleEsc);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  useEffect(() => {
    const codigo = entity.codigo_entidad;
    if (!codigo) return;
    let active = true;
    fetchPgnHistory(codigo, 60)
      .then((r) => { if (active) setHistory(r.rows || []); })
      .catch(() => { if (active) setHistory([]); })
      .finally(() => { if (active) setLoadingHist(false); });
    return () => { active = false; };
  }, [entity.codigo_entidad]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.div
        initial={{ opacity: 0, y: 30, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", damping: 25, stiffness: 300 }}
        className="bg-[#0f1729] border border-[#1e3054] rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="sticky top-0 bg-[#0f1729]/95 backdrop-blur-md border-b border-[#1e3054] p-4 sm:p-5 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/20 to-emerald-500/20 border border-amber-500/30 flex items-center justify-center shrink-0">
              <Building2 size={18} className="text-amber-300" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-300/70">Entidad · PGN</p>
              <h2 className="text-base font-black text-white mt-0.5 truncate">{entity.nombre_entidad || "—"}</h2>
              <p className="text-[10px] text-slate-500 mt-0.5">
                Código {entity.codigo_entidad || "n/d"} · {entity.nombre_sector || "Sector no especificado"}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white shrink-0 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 min-h-0 space-y-5">
          {/* Estado de ejecución */}
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: meta.color }} />
            <span className={`text-xs font-bold ${meta.textClass}`}>Ejecución {meta.label}</span>
          </div>

          {/* KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <KPI label="Apropiación" value={fmtCOP(apr)} sub="COP" color="text-cyan-300" />
            <KPI label="Compromiso" value={fmtPct(ejec)} sub={fmtCOP(com)} color="text-emerald-300" />
            <KPI label="Obligación" value={fmtPct(oblPct)} sub={fmtCOP(obl)} color="text-amber-300" />
            <KPI label="Pagado" value={fmtPct(pagPct)} sub={fmtCOP(pag)} color="text-purple-300" />
          </div>

          {/* Cadena de gasto */}
          <SpendingChain ejec={ejec} obl={oblPct} pag={pagPct} />

          {/* Histórico 60d */}
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-2 flex items-center gap-1.5">
              <LineIcon size={11} /> Evolución 60 días
            </p>
            {loadingHist ? (
              <p className="text-[11px] text-slate-500 py-6 text-center">Cargando histórico…</p>
            ) : history.length < 2 ? (
              <p className="text-[11px] text-slate-600 py-6 text-center bg-[#0f172a] border border-[#1e3054] rounded-xl">
                Aún no hay snapshots suficientes. El monitor diario acumula un punto cada mañana.
              </p>
            ) : (
              <div className="h-56 bg-[#0f172a] border border-[#1e3054] rounded-xl p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={history} margin={{ top: 5, right: 14, bottom: 5, left: 0 }}>
                    <CartesianGrid stroke="#1e3054" strokeDasharray="3 3" />
                    <XAxis dataKey="observed_date" stroke="#475569" fontSize={9} tickFormatter={(v) => v?.slice(5) || ""} />
                    <YAxis stroke="#475569" fontSize={9} tickFormatter={(v) => fmtCOP(v)} width={42} />
                    <Tooltip
                      contentStyle={{ background: "#162036", border: "1px solid #1e3054", borderRadius: 8, fontSize: 11 }}
                      formatter={((v: number) => fmtCOP(Number(v))) as never}
                      labelStyle={{ color: "#e2e8f0" }}
                    />
                    <Legend wrapperStyle={{ fontSize: 9 }} />
                    <Line type="monotone" dataKey="apropiacion_vigente" name="Apropiación" stroke="#22d3ee" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="compromisos" name="Compromisos" stroke="#10b981" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="obligaciones" name="Obligaciones" stroke="#f59e0b" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="pagos" name="Pagos" stroke="#a78bfa" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Cruce con contratación pública */}
          <button
            onClick={() => setShowContracts(true)}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500/15 to-emerald-500/15 border border-amber-500/30 hover:border-amber-400/60 text-amber-200 hover:text-white py-3 text-[12px] font-bold transition-colors"
          >
            <FileSearch size={15} />
            Ver contratos SECOP + anomalías fiscales de esta entidad
          </button>
        </div>
      </motion.div>

      {showContracts && entity.nombre_entidad && (
        <EntityProfileModal name={entity.nombre_entidad} onClose={() => setShowContracts(false)} />
      )}
    </div>
  );
}

function KPI({ label, value, sub, color }: { label: string; value: string; sub: string; color: string }) {
  return (
    <div className="bg-[#0f172a] border border-[#1e3054] rounded-xl p-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`text-lg sm:text-xl font-black ${color} mt-1`}>{value}</p>
      <p className="text-[10px] text-slate-400 mt-0.5">{sub}</p>
    </div>
  );
}

function SpendingChain({ ejec, obl, pag }: { ejec: number; obl: number; pag: number }) {
  const steps = [
    { label: "Apropiación", pct: 100, color: "from-cyan-500 to-cyan-400" },
    { label: "Compromiso", pct: ejec, color: "from-emerald-500 to-emerald-400" },
    { label: "Obligación", pct: obl, color: "from-amber-500 to-amber-400" },
    { label: "Pago", pct: pag, color: "from-purple-500 to-purple-400" },
  ];
  return (
    <div>
      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-2 flex items-center gap-1.5">
        <Activity size={11} /> Cadena de gasto
      </p>
      <div className="space-y-1.5">
        {steps.map((s) => (
          <div key={s.label} className="flex items-center gap-3">
            <span className="text-[11px] text-slate-400 w-24 shrink-0">{s.label}</span>
            <div className="flex-1 h-2.5 rounded-full bg-[#0f172a] overflow-hidden">
              <div className={`h-full bg-gradient-to-r ${s.color} transition-all`} style={{ width: `${Math.min(Math.max(s.pct, 0), 100)}%` }} />
            </div>
            <span className="text-[11px] font-bold text-white tabular-nums w-12 text-right">{fmtPct(s.pct, 1)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
