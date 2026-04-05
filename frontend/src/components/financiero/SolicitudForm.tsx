"use client";

import { useState, useEffect } from "react";
import { X, ShoppingCart } from "lucide-react";
import type { SolicitudCompraCreate, SolicitudCompra, PrioridadSolicitud } from "@/lib/financiero/types";
import { CATEGORIAS_SOLICITUD, PRIORIDAD_CONFIG } from "@/lib/financiero/constants";

interface Props {
  open: boolean;
  onClose: () => void;
  onSubmit: (data: SolicitudCompraCreate) => Promise<void>;
  initial?: SolicitudCompra | null;
}

export default function SolicitudForm({ open, onClose, onSubmit, initial }: Props) {
  const [titulo, setTitulo] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [categoria, setCategoria] = useState("");
  const [montoEstimado, setMontoEstimado] = useState("");
  const [prioridad, setPrioridad] = useState<PrioridadSolicitud>("media");
  const [justificacion, setJustificacion] = useState("");
  const [proveedorSugerido, setProveedorSugerido] = useState("");
  const [urlReferencia, setUrlReferencia] = useState("");
  const [fechaNecesidad, setFechaNecesidad] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initial) {
      setTitulo(initial.titulo);
      setDescripcion(initial.descripcion);
      setCategoria(initial.categoria);
      setMontoEstimado(initial.monto_estimado.toString());
      setPrioridad(initial.prioridad);
      setJustificacion(initial.justificacion);
      setProveedorSugerido(initial.proveedor_sugerido || "");
      setUrlReferencia(initial.url_referencia || "");
      setFechaNecesidad(initial.fecha_necesidad || "");
    } else {
      setTitulo("");
      setDescripcion("");
      setCategoria("");
      setMontoEstimado("");
      setPrioridad("media");
      setJustificacion("");
      setProveedorSugerido("");
      setUrlReferencia("");
      setFechaNecesidad("");
    }
  }, [initial, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titulo || !descripcion || !categoria || !montoEstimado || !justificacion) return;
    setSaving(true);
    try {
      await onSubmit({
        titulo,
        descripcion,
        categoria,
        monto_estimado: parseFloat(montoEstimado),
        prioridad,
        justificacion,
        proveedor_sugerido: proveedorSugerido || undefined,
        url_referencia: urlReferencia || undefined,
        fecha_necesidad: fechaNecesidad || undefined,
      });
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
            <div className="p-2 bg-purple-500/10 text-purple-500 rounded-lg">
              <ShoppingCart size={18} />
            </div>
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">
              {initial ? "Editar Solicitud" : "Nueva Solicitud de Compra"}
            </h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 text-gray-400">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Titulo */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
              Titulo / Nombre del item
            </label>
            <input
              type="text"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              required
              placeholder="Ej: Suscripcion OpenAI API Pro"
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-purple-500/40 outline-none"
            />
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
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-purple-500/40 outline-none"
            >
              <option value="">Seleccionar...</option>
              {CATEGORIAS_SOLICITUD.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>

          {/* Prioridad */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
              Prioridad
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {(Object.entries(PRIORIDAD_CONFIG) as [PrioridadSolicitud, typeof PRIORIDAD_CONFIG[string]][]).map(
                ([val, conf]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setPrioridad(val)}
                    className={`px-2 py-2.5 rounded-lg text-[11px] font-bold border transition-all ${
                      prioridad === val
                        ? `${conf.bg} ${conf.color} border-current`
                        : "border-gray-200 dark:border-[#1e3054] text-gray-400 dark:text-slate-500"
                    }`}
                  >
                    {conf.label}
                  </button>
                ),
              )}
            </div>
          </div>

          {/* Monto estimado + Fecha necesidad */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
                Monto Estimado ($)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={montoEstimado}
                onChange={(e) => setMontoEstimado(e.target.value)}
                required
                placeholder="0.00"
                className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-purple-500/40 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
                Fecha que se necesita
              </label>
              <input
                type="date"
                value={fechaNecesidad}
                onChange={(e) => setFechaNecesidad(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-purple-500/40 outline-none"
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
              placeholder="Que se necesita comprar o adquirir..."
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm resize-none focus:ring-2 focus:ring-purple-500/40 outline-none"
            />
          </div>

          {/* Justificacion */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
              Justificacion
            </label>
            <textarea
              value={justificacion}
              onChange={(e) => setJustificacion(e.target.value)}
              required
              rows={2}
              placeholder="Por que se necesita esta compra..."
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm resize-none focus:ring-2 focus:ring-purple-500/40 outline-none"
            />
          </div>

          {/* Proveedor sugerido */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
              Proveedor Sugerido
            </label>
            <input
              type="text"
              value={proveedorSugerido}
              onChange={(e) => setProveedorSugerido(e.target.value)}
              placeholder="Ej: OpenAI, AWS, Vercel..."
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-purple-500/40 outline-none"
            />
          </div>

          {/* URL referencia */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
              URL de Referencia
            </label>
            <input
              type="url"
              value={urlReferencia}
              onChange={(e) => setUrlReferencia(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-purple-500/40 outline-none"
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
              disabled={saving || !titulo || !descripcion || !categoria || !montoEstimado || !justificacion}
              className="flex-1 px-4 py-2.5 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
            >
              {saving ? "Guardando..." : initial ? "Actualizar" : "Crear Solicitud"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
