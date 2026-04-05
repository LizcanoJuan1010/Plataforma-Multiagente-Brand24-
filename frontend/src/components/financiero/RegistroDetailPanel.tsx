"use client";

import {
  X,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Calendar,
  CreditCard,
  User,
  FileText,
  Repeat,
  Hash,
  Clock,
  StickyNote,
  Cloud,
  Pencil,
  Trash2,
  Download,
  ZoomIn,
  ZoomOut,
  ExternalLink,
} from "lucide-react";
import { useState } from "react";
import type { RegistroFinanciero } from "@/lib/financiero/types";
import { resolveBackendUrl } from "@/lib/financiero/api";
import {
  TIPO_CONFIG,
  ESTADO_CONFIG,
  METODO_PAGO_LABELS,
  RECURRENCIA_LABELS,
  getCategoriaLabel,
} from "@/lib/financiero/constants";

interface Props {
  registro: RegistroFinanciero;
  onClose: () => void;
  onEdit: (r: RegistroFinanciero) => void;
  onDelete: (id: string) => void;
}

const TIPO_ICONS = {
  ingreso: TrendingUp,
  gasto: TrendingDown,
  pasivo: AlertTriangle,
};

function formatMoney(n: number): string {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    minimumFractionDigits: 0,
  }).format(n);
}

function formatDate(iso: string) {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("es-CO", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function formatDateTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function DetailRow({
  icon: Icon,
  label,
  value,
  valueClass,
}: {
  icon: React.ElementType;
  label: string;
  value: React.ReactNode;
  valueClass?: string;
}) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-3 py-2.5 border-b border-gray-50 dark:border-[#1e3054]/50 last:border-0">
      <div className="p-1.5 rounded-md bg-gray-50 dark:bg-[#0f1a2e] text-gray-400 dark:text-slate-500 shrink-0 mt-0.5">
        <Icon size={14} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-slate-500">
          {label}
        </p>
        <p className={`text-sm font-medium text-gray-800 dark:text-slate-200 mt-0.5 ${valueClass || ""}`}>
          {value}
        </p>
      </div>
    </div>
  );
}

export default function RegistroDetailPanel({ registro, onClose, onEdit, onDelete }: Props) {
  const [imgZoom, setImgZoom] = useState(false);
  const tipoConf = TIPO_CONFIG[registro.tipo] || TIPO_CONFIG.gasto;
  const estadoConf = ESTADO_CONFIG[registro.estado] || ESTADO_CONFIG.pendiente;
  const Icon = TIPO_ICONS[registro.tipo] || TrendingDown;
  const recConf =
    registro.recurrencia && registro.recurrencia !== "unico"
      ? RECURRENCIA_LABELS[registro.recurrencia]
      : null;

  const comprobanteUrl = resolveBackendUrl(registro.comprobante_url);
  const isImage = comprobanteUrl && /\.(jpg|jpeg|png|gif|webp|bmp)$/i.test(comprobanteUrl);

  return (
    <>
      <div className="bg-white dark:bg-[#0f1a2e] rounded-2xl border border-gray-100 dark:border-[#1e3054] overflow-hidden flex flex-col h-fit sticky top-4">
        {/* Header */}
        <div className="p-4 border-b border-gray-100 dark:border-[#1e3054]">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className={`p-2 rounded-lg ${tipoConf.bg} border`}>
                <Icon size={16} className={tipoConf.color} />
              </div>
              <div>
                <span className={`text-[10px] font-black uppercase tracking-wider ${tipoConf.color}`}>
                  {tipoConf.label}
                </span>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${estadoConf.bg} ${estadoConf.color}`}
                  >
                    {estadoConf.label}
                  </span>
                  {recConf && (
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full bg-white/5 border border-current font-semibold flex items-center gap-1 ${recConf.color}`}
                    >
                      <Repeat size={8} /> {recConf.label}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 text-gray-400 transition-colors"
            >
              <X size={16} />
            </button>
          </div>

          {/* Monto grande */}
          <div
            className={`text-3xl font-black ${
              registro.tipo === "ingreso"
                ? "text-emerald-400"
                : registro.tipo === "gasto"
                ? "text-red-400"
                : "text-amber-400"
            }`}
          >
            {registro.tipo === "ingreso" ? "+" : "-"}
            {formatMoney(registro.monto)}
          </div>
        </div>

        {/* Body - info fields */}
        <div className="p-4 space-y-0">
          <DetailRow
            icon={StickyNote}
            label="Descripcion"
            value={registro.descripcion}
          />
          <DetailRow
            icon={Hash}
            label="Categoria"
            value={getCategoriaLabel(registro.tipo, registro.categoria)}
          />
          {registro.plataforma_servicio && (
            <DetailRow
              icon={Cloud}
              label="Plataforma / Servicio"
              value={registro.plataforma_servicio}
              valueClass="text-blue-400"
            />
          )}
          <DetailRow
            icon={Calendar}
            label="Fecha"
            value={formatDate(registro.fecha)}
          />
          {recConf && (
            <DetailRow
              icon={Repeat}
              label="Recurrencia"
              value={recConf.label}
              valueClass={recConf.color}
            />
          )}
          <DetailRow
            icon={CreditCard}
            label="Metodo de Pago"
            value={METODO_PAGO_LABELS[registro.metodo_pago] || registro.metodo_pago}
          />
          {registro.proveedor_beneficiario && (
            <DetailRow
              icon={User}
              label="Proveedor / Beneficiario"
              value={registro.proveedor_beneficiario}
            />
          )}
          {registro.referencia && (
            <DetailRow
              icon={FileText}
              label="Referencia / No. Factura"
              value={registro.referencia}
            />
          )}
          {registro.notas && (
            <DetailRow
              icon={StickyNote}
              label="Notas"
              value={registro.notas}
            />
          )}
          <DetailRow
            icon={Clock}
            label="Registrado"
            value={formatDateTime(registro.created_at)}
          />
          {registro.updated_at !== registro.created_at && (
            <DetailRow
              icon={Clock}
              label="Ultima actualizacion"
              value={formatDateTime(registro.updated_at)}
            />
          )}
        </div>

        {/* Comprobante / Evidencia */}
        {comprobanteUrl && (
          <div className="p-4 border-t border-gray-100 dark:border-[#1e3054]">
            <div className="flex items-center justify-between mb-2">
              <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 dark:text-slate-500">
                Evidencia / Comprobante
              </p>
              <div className="flex items-center gap-1">
                {isImage && (
                  <button
                    onClick={() => setImgZoom(!imgZoom)}
                    className="p-1 rounded-md hover:bg-gray-100 dark:hover:bg-white/5 text-gray-400 hover:text-blue-400 transition-colors"
                    title={imgZoom ? "Reducir" : "Ampliar"}
                  >
                    {imgZoom ? <ZoomOut size={14} /> : <ZoomIn size={14} />}
                  </button>
                )}
                <a
                  href={comprobanteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1 rounded-md hover:bg-gray-100 dark:hover:bg-white/5 text-gray-400 hover:text-blue-400 transition-colors"
                  title="Abrir en nueva pestaña"
                >
                  <ExternalLink size={14} />
                </a>
                <a
                  href={comprobanteUrl}
                  download
                  className="p-1 rounded-md hover:bg-gray-100 dark:hover:bg-white/5 text-gray-400 hover:text-blue-400 transition-colors"
                  title="Descargar"
                >
                  <Download size={14} />
                </a>
              </div>
            </div>
            {isImage ? (
              <div
                className={`rounded-xl overflow-hidden border border-gray-100 dark:border-[#1e3054] cursor-pointer transition-all ${
                  imgZoom ? "max-h-none" : "max-h-64"
                }`}
                onClick={() => setImgZoom(!imgZoom)}
              >
                <img
                  src={comprobanteUrl}
                  alt="Comprobante"
                  className={`w-full object-contain bg-gray-50 dark:bg-[#162036] ${
                    imgZoom ? "" : "max-h-64"
                  }`}
                />
              </div>
            ) : (
              <div className="rounded-xl border border-gray-100 dark:border-[#1e3054] bg-gray-50 dark:bg-[#162036] p-6 flex flex-col items-center gap-2">
                <FileText size={28} className="text-gray-300 dark:text-slate-600" />
                <p className="text-xs text-gray-500 dark:text-slate-400 font-medium">
                  Documento adjunto (PDF)
                </p>
                <a
                  href={comprobanteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-blue-400 hover:text-blue-300 font-semibold flex items-center gap-1"
                >
                  <ExternalLink size={12} /> Ver documento
                </a>
              </div>
            )}
          </div>
        )}

        {/* Actions footer */}
        <div className="p-4 border-t border-gray-100 dark:border-[#1e3054] flex gap-2">
          <button
            onClick={() => onEdit(registro)}
            className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-gray-200 dark:border-[#1e3054] text-sm font-semibold text-gray-600 dark:text-slate-300 hover:border-blue-400 hover:text-blue-400 transition-colors"
          >
            <Pencil size={14} /> Editar
          </button>
          {registro.estado !== "anulado" && (
            <button
              onClick={() => onDelete(registro.id)}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-gray-200 dark:border-[#1e3054] text-sm font-semibold text-gray-600 dark:text-slate-300 hover:border-red-400 hover:text-red-400 transition-colors"
            >
              <Trash2 size={14} /> Anular
            </button>
          )}
        </div>
      </div>

      {/* Fullscreen image overlay */}
      {imgZoom && isImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-8 cursor-pointer"
          onClick={() => setImgZoom(false)}
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <button
              onClick={() => setImgZoom(false)}
              className="absolute -top-10 right-0 p-2 text-white/60 hover:text-white transition-colors"
            >
              <X size={20} />
            </button>
            <img
              src={comprobanteUrl}
              alt="Comprobante"
              className="max-w-full max-h-[85vh] object-contain rounded-xl"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </div>
      )}
    </>
  );
}
