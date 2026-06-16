"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Landmark, RefreshCw, Zap, Activity, LayoutGrid, Workflow,
  Building2, Award, AlertTriangle, LineChart as LineIcon, AlertCircle,
} from "lucide-react";
import { fetchPgnTree, triggerPgnScan, fmtCOP, fmtPct } from "@/lib/financiero/pgn-api";
import type { PgnTreeResponse, PgnEntity } from "@/lib/financiero/pgn-types";
import { BudgetTreemap } from "@/components/agentes-control/presupuesto/BudgetTreemap";
import { BudgetSankey } from "@/components/agentes-control/presupuesto/BudgetSankey";
import { BudgetEntityModal } from "@/components/agentes-control/presupuesto/BudgetEntityModal";
import { BudgetExecutionsList } from "@/components/agentes-control/presupuesto/BudgetExecutionsList";
import { PgnSectores } from "@/components/financiero/pgn/PgnSectores";
import { PgnAnomalias } from "@/components/financiero/pgn/PgnAnomalias";
import { PgnHistorico } from "@/components/financiero/pgn/PgnHistorico";

type HeroView = "treemap" | "sankey";
type TabId = "mapa" | "sectores" | "ranking" | "anomalias" | "historico";

const TABS: { id: TabId; label: string; icon: typeof Building2 }[] = [
  { id: "mapa", label: "Mapa de gasto", icon: LayoutGrid },
  { id: "sectores", label: "Sectores", icon: Building2 },
  { id: "ranking", label: "Ejecuciones", icon: Award },
  { id: "anomalias", label: "Anomalías", icon: AlertTriangle },
  { id: "historico", label: "Histórico", icon: LineIcon },
];

const HERO_VIEWS: { id: HeroView; label: string; icon: typeof LayoutGrid }[] = [
  { id: "treemap", label: "Mapa (heatmap)", icon: LayoutGrid },
  { id: "sankey", label: "Flujo", icon: Workflow },
];

const REFRESH_MS = 5 * 60 * 1000;

export default function PresupuestoControlPage() {
  const [tree, setTree] = useState<PgnTreeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [loadError, setLoadError] = useState(false);

  const [tab, setTab] = useState<TabId>("mapa");
  const [heroView, setHeroView] = useState<HeroView>("treemap");
  const [heroDrill, setHeroDrill] = useState<string | null>(null);
  const [selected, setSelected] = useState<PgnEntity | null>(null);

  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const data = await fetchPgnTree();
      if (data?.available) {
        setTree(data);
        setUpdatedAt(new Date());
      } else {
        // El backend respondió pero sin snapshot: sólo reemplazar si aún no
        // teníamos datos buenos (no degradar una vista que ya funcionaba).
        setTree((prev) => (prev?.available ? prev : data));
      }
    } catch {
      // Timeout / fallo de red: NO pisar los datos buenos ya cargados; sólo
      // marcamos error para mostrar un aviso suave (no el mensaje de "no hay snapshot").
      setLoadError(true);
      setTree((prev) => prev ?? { available: false });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    tickRef.current = setInterval(load, REFRESH_MS);
    return () => { if (tickRef.current) clearInterval(tickRef.current); };
  }, [load]);

  const scanNow = async () => {
    setScanning(true);
    try { await triggerPgnScan(); await load(); }
    catch { /* noop */ }
    finally { setScanning(false); }
  };

  const pickEntity = (e: PgnEntity) => setSelected(e);
  const pickSectorFromFlow = (sector: string) => {
    setHeroDrill(sector);
    setHeroView("treemap");
  };

  const totals = tree?.totals;
  const sectors = tree?.sectors || [];

  return (
    <>
      <div className="space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500/20 to-emerald-500/20 border border-amber-500/30 flex items-center justify-center shrink-0">
              <Landmark size={20} className="text-amber-300" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                Gestión de Presupuesto Nacional
              </h1>
              <p className="text-[12px] text-slate-400 mt-0.5">
                Ejecución del PGN sector→entidad · interactivo · Fuente: datos.gov.co (xjxk-qhsc)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {updatedAt && (
              loadError && tree?.available ? (
                <span className="flex items-center gap-1.5 text-[10px] text-amber-400" title="La API no respondió; mostrando la última carga.">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                  Sin conexión · última {updatedAt.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-[10px] text-slate-500">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Actualizado {updatedAt.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}
                </span>
              )
            )}
            <button
              onClick={load}
              className="p-2 rounded-lg bg-[#162036] border border-[#1e3054] hover:border-emerald-500/40 text-slate-400 hover:text-emerald-300 transition-colors"
              title="Refrescar"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            </button>
            <button
              onClick={scanNow}
              disabled={scanning}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-gradient-to-r from-amber-500/20 to-emerald-500/20 border border-amber-500/30 hover:border-amber-400/60 text-amber-200 hover:text-white text-[11px] font-bold transition-colors disabled:opacity-50"
            >
              <Zap size={13} className={scanning ? "animate-pulse" : ""} />
              {scanning ? "Escaneando…" : "Escanear ahora"}
            </button>
          </div>
        </div>

        {loading && !tree ? (
          <div className="bg-[#162036] border border-[#1e3054] rounded-2xl p-8 text-center">
            <p className="text-sm text-slate-400">Cargando snapshot del presupuesto nacional…</p>
          </div>
        ) : loadError && !tree?.available ? (
          <LoadError onRetry={load} loading={loading} />
        ) : !tree?.available || !totals ? (
          <NoSnapshot scanning={scanning} onScan={scanNow} />
        ) : (
          <>
            {/* KPIs + cadena de gasto */}
            <div className="bg-[#162036] border border-[#1e3054] rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3 mb-4">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">
                  Snapshot {tree.observed_date} · {tree.total_rows} filas · {sectors.length} sectores
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
                <KPI label="Apropiación 2026" value={fmtCOP(totals.apropiacion_vigente)} sub="COP" color="text-cyan-300" />
                <KPI label="Compromiso" value={fmtPct(totals.ejecucion_pct)} sub={fmtCOP(totals.compromisos)} color="text-emerald-300" />
                <KPI label="Obligación" value={fmtPct(totals.obligado_pct)} sub={fmtCOP(totals.obligaciones)} color="text-amber-300" />
                <KPI label="Pagado" value={fmtPct(totals.pagado_pct)} sub={fmtCOP(totals.pagos)} color="text-purple-300" />
              </div>
              <SpendingChain ejec={totals.ejecucion_pct} obl={totals.obligado_pct} pag={totals.pagado_pct} />
            </div>

            {/* Tabs */}
            <div className="bg-[#162036] border border-[#1e3054] rounded-xl p-1 flex gap-1 overflow-x-auto">
              {TABS.map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setTab(t.id)}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
                      active
                        ? "bg-gradient-to-r from-amber-500/20 to-emerald-500/20 text-white border border-amber-500/30"
                        : "text-slate-400 hover:text-white hover:bg-[#1e3054]/40"
                    }`}
                  >
                    <Icon size={12} />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Content */}
            {tab === "mapa" && (
              <div className="bg-[#162036] border border-[#1e3054] rounded-2xl p-5 sm:p-6">
                {/* Hero view switcher */}
                <div className="flex items-center gap-1 mb-4">
                  {HERO_VIEWS.map((v) => {
                    const Icon = v.icon;
                    const active = heroView === v.id;
                    return (
                      <button
                        key={v.id}
                        onClick={() => setHeroView(v.id)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                          active
                            ? "bg-[#0f172a] text-emerald-300 border border-emerald-500/40"
                            : "text-slate-400 hover:text-white border border-transparent"
                        }`}
                      >
                        <Icon size={13} />
                        {v.label}
                      </button>
                    );
                  })}
                </div>

                {heroView === "treemap" && (
                  <BudgetTreemap sectors={sectors} onSelectEntity={pickEntity} drill={heroDrill} onDrillChange={setHeroDrill} />
                )}
                {heroView === "sankey" && (
                  <BudgetSankey sectors={sectors} totals={totals} onPickSector={pickSectorFromFlow} />
                )}
              </div>
            )}

            {tab === "sectores" && <PgnSectores onSelectEntity={pickEntity} />}
            {tab === "ranking" && <BudgetExecutionsList sectors={sectors} onSelectEntity={pickEntity} />}
            {tab === "anomalias" && <PgnAnomalias />}
            {tab === "historico" && <PgnHistorico preselectedEntity={null} />}
          </>
        )}
      </div>

      {selected && <BudgetEntityModal entity={selected} onClose={() => setSelected(null)} />}
    </>
  );
}

function LoadError({ onRetry, loading }: { onRetry: () => void; loading: boolean }) {
  return (
    <div className="bg-[#162036] border border-amber-500/30 rounded-2xl p-6">
      <div className="flex items-start gap-3">
        <AlertCircle size={20} className="text-amber-400 mt-0.5 shrink-0" />
        <div>
          <p className="text-sm font-bold text-white">No se pudo cargar el presupuesto</p>
          <p className="text-xs text-amber-200/80 mt-1">
            La API tardó demasiado o no respondió (suele pasar cuando los procesos de inteligencia
            están en un pico de carga). Los datos del PGN existen — reintenta en unos segundos.
          </p>
          <button
            onClick={onRetry}
            disabled={loading}
            className="mt-3 flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-200 hover:text-white text-[11px] font-bold transition-colors disabled:opacity-50"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            {loading ? "Reintentando…" : "Reintentar"}
          </button>
        </div>
      </div>
    </div>
  );
}

function NoSnapshot({ scanning, onScan }: { scanning: boolean; onScan: () => void }) {
  return (
    <div className="bg-[#162036] border border-amber-500/30 rounded-2xl p-6">
      <div className="flex items-start gap-3">
        <AlertCircle size={20} className="text-amber-400 mt-0.5 shrink-0" />
        <div>
          <p className="text-sm font-bold text-white">Aún no hay snapshot del PGN</p>
          <p className="text-xs text-amber-200/80 mt-1">
            El job <code className="text-amber-300">budget_daily_scan</code> corre cada día a las 6:35 AM Colombia.
            Puedes dispararlo ahora mismo:
          </p>
          <button
            onClick={onScan}
            disabled={scanning}
            className="mt-3 flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-200 hover:text-white text-[11px] font-bold transition-colors disabled:opacity-50"
          >
            <Zap size={13} className={scanning ? "animate-pulse" : ""} />
            {scanning ? "Escaneando…" : "Escanear ahora"}
          </button>
        </div>
      </div>
    </div>
  );
}

function KPI({ label, value, sub, color }: { label: string; value: string; sub: string; color: string }) {
  return (
    <div className="bg-[#0f172a] border border-[#1e3054] rounded-xl p-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`text-xl sm:text-2xl font-black ${color} mt-1`}>{value}</p>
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
        <Activity size={11} /> Cadena de gasto nacional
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
