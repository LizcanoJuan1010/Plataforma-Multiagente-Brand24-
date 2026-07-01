"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  X, AlertTriangle, Shield, Building2, User, DollarSign, Calendar, FileText,
  MapPin, ExternalLink, ChevronDown, ChevronRight, BadgeCheck, BadgeX,
  Gavel, Scale, History, Loader2,
} from "lucide-react";
import type {
  FiscalContract,
  DianNitValidation,
  DianSanctionsResult,
} from "@/types/fiscal";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const FLAG_LABELS: Record<string, { label: string; color: string; desc: string }> = {
  FRACCIONAMIENTO_OBJETO:    { label: "Fraccionamiento Objeto",    color: "bg-red-500",     desc: "Objetos contractuales similares divididos en contratos separados" },
  FRACCIONAMIENTO_VALOR:     { label: "Fraccionamiento Valor",     color: "bg-red-500",     desc: "Mismo proveedor+entidad con directas sumando sobre umbral legal" },
  VALOR_JUSTO_BAJO_UMBRAL:   { label: "Bajo Umbral",              color: "bg-orange-500",  desc: "Valor entre 85-100% del limite legal" },
  BENFORD_ANOMALO:           { label: "Benford Anomalo",           color: "bg-purple-500",  desc: "Distribucion estadistica de digitos anomala" },
  CONTRATISTA_PULPO:         { label: "Contratista Pulpo",         color: "bg-pink-500",    desc: "Proveedor con contratos en muchas entidades" },
  CONTRATISTA_RECURRENTE:    { label: "Recurrente",                color: "bg-amber-500",   desc: "Mismo proveedor con multiples contratos en misma entidad" },
  ENTIDAD_DIRECTA_EXCESIVA:  { label: "Exceso Directa",           color: "bg-red-600",     desc: "Entidad usando contratacion directa excesiva (>50%)" },
  VALOR_ATIPICO:             { label: "Valor Atipico",             color: "bg-cyan-500",    desc: "Valor estadisticamente anomalo para su modalidad" },
  DURACION_ANOMALA:          { label: "Duracion Anomala",          color: "bg-teal-500",    desc: "Duracion incoherente con valor o tipo" },
  PROVEEDOR_FANTASMA:        { label: "Proveedor Fantasma",        color: "bg-gray-500",    desc: "Datos de proveedor incompletos" },
  CLUSTER_VALORES:           { label: "Cluster Valores",           color: "bg-indigo-500",  desc: "Multiples contratos con valor identico" },
  CONCENTRACION_PROVEEDORES: { label: "Concentracion",             color: "bg-rose-500",    desc: "Entidad contratando siempre con mismos proveedores" },
  CONTRATO_ESPEJO:           { label: "Contrato Espejo",           color: "bg-violet-500",  desc: "Mismo objeto, misma entidad, distinto proveedor" },
};

function formatCOP(value: number | string | undefined | null) {
  if (value === null || value === undefined || value === "") return undefined;
  const n = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(n) || n === 0) return undefined;
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  return `$${n.toLocaleString("es-CO")}`;
}

function stringify(v: unknown): string | undefined {
  if (v === null || v === undefined || v === "") return undefined;
  if (typeof v === "boolean") return v ? "Sí" : "No";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function getSecopUrl(c: FiscalContract): { url: string; label: string } | undefined {
  // 1. URL oficial directa. SECOP II la trae como `{url:"..."}`; SECOP I (tras el
  //    fix del normalizador) la trae como string plano de contratos.gov.co.
  const raw = c.urlproceso;
  let direct: string | undefined;
  if (typeof raw === "string") {
    direct = raw;
  } else if (raw && typeof raw === "object" && "url" in (raw as Record<string, unknown>)) {
    const url = (raw as { url?: unknown }).url;
    if (typeof url === "string") direct = url;
  }
  if (!direct && typeof c.urlproceso_derived === "string") {
    direct = c.urlproceso_derived;
  }
  if (direct && /^https?:\/\//.test(direct)) {
    const isSecop1 = /contratos\.gov\.co/i.test(direct);
    return { url: direct, label: isSecop1 ? "Ver en SECOP I" : "Ver en SECOP" };
  }

  // 2. SECOP I sin urlproceso pero con nº de constancia → portal oficial legacy.
  const constancia = c.numero_de_constancia;
  if (constancia && /^\d+-\d+-\d+/.test(String(constancia).trim())) {
    return {
      url: `https://www.contratos.gov.co/consultas/detalleProceso.do?numConstancia=${encodeURIComponent(
        String(constancia).trim(),
      )}`,
      label: "Ver en SECOP I",
    };
  }

  // NO se fabrica el deep-link de community.secop desde proceso_de_compra:
  // en SECOP II el noticeUID real (CO1.NTC.*) ≠ proceso_de_compra (CO1.BDOS.*),
  // y los 108k SECOP II ya traen su urlproceso real arriba. Fabricarlo daba 502
  // (p.ej. registros SIIF/SPI/PACO con id numérico → noticeUID inválido).
  return undefined;
}

// Etiqueta de fuente para registros que no son contratos SECOP (no llevan link
// de proceso): presupuesto, inversión, órdenes de compra, entidades.
const SOURCE_LABELS: Record<string, string> = {
  secop: "SECOP", secop1: "SECOP I", secop2: "SECOP II",
  paco: "Órdenes de Compra · CCE", siif: "SIIF Nación · Ejecución presupuestal",
  spi: "SPI · Inversión pública (SGR)", chip: "CHIP · Contaduría General",
};
function getSourceLabel(c: FiscalContract): string {
  const key = (c._raw_source || c.source || "").toLowerCase();
  return SOURCE_LABELS[key] || "datos.gov.co";
}

// Respaldo SIEMPRE disponible: el registro oficial en Datos Abiertos (Socrata),
// que no depende del portal community.secop (que da 502 cuando su gateway Azure
// está caído). Devuelve el JSON oficial del contrato filtrado por su id.
function getOpenDataUrl(c: FiscalContract): string | undefined {
  const proceso = c.proceso_de_compra ? String(c.proceso_de_compra) : "";
  // SECOP II (proceso CO1.*) → dataset jbjy-vk9h
  if (/^CO1\./i.test(proceso)) {
    return `https://www.datos.gov.co/resource/jbjy-vk9h.json?proceso_de_compra=${encodeURIComponent(proceso)}`;
  }
  // SECOP I (nº de constancia) → dataset f789-7hwg
  const constancia = c.numero_de_constancia ? String(c.numero_de_constancia).trim() : "";
  if (constancia && /^\d+-\d+-\d+/.test(constancia)) {
    return `https://www.datos.gov.co/resource/f789-7hwg.json?numero_de_constancia=${encodeURIComponent(constancia)}`;
  }
  return undefined;
}

function InfoRow({
  label, value, icon: Icon,
}: {
  label: string;
  value: string | undefined | null;
  icon?: React.ComponentType<{ size?: number; className?: string }>;
}) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-3 py-2">
      {Icon && <Icon size={14} className="text-campaign-text-sec dark:text-slate-500 mt-0.5 shrink-0" />}
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">{label}</p>
        <p className="text-xs text-campaign-text dark:text-slate-300 mt-0.5 break-words">{value}</p>
      </div>
    </div>
  );
}

function Section({
  title, children, defaultOpen = false, count,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  count?: number;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2 mb-1 text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-slate-200 transition-colors"
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <span>{title}</span>
        {count !== undefined && count > 0 && (
          <span className="ml-1 text-[9px] text-slate-500">({count})</span>
        )}
      </button>
      {open && children}
    </section>
  );
}

interface ContractDetailModalProps {
  contract: FiscalContract;
  onClose: () => void;
  entityName?: string;
}

export function ContractDetailModal({ contract: initial, onClose, entityName }: ContractDetailModalProps) {
  const router = useRouter();
  const [full, setFull] = useState<FiscalContract>(initial);
  const [loadingFull, setLoadingFull] = useState(false);
  const [nitCheck, setNitCheck] = useState<DianNitValidation | null>(null);
  const [sanctionsCheck, setSanctionsCheck] = useState<DianSanctionsResult | null>(null);
  const [actionLoading, setActionLoading] = useState<"nit" | "sanctions" | null>(null);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handleEsc);
    return () => document.removeEventListener("keydown", handleEsc);
  }, [onClose]);

  // Fetch detalle completo al montar — non-blocking, mantiene los 16 campos básicos
  // mientras llega el resto.
  useEffect(() => {
    const id = initial.id || initial.proceso_de_compra || initial.id_del_portafolio;
    if (!id) return;
    setLoadingFull(true);
    fetch(`${PALOMA_OS_URL}/api/fiscal/contract/${encodeURIComponent(String(id))}/full`)
      .then((r) => (r.ok ? r.json() : null))
      .then((doc) => {
        if (doc && !doc.error) {
          setFull({ ...initial, ...doc });
        }
      })
      .catch(() => { /* fallback silencioso a `initial` */ })
      .finally(() => setLoadingFull(false));
    // initial es estable por contrato — no relistener
  }, [initial]);

  const c = full;
  const score = c.anomaly_score ?? 0;
  const severity = c.anomaly_severity;
  const hasAnomalies = score > 0 || (c.anomaly_flags && c.anomaly_flags.length > 0);
  const entity = entityName || c.nombre_entidad;
  const secopUrl = useMemo(() => getSecopUrl(c), [c]);
  const openDataUrl = useMemo(() => getOpenDataUrl(c), [c]);
  const nit = c.documento_proveedor;
  const processId = c.proceso_de_compra || c.id || c.id_del_portafolio;

  async function checkNit() {
    if (!nit) return;
    setActionLoading("nit");
    try {
      const res = await fetch(`${PALOMA_OS_URL}/api/dian/nit/${encodeURIComponent(nit)}/validate`);
      const data = await res.json();
      setNitCheck(data);
    } catch (e) {
      setNitCheck({
        ok: false, nit, dv_provided: null, dv_expected: null, valid: false,
        reason: e instanceof Error ? e.message : "error",
      });
    } finally {
      setActionLoading(null);
    }
  }

  async function checkSanctions() {
    if (!nit) return;
    setActionLoading("sanctions");
    try {
      const res = await fetch(`${PALOMA_OS_URL}/api/dian/sanctions/${encodeURIComponent(nit)}`);
      const data = await res.json();
      setSanctionsCheck(data);
    } catch (e) {
      setSanctionsCheck({
        ok: false, identifier: nit, found: 0, items: [],
        reason: e instanceof Error ? e.message : "error",
      });
    } finally {
      setActionLoading(null);
    }
  }

  function openLegalAnalysis() {
    if (!processId) return;
    const prompt =
      `Analiza el contrato ${processId} con la tool fiscal_legal_check. ` +
      `Necesito: detalle SECOP completo, validación NIT del proveedor, ` +
      `cruce de sanciones (Procuraduría/Contraloría) y normativa aplicable ` +
      `(Ley 80, Ley 1150, Ley 1474, Decreto 1082). Concluye si hay riesgos jurídicos.`;
    router.push(`/inteligencia/chat?q=${encodeURIComponent(prompt)}`);
  }

  function openContractorHistory() {
    if (!nit) return;
    // Reutilizar el modal de timeline existente vía deep-link a comparar
    // (la página tiene el modal ya configurado). Si no, abrir el chat.
    router.push(`/agentes-control/proveedores?nit=${encodeURIComponent(nit)}`);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />

      <div
        className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#0f1729] rounded-[24px] border border-gray-100 dark:border-[#1e3054] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white dark:bg-[#0f1729] border-b border-gray-100 dark:border-[#1e3054] px-6 py-4 flex items-center justify-between rounded-t-[24px]">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              severity === "critica"
                ? "bg-red-500/10 border border-red-500/20"
                : severity === "media"
                ? "bg-yellow-500/10 border border-yellow-500/20"
                : "bg-emerald-500/10 border border-emerald-500/20"
            }`}>
              <FileText size={18} className={
                severity === "critica" ? "text-red-400" :
                severity === "media" ? "text-yellow-400" : "text-emerald-400"
              } />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-campaign-text dark:text-white truncate flex items-center gap-2">
                Detalle del Contrato
                {loadingFull && <Loader2 size={12} className="animate-spin text-slate-400" />}
              </h2>
              <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 truncate">
                {processId || "Sin ID"}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-[#162036] transition-colors shrink-0"
          >
            <X size={18} className="text-campaign-text-sec dark:text-slate-400" />
          </button>
        </div>

        {/* Anomaly banner */}
        {hasAnomalies && (
          <div className={`mx-6 mt-4 p-3 rounded-xl border ${
            severity === "critica"
              ? "bg-red-500/5 border-red-500/20"
              : "bg-yellow-500/5 border-yellow-500/20"
          }`}>
            <div className="flex items-center gap-2 mb-2">
              {severity === "critica"
                ? <AlertTriangle size={14} className="text-red-400" />
                : <Shield size={14} className="text-yellow-400" />
              }
              <span className={`text-xs font-black ${severity === "critica" ? "text-red-400" : "text-yellow-400"}`}>
                {severity === "critica" ? "CONTRATO CRITICO" : "CONTRATO EN REVISION"} — Score: {score.toFixed(1)}
              </span>
            </div>
            {c.anomaly_flags && c.anomaly_flags.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {c.anomaly_flags.map((f, i) => {
                  const key = f.split(":")[0];
                  const info = FLAG_LABELS[key] || { label: key, color: "bg-slate-500", desc: "" };
                  return (
                    <span
                      key={i}
                      title={`${info.desc}\n\n${f}`}
                      className={`${info.color} text-white text-[9px] font-bold px-2 py-0.5 rounded-full cursor-help`}
                    >
                      {info.label}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Quick actions */}
        <div className="px-6 pt-4 flex flex-wrap gap-2">
          {nit && (
            <button
              type="button"
              onClick={checkNit}
              disabled={actionLoading === "nit"}
              className="flex items-center gap-1.5 text-[10px] font-bold px-3 py-1.5 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 border border-blue-500/20 transition-colors disabled:opacity-50"
            >
              {actionLoading === "nit"
                ? <Loader2 size={12} className="animate-spin" />
                : <BadgeCheck size={12} />}
              Validar NIT
            </button>
          )}
          {nit && (
            <button
              type="button"
              onClick={checkSanctions}
              disabled={actionLoading === "sanctions"}
              className="flex items-center gap-1.5 text-[10px] font-bold px-3 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/20 transition-colors disabled:opacity-50"
            >
              {actionLoading === "sanctions"
                ? <Loader2 size={12} className="animate-spin" />
                : <Scale size={12} />}
              Verificar Sanciones
            </button>
          )}
          {nit && (
            <button
              type="button"
              onClick={openContractorHistory}
              className="flex items-center gap-1.5 text-[10px] font-bold px-3 py-1.5 rounded-lg bg-purple-500/10 hover:bg-purple-500/20 text-purple-400 border border-purple-500/20 transition-colors"
            >
              <History size={12} />
              Otros contratos del NIT
            </button>
          )}
          {processId && (
            <button
              type="button"
              onClick={openLegalAnalysis}
              className="flex items-center gap-1.5 text-[10px] font-bold px-3 py-1.5 rounded-lg bg-violet-500/10 hover:bg-violet-500/20 text-violet-400 border border-violet-500/20 transition-colors"
            >
              <Gavel size={12} />
              Análisis fiscal + jurídico
            </button>
          )}
        </div>

        {/* Action results (inline) */}
        {nitCheck && (
          <div className="mx-6 mt-2 p-3 rounded-xl border bg-blue-500/5 border-blue-500/20">
            <div className="flex items-center gap-2 mb-1">
              {nitCheck.valid
                ? <BadgeCheck size={14} className="text-emerald-400" />
                : <BadgeX size={14} className="text-red-400" />}
              <span className="text-[10px] font-black text-blue-400">
                NIT {nitCheck.nit}: {nitCheck.valid ? "Válido" : "Inválido"}
              </span>
            </div>
            <p className="text-[10px] text-slate-400">
              DV esperado: {nitCheck.dv_expected || "n/d"}
              {nitCheck.dv_provided !== null && ` · DV provisto: ${nitCheck.dv_provided}`}
              {nitCheck.note && ` · ${nitCheck.note}`}
              {nitCheck.reason && ` · ${nitCheck.reason}`}
            </p>
          </div>
        )}

        {sanctionsCheck && (
          <div className="mx-6 mt-2 p-3 rounded-xl border bg-amber-500/5 border-amber-500/20">
            <div className="flex items-center gap-2 mb-1">
              <Scale size={14} className={sanctionsCheck.found > 0 ? "text-red-400" : "text-emerald-400"} />
              <span className="text-[10px] font-black text-amber-400">
                {sanctionsCheck.found > 0
                  ? `${sanctionsCheck.found} sanciones encontradas`
                  : "Sin sanciones registradas"}
              </span>
            </div>
            {sanctionsCheck.found > 0 ? (
              <ul className="space-y-1 mt-1">
                {sanctionsCheck.items.slice(0, 5).map((s, i) => (
                  <li key={i} className="text-[10px] text-slate-400">
                    <span className="font-bold">[{s.source}]</span> {s.tipo || "sanción"}
                    {s.fecha && ` · ${s.fecha}`}
                    {s.descripcion && ` — ${s.descripcion.slice(0, 100)}`}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[10px] text-slate-500">
                Nota: la base de sanciones (Procuraduría/Contraloría) se sincroniza diariamente y puede estar incompleta.
              </p>
            )}
          </div>
        )}

        {/* Content */}
        <div className="px-6 py-4 space-y-5">
          {/* Información General */}
          <section>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Información General</p>
            <div className="bg-gray-50 dark:bg-[#0a1228] rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-x-6">
              <InfoRow label="Entidad" value={entity} icon={Building2} />
              <InfoRow label="Modalidad" value={c.modalidad_de_contratacion} />
              <InfoRow label="Tipo de Contrato" value={c.tipo_de_contrato} />
              <InfoRow label="Estado" value={c.estado_contrato} />
              <InfoRow label="Sector" value={c.sector} />
              <InfoRow label="Departamento" value={c.departamento} icon={MapPin} />
              <InfoRow label="Ciudad" value={stringify(c.ciudad)} />
              <InfoRow label="Proceso de Compra" value={c.proceso_de_compra} />
              <InfoRow label="ID Portafolio" value={c.id_del_portafolio} />
              <InfoRow label="Referencia" value={c.referencia_del_contrato} />
              <InfoRow label="Número Contrato" value={c.numero_de_contrato} />
              <InfoRow label="Fuente" value={c.source || c._raw_source} />
            </div>
          </section>

          {/* Proveedor */}
          <section>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Proveedor</p>
            <div className="bg-gray-50 dark:bg-[#0a1228] rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-x-6">
              <InfoRow label="Proveedor Adjudicado" value={c.proveedor_adjudicado} icon={User} />
              <InfoRow label="NIT / Documento" value={c.documento_proveedor} />
              <InfoRow label="Tipo Documento" value={c.tipodocproveedor} />
              <InfoRow label="Es PYME" value={stringify(c.es_pyme)} />
            </div>
          </section>

          {/* Valor y Duración */}
          <section>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Valor y Duración</p>
            <div className="bg-gray-50 dark:bg-[#0a1228] rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-x-6">
              <InfoRow
                label="Valor del Contrato"
                value={formatCOP(c.valor_del_contrato) ? `${formatCOP(c.valor_del_contrato)} COP` : undefined}
                icon={DollarSign}
              />
              <InfoRow label="Duración" value={c.duraci_n_del_contrato} />
              <InfoRow label="Anticipo" value={stringify(c.entrega_anticipo)} />
              <InfoRow
                label="Valor Anticipo"
                value={formatCOP(c.valor_de_anticipo as number | string)}
              />
              <InfoRow label="Adiciones" value={stringify(c.adiciones)} />
              <InfoRow
                label="Valor Total Adiciones"
                value={formatCOP(c.valor_total_adiciones as number | string)}
              />
            </div>
          </section>

          {/* Fechas */}
          <section>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Fechas</p>
            <div className="bg-gray-50 dark:bg-[#0a1228] rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-x-6">
              <InfoRow label="Fecha de Firma" value={c.fecha_de_firma?.split("T")[0]} icon={Calendar} />
              <InfoRow label="Fecha de Fin" value={c.fecha_de_fin_del_contrato?.split("T")[0]} icon={Calendar} />
              <InfoRow label="Recolectado" value={c.collected_at?.split("T")[0]} />
            </div>
          </section>

          {/* Objeto Contractual */}
          {(c.objeto_del_contrato || c.descripcion_del_proceso) && (
            <section>
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Objeto Contractual</p>
              <div className="bg-gray-50 dark:bg-[#0a1228] rounded-xl p-4 space-y-3">
                {c.objeto_del_contrato && (
                  <div>
                    <p className="text-[10px] font-bold text-campaign-text-sec dark:text-slate-500 mb-1">Objeto</p>
                    <p className="text-xs text-campaign-text dark:text-slate-300 leading-relaxed">
                      {c.objeto_del_contrato}
                    </p>
                  </div>
                )}
                {c.descripcion_del_proceso && (
                  <div>
                    <p className="text-[10px] font-bold text-campaign-text-sec dark:text-slate-500 mb-1">Descripción del Proceso</p>
                    <p className="text-xs text-campaign-text dark:text-slate-300 leading-relaxed">
                      {c.descripcion_del_proceso}
                    </p>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Recursos */}
          {(c.origen_de_los_recursos || c.destino_gasto || c.presupuesto_general_de_la_n || c.presupuesto_general_de_la_nacion_pgn || c.saldo_cdp) && (
            <Section title="Recursos y presupuesto" defaultOpen={false}>
              <div className="bg-gray-50 dark:bg-[#0a1228] rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-x-6">
                <InfoRow label="Origen de recursos" value={stringify(c.origen_de_los_recursos)} />
                <InfoRow label="Destino del gasto" value={stringify(c.destino_gasto)} />
                <InfoRow
                  label="Presupuesto general"
                  value={stringify(c.presupuesto_general_de_la_nacion_pgn ?? c.presupuesto_general_de_la_n)}
                />
                <InfoRow label="Recursos propios" value={formatCOP(c.recursos_propios as number | string)} />
                <InfoRow label="Recursos de crédito" value={formatCOP(c.recursos_de_credito as number | string)} />
                <InfoRow label="SGR" value={formatCOP(c.sistema_general_de_regal_as as number | string)} />
                <InfoRow label="SGP" value={formatCOP(c.sistema_general_de_participaciones as number | string)} />
                <InfoRow label="Saldo CDP" value={formatCOP(c.saldo_cdp as number | string)} />
                <InfoRow label="Saldo vigencia" value={formatCOP(c.saldo_vigencia as number | string)} />
                <InfoRow label="Valor facturado" value={formatCOP(c.valor_facturado as number | string)} />
                <InfoRow label="Valor pagado" value={formatCOP(c.valor_pagado as number | string)} />
                <InfoRow label="Valor pendiente pago" value={formatCOP(c.valor_pendiente_de_pago as number | string)} />
                <InfoRow label="Valor pendiente ejecución" value={formatCOP(c.valor_pendiente_de_ejecucion as number | string)} />
                <InfoRow label="Valor amortizado" value={formatCOP(c.valor_amortizado as number | string)} />
              </div>
            </Section>
          )}

          {/* Proceso de selección */}
          {(c.justificacion_modalidad_de || c.proveedores_invitados || c.condiciones_de_entrega || c.obligaci_n_ambiental) && (
            <Section title="Proceso de selección" defaultOpen={false}>
              <div className="bg-gray-50 dark:bg-[#0a1228] rounded-xl p-4 space-y-3">
                {c.justificacion_modalidad_de ? (
                  <div>
                    <p className="text-[10px] font-bold text-campaign-text-sec dark:text-slate-500 mb-1">Justificación de modalidad</p>
                    <p className="text-xs text-campaign-text dark:text-slate-300 leading-relaxed">
                      {String(c.justificacion_modalidad_de)}
                    </p>
                  </div>
                ) : null}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6">
                  <InfoRow label="Proveedores invitados" value={stringify(c.proveedores_invitados)} />
                  <InfoRow label="Con invitación" value={stringify(c.proveedores_con_invitacion)} />
                  <InfoRow label="Manifestaron interés" value={stringify(c.proveedores_que_manifestaron)} />
                  <InfoRow label="Pliegos de condiciones" value={stringify(c.pliegos_de_condiciones)} />
                  <InfoRow label="Liquidación" value={stringify(c.liquidaci_n ?? c.liquidacion)} />
                  <InfoRow label="Reversión" value={stringify(c.reversion)} />
                  <InfoRow label="Obligación ambiental" value={stringify(c.obligaci_n_ambiental)} />
                  <InfoRow label="Obligaciones post-consumo" value={stringify(c.obligaciones_postconsumo)} />
                  <InfoRow label="Condiciones de entrega" value={stringify(c.condiciones_de_entrega)} />
                </div>
              </div>
            </Section>
          )}

          {/* Representante legal — SECOP II usa `nombre_representante_legal` (sin "del") */}
          {(c.nombre_representante_legal || c.nombre_del_representante_legal || c.identificaci_n_representante_legal) && (
            <Section title="Representante legal del proveedor">
              <div className="bg-gray-50 dark:bg-[#0a1228] rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-x-6">
                <InfoRow
                  label="Nombre"
                  value={c.nombre_representante_legal ?? c.nombre_del_representante_legal}
                  icon={User}
                />
                <InfoRow
                  label="Tipo documento"
                  value={c.tipo_de_identificaci_n_representante_legal ?? c.tipo_de_doc_repre}
                />
                <InfoRow
                  label="Número documento"
                  value={c.identificaci_n_representante_legal ?? c.numero_de_documento_repre}
                />
                <InfoRow label="Nacionalidad" value={c.nacionalidad_representante_legal} />
                <InfoRow
                  label="Género"
                  value={c.g_nero_representante_legal ?? c.genero_repre}
                />
                <InfoRow label="Domicilio" value={c.domicilio_del_representante} />
              </div>
            </Section>
          )}

          {/* Supervisión — SECOP II usa `nombre_supervisor` y `n_mero_de_documento_supervisor` */}
          {(c.nombre_supervisor || c.nombre_del_supervisor || c.n_mero_de_documento_supervisor || c.numero_del_documento_del_supervisor) && (
            <Section title="Supervisión / interventoría">
              <div className="bg-gray-50 dark:bg-[#0a1228] rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-x-6">
                <InfoRow
                  label="Nombre supervisor"
                  value={c.nombre_supervisor ?? c.nombre_del_supervisor}
                  icon={User}
                />
                <InfoRow
                  label="Tipo documento"
                  value={c.tipo_de_documento_supervisor}
                />
                <InfoRow
                  label="Número documento"
                  value={c.n_mero_de_documento_supervisor ?? c.numero_del_documento_del_supervisor}
                />
              </div>
            </Section>
          )}

          {/* Ordenadores de pago y gasto — exclusivo SECOP II */}
          {(c.nombre_ordenador_de_pago || c.nombre_ordenador_del_gasto) && (
            <Section title="Ordenadores de pago / gasto" defaultOpen={false}>
              <div className="bg-gray-50 dark:bg-[#0a1228] rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-x-6">
                <InfoRow label="Ordenador de pago" value={c.nombre_ordenador_de_pago} icon={User} />
                <InfoRow label="Tipo doc (pago)" value={c.tipo_de_documento_ordenador_de_pago} />
                <InfoRow label="N° doc (pago)" value={c.n_mero_de_documento_ordenador_de_pago} />
                <InfoRow label="Ordenador del gasto" value={c.nombre_ordenador_del_gasto} icon={User} />
                <InfoRow label="Tipo doc (gasto)" value={c.tipo_de_documento_ordenador_del_gasto} />
                <InfoRow label="N° doc (gasto)" value={c.n_mero_de_documento_ordenador_del_gasto} />
                <InfoRow label="Banco" value={c.nombre_del_banco} />
                <InfoRow label="Tipo de cuenta" value={c.tipo_de_cuenta} />
              </div>
            </Section>
          )}

          {/* Acuerdo de paz / pilares — campo exclusivo SECOP II reciente */}
          {(c.pilares_del_acuerdo || c.puntos_del_acuerdo) && (
            <Section title="Acuerdo de Paz" defaultOpen={false}>
              <div className="bg-gray-50 dark:bg-[#0a1228] rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-x-6">
                <InfoRow label="Pilares del acuerdo" value={stringify(c.pilares_del_acuerdo)} />
                <InfoRow label="Puntos del acuerdo" value={stringify(c.puntos_del_acuerdo)} />
              </div>
            </Section>
          )}
        </div>

        {/* Footer: links a la fuente oficial */}
        <div className="sticky bottom-0 bg-white dark:bg-[#0f1729] border-t border-gray-100 dark:border-[#1e3054] px-6 py-3 rounded-b-[24px]">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[10px] text-slate-500">
              Datos públicos · datos.gov.co
            </p>
            <div className="flex items-center gap-2">
              {/* Respaldo fiable: Datos Abiertos (no depende del portal SECOP) */}
              {openDataUrl && (
                <a
                  href={openDataUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Registro oficial en Datos Abiertos (siempre disponible)"
                  className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-2 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 border border-cyan-500/20 transition-colors"
                >
                  <ExternalLink size={12} />
                  Datos Abiertos
                </a>
              )}
              {secopUrl ? (
                <a
                  href={secopUrl.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 text-[11px] font-bold px-4 py-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 transition-colors"
                >
                  <ExternalLink size={12} />
                  {secopUrl.label}
                </a>
              ) : !openDataUrl ? (
                <span className="text-[10px] text-slate-500">
                  Fuente: {getSourceLabel(c)} · sin enlace directo
                </span>
              ) : null}
            </div>
          </div>
          {/* Nota: el portal de SECOP (Azure) es intermitente y puede dar 502 */}
          {secopUrl?.label?.includes("SECOP") && (
            <p className="text-[9.5px] text-slate-400 dark:text-slate-500 mt-2 text-right leading-snug">
              ¿SECOP responde <span className="font-bold">502</span>? Su portal es intermitente (falla de su servidor).
              Usa <span className="text-cyan-500 font-bold">Datos Abiertos</span> como respaldo oficial.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
