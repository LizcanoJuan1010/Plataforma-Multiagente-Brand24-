"use client";

import {
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Calendar,
  CreditCard,
  User,
  FileText,
  Image,
  Pencil,
  Trash2,
  Repeat,
  Cloud,
} from "lucide-react";
import type { RegistroFinanciero } from "@/lib/financiero/types";
import { resolveBackendUrl } from "@/lib/financiero/api";
import { TIPO_CONFIG, ESTADO_CONFIG, METODO_PAGO_LABELS, RECURRENCIA_LABELS, getCategoriaLabel } from "@/lib/financiero/constants";

interface Props {
  registro: RegistroFinanciero;
  onEdit: (r: RegistroFinanciero) => void;
  onDelete: (id: string) => void;
  onViewComprobante?: (url: string) => void;
}

const TIPO_ICONS = {
  ingreso: TrendingUp,
  gasto: TrendingDown,
  pasivo: AlertTriangle,
};

function formatMoney(n: number): string {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 0 }).format(n);
}

function formatDate(iso: string) {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" });
}

export default function RegistroCard({ registro, onEdit, onDelete, onViewComprobante }: Props) {
  const tipoConf = TIPO_CONFIG[registro.tipo] || TIPO_CONFIG.gasto;
  const estadoConf = ESTADO_CONFIG[registro.estado] || ESTADO_CONFIG.pendiente;
  const Icon = TIPO_ICONS[registro.tipo] || TrendingDown;
  const recConf = registro.recurrencia && registro.recurrencia !== "unico"
    ? RECURRENCIA_LABELS[registro.recurrencia]
    : null;

  return (
    <div className="bg-white/80 dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4 hover:border-gray-200 dark:hover:border-[#2a4070] transition-all group">
      <div className="flex items-start justify-between gap-3">
        {/* Left: icon + info */}
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <div className={`p-2 rounded-lg ${tipoConf.bg} border shrink-0`}>
            <Icon size={18} className={tipoConf.color} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`text-xs font-bold uppercase tracking-wider ${tipoConf.color}`}>
                {tipoConf.label}
              </span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${estadoConf.bg} ${estadoConf.color}`}>
                {estadoConf.label}
              </span>
              {recConf && (
                <span className={`text-[10px] px-2 py-0.5 rounded-full bg-white/5 border border-current font-semibold flex items-center gap-1 ${recConf.color}`}>
                  <Repeat size={8} /> {recConf.label}
                </span>
              )}
            </div>
            <p className="text-sm font-semibold text-gray-900 dark:text-white mt-1 truncate">
              {registro.descripcion}
            </p>
            <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
              {getCategoriaLabel(registro.tipo, registro.categoria)}
              {registro.plataforma_servicio && (
                <span className="ml-1.5 text-blue-400">
                  — {registro.plataforma_servicio}
                </span>
              )}
            </p>
            {/* Meta row */}
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[11px] text-gray-400 dark:text-slate-500">
              <span className="flex items-center gap-1">
                <Calendar size={12} /> {formatDate(registro.fecha)}
              </span>
              <span className="flex items-center gap-1">
                <CreditCard size={12} /> {METODO_PAGO_LABELS[registro.metodo_pago] || registro.metodo_pago}
              </span>
              {registro.proveedor_beneficiario && (
                <span className="flex items-center gap-1">
                  <User size={12} /> {registro.proveedor_beneficiario}
                </span>
              )}
              {registro.referencia && (
                <span className="flex items-center gap-1">
                  <FileText size={12} /> {registro.referencia}
                </span>
              )}
              {registro.comprobante_url && (
                <a
                  href={resolveBackendUrl(registro.comprobante_url) || "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center gap-1 text-blue-400 hover:text-blue-300"
                >
                  <Image size={12} /> Evidencia
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Right: monto + actions */}
        <div className="text-right shrink-0">
          <p className={`text-lg font-black ${
            registro.tipo === "ingreso" ? "text-emerald-400" : registro.tipo === "gasto" ? "text-red-400" : "text-amber-400"
          }`}>
            {registro.tipo === "ingreso" ? "+" : "-"}{formatMoney(registro.monto)}
          </p>
          <div className="flex gap-1 mt-2 opacity-0 group-hover:opacity-100 transition-opacity justify-end">
            <button
              onClick={() => onEdit(registro)}
              className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 text-gray-400 hover:text-blue-400 transition-colors"
              title="Editar"
            >
              <Pencil size={14} />
            </button>
            {registro.estado !== "anulado" && (
              <button
                onClick={() => onDelete(registro.id)}
                className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 text-gray-400 hover:text-red-400 transition-colors"
                title="Anular"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
