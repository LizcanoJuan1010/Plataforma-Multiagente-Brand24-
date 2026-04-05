"use client";

import { useState, useEffect, useRef } from "react";
import { X, DollarSign, Upload, Image, Trash2 } from "lucide-react";
import type { RegistroCreate, RegistroFinanciero, TipoMovimiento, MetodoPago, TipoRecurrencia } from "@/lib/financiero/types";
import { CATEGORIAS_POR_TIPO, METODO_PAGO_LABELS, RECURRENCIA_LABELS, CATEGORIAS_CON_RECURRENCIA } from "@/lib/financiero/constants";
import { resolveBackendUrl } from "@/lib/financiero/api";

interface Props {
  open: boolean;
  onClose: () => void;
  onSubmit: (data: RegistroCreate, evidencia?: File | null) => Promise<void>;
  initial?: RegistroFinanciero | null;
}

const METODOS = Object.entries(METODO_PAGO_LABELS);
const RECURRENCIAS = Object.entries(RECURRENCIA_LABELS);

export default function RegistroForm({ open, onClose, onSubmit, initial }: Props) {
  const [tipo, setTipo] = useState<TipoMovimiento>(initial?.tipo || "gasto");
  const [categoria, setCategoria] = useState(initial?.categoria || "");
  const [descripcion, setDescripcion] = useState(initial?.descripcion || "");
  const [monto, setMonto] = useState(initial?.monto?.toString() || "");
  const [metodoPago, setMetodoPago] = useState<MetodoPago>(initial?.metodo_pago || "efectivo");
  const [fecha, setFecha] = useState(initial?.fecha || new Date().toISOString().slice(0, 10));
  const [recurrencia, setRecurrencia] = useState<TipoRecurrencia>(initial?.recurrencia || "unico");
  const [plataforma, setPlataforma] = useState(initial?.plataforma_servicio || "");
  const [referencia, setReferencia] = useState(initial?.referencia || "");
  const [proveedor, setProveedor] = useState(initial?.proveedor_beneficiario || "");
  const [notas, setNotas] = useState(initial?.notas || "");
  const [saving, setSaving] = useState(false);

  // Evidencia / comprobante
  const [evidencia, setEvidencia] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initial) {
      setTipo(initial.tipo);
      setCategoria(initial.categoria);
      setDescripcion(initial.descripcion);
      setMonto(initial.monto.toString());
      setMetodoPago(initial.metodo_pago);
      setFecha(initial.fecha);
      setRecurrencia(initial.recurrencia || "unico");
      setPlataforma(initial.plataforma_servicio || "");
      setReferencia(initial.referencia || "");
      setProveedor(initial.proveedor_beneficiario || "");
      setNotas(initial.notas || "");
      setEvidencia(null);
      setPreview(resolveBackendUrl(initial.comprobante_url) || null);
    } else {
      setTipo("gasto");
      setCategoria("");
      setDescripcion("");
      setMonto("");
      setMetodoPago("efectivo");
      setFecha(new Date().toISOString().slice(0, 10));
      setRecurrencia("unico");
      setPlataforma("");
      setReferencia("");
      setProveedor("");
      setNotas("");
      setEvidencia(null);
      setPreview(null);
    }
  }, [initial, open]);

  // Reset categoria when tipo changes
  useEffect(() => {
    if (!initial) setCategoria("");
  }, [tipo, initial]);

  // Auto-suggest recurrencia for subscription categories
  useEffect(() => {
    if (CATEGORIAS_CON_RECURRENCIA.includes(categoria) && recurrencia === "unico" && !initial) {
      setRecurrencia("mensual");
    }
  }, [categoria, recurrencia, initial]);

  const categorias = CATEGORIAS_POR_TIPO[tipo] || [];
  const showRecurrencia = CATEGORIAS_CON_RECURRENCIA.includes(categoria) || recurrencia !== "unico";
  const showPlataforma = ["token_ia", "suscripcion_servicio", "hosting_servidor", "api_externa", "cloud_storage", "licencia_software", "suscripcion"].includes(categoria);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEvidencia(file);
    const reader = new FileReader();
    reader.onload = () => setPreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const clearFile = () => {
    setEvidencia(null);
    setPreview(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoria || !descripcion || !monto) return;
    setSaving(true);
    try {
      await onSubmit(
        {
          tipo,
          categoria,
          descripcion,
          monto: parseFloat(monto),
          metodo_pago: metodoPago,
          fecha,
          recurrencia,
          plataforma_servicio: plataforma || undefined,
          referencia: referencia || undefined,
          proveedor_beneficiario: proveedor || undefined,
          notas: notas || undefined,
        },
        evidencia,
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-[#0f1a2e] rounded-2xl border border-gray-200 dark:border-[#1e3054] w-full max-w-lg max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-[#1e3054]">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-500/10 text-emerald-500 rounded-lg">
              <DollarSign size={18} />
            </div>
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">
              {initial ? "Editar Registro" : "Nuevo Registro"}
            </h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 text-gray-400">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Tipo */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
              Tipo de Movimiento
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(["ingreso", "gasto", "pasivo"] as TipoMovimiento[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTipo(t)}
                  className={`px-3 py-2 rounded-lg text-sm font-semibold border transition-all ${
                    tipo === t
                      ? t === "ingreso"
                        ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-400"
                        : t === "gasto"
                        ? "bg-red-500/15 border-red-500/40 text-red-400"
                        : "bg-amber-500/15 border-amber-500/40 text-amber-400"
                      : "border-gray-200 dark:border-[#1e3054] text-gray-500 dark:text-slate-400 hover:border-gray-300 dark:hover:border-[#2a4070]"
                  }`}
                >
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {/* Categoria */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
              Categoria
            </label>
            <select
              value={categoria}
              onChange={(e) => setCategoria(e.target.value)}
              required
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-blue-500/40 outline-none"
            >
              <option value="">Seleccionar...</option>
              {categorias.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>

          {/* Recurrencia (auto-show for subscription categories) */}
          {showRecurrencia && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
                Tipo de Cobro
              </label>
              <div className="flex flex-wrap gap-2">
                {RECURRENCIAS.map(([val, conf]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setRecurrencia(val as TipoRecurrencia)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                      recurrencia === val
                        ? `${conf.color} bg-white/5 border-current`
                        : "border-gray-200 dark:border-[#1e3054] text-gray-500 dark:text-slate-400"
                    }`}
                  >
                    {conf.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Plataforma / Servicio (for tech categories) */}
          {showPlataforma && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
                Plataforma / Servicio
              </label>
              <input
                type="text"
                value={plataforma}
                onChange={(e) => setPlataforma(e.target.value)}
                placeholder="Ej: OpenAI, AWS, Vercel, Anthropic, GitHub..."
                className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-blue-500/40 outline-none"
              />
            </div>
          )}

          {/* Monto + Fecha */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
                Monto ($)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
                required
                placeholder="0.00"
                className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-blue-500/40 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
                Fecha
              </label>
              <input
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                required
                className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-blue-500/40 outline-none"
              />
            </div>
          </div>

          {/* Descripcion */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
              Descripcion
            </label>
            <textarea
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              required
              rows={2}
              placeholder="Descripcion del movimiento..."
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm resize-none focus:ring-2 focus:ring-blue-500/40 outline-none"
            />
          </div>

          {/* Metodo pago */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
              Metodo de Pago
            </label>
            <select
              value={metodoPago}
              onChange={(e) => setMetodoPago(e.target.value as MetodoPago)}
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-blue-500/40 outline-none"
            >
              {METODOS.map(([val, label]) => (
                <option key={val} value={val}>{label}</option>
              ))}
            </select>
          </div>

          {/* Proveedor / Beneficiario */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
              Proveedor / Beneficiario
            </label>
            <input
              type="text"
              value={proveedor}
              onChange={(e) => setProveedor(e.target.value)}
              placeholder="Nombre del proveedor o beneficiario"
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-blue-500/40 outline-none"
            />
          </div>

          {/* Referencia */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
              Referencia / No. Factura
            </label>
            <input
              type="text"
              value={referencia}
              onChange={(e) => setReferencia(e.target.value)}
              placeholder="Ej: FAC-001, INV-2024..."
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-blue-500/40 outline-none"
            />
          </div>

          {/* Evidencia / Comprobante - FOTO */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
              Evidencia / Comprobante
            </label>
            <input
              ref={fileRef}
              type="file"
              accept="image/*,.pdf"
              onChange={handleFileSelect}
              className="hidden"
            />

            {preview ? (
              <div className="relative rounded-lg overflow-hidden border border-gray-200 dark:border-[#1e3054]">
                {preview.startsWith("data:image") || preview.startsWith("/uploads") ? (
                  <img src={preview} alt="Evidencia" className="w-full h-36 object-cover" />
                ) : (
                  <div className="w-full h-36 flex items-center justify-center bg-gray-50 dark:bg-[#162036]">
                    <span className="text-sm text-gray-400">PDF adjunto</span>
                  </div>
                )}
                <div className="absolute top-2 right-2 flex gap-1">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="p-1.5 rounded-lg bg-black/50 text-white hover:bg-black/70 transition-colors"
                    title="Cambiar"
                  >
                    <Upload size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={clearFile}
                    className="p-1.5 rounded-lg bg-black/50 text-white hover:bg-black/70 transition-colors"
                    title="Quitar"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full py-5 border-2 border-dashed border-gray-200 dark:border-[#1e3054] rounded-lg flex flex-col items-center gap-1.5 text-gray-400 dark:text-slate-500 hover:border-blue-400 hover:text-blue-400 transition-colors"
              >
                <Image size={22} />
                <span className="text-xs font-semibold">Subir foto o captura del comprobante</span>
                <span className="text-[10px] text-gray-400/70">JPG, PNG o PDF</span>
              </button>
            )}
          </div>

          {/* Notas */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
              Notas adicionales
            </label>
            <textarea
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              rows={2}
              placeholder="Observaciones..."
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm resize-none focus:ring-2 focus:ring-blue-500/40 outline-none"
            />
          </div>

          {/* Submit */}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] text-gray-600 dark:text-slate-400 text-sm font-semibold hover:bg-gray-50 dark:hover:bg-white/5 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || !categoria || !descripcion || !monto}
              className="flex-1 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
            >
              {saving ? "Guardando..." : initial ? "Actualizar" : "Registrar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
