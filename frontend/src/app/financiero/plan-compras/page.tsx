"use client";

import { useState, useEffect, useCallback } from "react";
import {
  ShoppingCart,
  Plus,
  Search,
  RefreshCw,
  X,
  Check,
  XCircle,
  Clock,
  Package,
  AlertTriangle,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Trash2,
  MessageSquare,
} from "lucide-react";

import type {
  SolicitudCompra,
  SolicitudCompraCreate,
  SolicitudCompraUpdate,
  PaginatedResponse,
} from "@/lib/financiero/types";
import {
  fetchSolicitudes,
  createSolicitud,
  updateSolicitud,
  updateEstadoSolicitud,
  deleteSolicitud,
} from "@/lib/financiero/api";
import {
  ESTADO_SOLICITUD_CONFIG,
  PRIORIDAD_CONFIG,
  CATEGORIAS_SOLICITUD,
} from "@/lib/financiero/constants";
import SolicitudForm from "@/components/financiero/SolicitudForm";

function formatMoney(n: number): string {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    minimumFractionDigits: 0,
  }).format(n);
}

function formatDate(iso: string) {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" });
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

function getCatLabel(cat: string) {
  return CATEGORIAS_SOLICITUD.find((c) => c.value === cat)?.label || cat;
}

export default function PlanComprasPage() {
  const [solicitudes, setSolicitudes] = useState<SolicitudCompra[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);

  const [filterEstado, setFilterEstado] = useState("");
  const [filterPrioridad, setFilterPrioridad] = useState("");
  const [filterSearch, setFilterSearch] = useState("");
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SolicitudCompra | null>(null);
  const [selected, setSelected] = useState<SolicitudCompra | null>(null);

  // Approval modal
  const [approvalModal, setApprovalModal] = useState<{ id: string; action: "aprobado" | "rechazado" } | null>(null);
  const [approvalNotas, setApprovalNotas] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSolicitudes({
        estado: filterEstado || undefined,
        prioridad: filterPrioridad || undefined,
        search: filterSearch || undefined,
        page,
        limit: 20,
      });
      setSolicitudes(res.items);
      setTotal(res.total);
      setTotalPages(res.total_pages);
    } catch (err) {
      console.error("Error loading solicitudes:", err);
    } finally {
      setLoading(false);
    }
  }, [filterEstado, filterPrioridad, filterSearch, page]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (selected) {
      const updated = solicitudes.find((s) => s.id === selected.id);
      if (updated) setSelected(updated);
      else setSelected(null);
    }
  }, [solicitudes]);

  const handleCreate = async (data: SolicitudCompraCreate) => {
    await createSolicitud(data);
    loadData();
  };

  const handleUpdate = async (data: SolicitudCompraCreate) => {
    if (!editing) return;
    await updateSolicitud(editing.id, data as SolicitudCompraUpdate);
    setEditing(null);
    loadData();
  };

  const handleApproval = async () => {
    if (!approvalModal) return;
    await updateEstadoSolicitud(approvalModal.id, approvalModal.action, approvalNotas || undefined);
    setApprovalModal(null);
    setApprovalNotas("");
    loadData();
  };

  const handleMarkComprado = async (id: string) => {
    await updateEstadoSolicitud(id, "comprado");
    loadData();
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Cancelar esta solicitud?")) return;
    await deleteSolicitud(id);
    if (selected?.id === id) setSelected(null);
    loadData();
  };

  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const handleEdit = (s: SolicitudCompra) => {
    setEditing(s);
    setFormOpen(true);
  };

  // Stats
  const pendientes = solicitudes.filter((s) => s.estado === "pendiente").length;
  const aprobados = solicitudes.filter((s) => s.estado === "aprobado").length;
  const totalEstimado = solicitudes
    .filter((s) => ["pendiente", "aprobado"].includes(s.estado))
    .reduce((acc, s) => acc + s.monto_estimado, 0);

  return (
    <div className="space-y-5 pb-28 lg:pb-12 font-sans px-3 sm:px-4">
      {/* Header */}
      <div>
        <div className="flex items-center space-x-3 mb-2">
          <div className="p-2 bg-purple-500/10 dark:bg-purple-500/15 text-purple-500 rounded-lg">
            <ShoppingCart size={20} />
          </div>
          <span className="text-[10px] font-black uppercase tracking-[0.3em] text-purple-500">
            Adquisiciones
          </span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-black text-campaign-dark dark:text-[#f1f5f9] tracking-tight">
          Plan de Compras
        </h1>
        <p className="text-xs sm:text-sm text-campaign-text-sec mt-1 font-medium">
          Listado de compras pendientes, aprobacion y seguimiento.
        </p>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="bg-white/80 dark:bg-[#162036] rounded-xl sm:rounded-2xl p-3 sm:p-4 border border-gray-100 dark:border-[#1e3054]">
          <div className="flex items-center gap-1.5 mb-1">
            <Clock size={12} className="text-blue-400" />
            <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-blue-400">Pendientes</span>
          </div>
          <div className="text-xl sm:text-2xl font-black text-blue-400">{pendientes}</div>
        </div>
        <div className="bg-white/80 dark:bg-[#162036] rounded-xl sm:rounded-2xl p-3 sm:p-4 border border-gray-100 dark:border-[#1e3054]">
          <div className="flex items-center gap-1.5 mb-1">
            <Check size={12} className="text-emerald-400" />
            <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-emerald-400">Aprobados</span>
          </div>
          <div className="text-xl sm:text-2xl font-black text-emerald-400">{aprobados}</div>
        </div>
        <div className="bg-white/80 dark:bg-[#162036] rounded-xl sm:rounded-2xl p-3 sm:p-4 border border-gray-100 dark:border-[#1e3054]">
          <div className="flex items-center gap-1.5 mb-1">
            <Package size={12} className="text-purple-400" />
            <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-purple-400">Estimado</span>
          </div>
          <div className="text-base sm:text-xl font-black text-purple-400">{formatMoney(totalEstimado)}</div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <button
            onClick={openNew}
            className="flex items-center gap-2 px-3 sm:px-4 py-2.5 bg-purple-600 hover:bg-purple-700 text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors shrink-0"
          >
            <Plus size={16} /> Nueva Solicitud
          </button>

          <div className="flex items-center gap-2 flex-1 min-w-0 bg-white dark:bg-[#162036] border border-gray-200 dark:border-[#1e3054] rounded-lg px-3 py-2">
            <Search size={14} className="text-gray-400 shrink-0" />
            <input
              type="text"
              value={filterSearch}
              onChange={(e) => { setFilterSearch(e.target.value); setPage(1); }}
              placeholder="Buscar..."
              className="flex-1 min-w-0 bg-transparent text-sm text-gray-900 dark:text-white outline-none placeholder:text-gray-400"
            />
            {filterSearch && (
              <button onClick={() => setFilterSearch("")} className="text-gray-400 hover:text-gray-300 shrink-0">
                <X size={14} />
              </button>
            )}
          </div>

          <button
            onClick={loadData}
            className="p-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] text-gray-400 hover:text-purple-400 transition-colors shrink-0"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          </button>
        </div>

        <div className="flex gap-2">
          <select
            value={filterEstado}
            onChange={(e) => { setFilterEstado(e.target.value); setPage(1); }}
            className="flex-1 px-2 py-2 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-xs sm:text-sm text-gray-900 dark:text-white outline-none"
          >
            <option value="">Todos los estados</option>
            {Object.entries(ESTADO_SOLICITUD_CONFIG).map(([val, conf]) => (
              <option key={val} value={val}>{conf.label}</option>
            ))}
          </select>

          <select
            value={filterPrioridad}
            onChange={(e) => { setFilterPrioridad(e.target.value); setPage(1); }}
            className="flex-1 px-2 py-2 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-xs sm:text-sm text-gray-900 dark:text-white outline-none"
          >
            <option value="">Todas prioridades</option>
            {Object.entries(PRIORIDAD_CONFIG).map(([val, conf]) => (
              <option key={val} value={val}>{conf.label}</option>
            ))}
          </select>
        </div>
      </div>

      {/* List + Detail */}
      <div className={`flex gap-4 ${selected ? "items-start" : ""}`}>
        {/* List */}
        <div className={`space-y-3 transition-all ${selected ? "flex-1 min-w-0" : "w-full"}`}>
          {loading ? (
            <div className="text-center py-12">
              <RefreshCw size={24} className="animate-spin mx-auto text-gray-400 mb-2" />
              <p className="text-sm text-gray-400">Cargando solicitudes...</p>
            </div>
          ) : solicitudes.length === 0 ? (
            <div className="text-center py-12 bg-white/80 dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054]">
              <ShoppingCart size={32} className="mx-auto text-gray-300 dark:text-slate-600 mb-3" />
              <p className="text-sm text-gray-500 dark:text-slate-400 font-medium">No hay solicitudes de compra</p>
              <p className="text-xs text-gray-400 dark:text-slate-500 mt-1">Crea tu primera solicitud</p>
            </div>
          ) : (
            <>
              <p className="text-xs text-gray-400 dark:text-slate-500 font-medium">
                {total} solicitud{total !== 1 ? "es" : ""}
              </p>
              {solicitudes.map((s) => {
                const estadoConf = ESTADO_SOLICITUD_CONFIG[s.estado] || ESTADO_SOLICITUD_CONFIG.pendiente;
                const prioConf = PRIORIDAD_CONFIG[s.prioridad] || PRIORIDAD_CONFIG.media;
                const isSelected = selected?.id === s.id;

                return (
                  <div
                    key={s.id}
                    onClick={() => setSelected(isSelected ? null : s)}
                    className={`bg-white/80 dark:bg-[#162036] rounded-2xl border p-4 cursor-pointer transition-all group hover:border-gray-200 dark:hover:border-[#2a4070] ${
                      isSelected
                        ? "ring-2 ring-purple-500/50 border-purple-500/30 dark:border-purple-500/30"
                        : "border-gray-100 dark:border-[#1e3054]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${estadoConf.bg} ${estadoConf.color}`}>
                            {estadoConf.label}
                          </span>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${prioConf.bg} ${prioConf.color}`}>
                            {prioConf.label}
                          </span>
                          <span className="text-[10px] text-gray-400 dark:text-slate-500">
                            {getCatLabel(s.categoria)}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-gray-900 dark:text-white truncate">{s.titulo}</p>
                        <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5 line-clamp-1">{s.descripcion}</p>
                        <div className="flex items-center gap-3 mt-2 text-[11px] text-gray-400 dark:text-slate-500">
                          {s.fecha_necesidad && (
                            <span className="flex items-center gap-1">
                              <Clock size={11} /> Necesario: {formatDate(s.fecha_necesidad)}
                            </span>
                          )}
                          {s.proveedor_sugerido && (
                            <span>{s.proveedor_sugerido}</span>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-lg font-black text-purple-400">
                          {formatMoney(s.monto_estimado)}
                        </p>
                        {/* Quick actions */}
                        <div className="flex gap-1 mt-1 opacity-0 group-hover:opacity-100 transition-opacity justify-end">
                          {s.estado === "pendiente" && (
                            <>
                              <button
                                onClick={(e) => { e.stopPropagation(); setApprovalModal({ id: s.id, action: "aprobado" }); }}
                                className="p-1 rounded-md hover:bg-emerald-500/10 text-gray-400 hover:text-emerald-400 transition-colors"
                                title="Aprobar"
                              >
                                <Check size={14} />
                              </button>
                              <button
                                onClick={(e) => { e.stopPropagation(); setApprovalModal({ id: s.id, action: "rechazado" }); }}
                                className="p-1 rounded-md hover:bg-red-500/10 text-gray-400 hover:text-red-400 transition-colors"
                                title="Rechazar"
                              >
                                <XCircle size={14} />
                              </button>
                            </>
                          )}
                          {s.estado === "aprobado" && (
                            <button
                              onClick={(e) => { e.stopPropagation(); handleMarkComprado(s.id); }}
                              className="p-1 rounded-md hover:bg-purple-500/10 text-gray-400 hover:text-purple-400 transition-colors"
                              title="Marcar como comprado"
                            >
                              <Package size={14} />
                            </button>
                          )}
                          <button
                            onClick={(e) => { e.stopPropagation(); handleEdit(s); }}
                            className="p-1 rounded-md hover:bg-blue-500/10 text-gray-400 hover:text-blue-400 transition-colors"
                            title="Editar"
                          >
                            <Pencil size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <button onClick={() => setPage(Math.max(1, page - 1))} disabled={page <= 1}
                className="p-2 rounded-lg border border-gray-200 dark:border-[#1e3054] text-gray-400 hover:text-white disabled:opacity-30">
                <ChevronLeft size={16} />
              </button>
              <span className="text-sm text-gray-500 dark:text-slate-400 font-medium">
                Pagina {page} de {totalPages}
              </span>
              <button onClick={() => setPage(Math.min(totalPages, page + 1))} disabled={page >= totalPages}
                className="p-2 rounded-lg border border-gray-200 dark:border-[#1e3054] text-gray-400 hover:text-white disabled:opacity-30">
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>

        {/* Detail panel desktop */}
        {selected && (
          <div className="w-[400px] shrink-0 hidden lg:block">
            <SolicitudDetail
              solicitud={selected}
              onClose={() => setSelected(null)}
              onEdit={handleEdit}
              onDelete={handleDelete}
              onApprove={(id) => setApprovalModal({ id, action: "aprobado" })}
              onReject={(id) => setApprovalModal({ id, action: "rechazado" })}
              onMarkComprado={handleMarkComprado}
            />
          </div>
        )}
      </div>

      {/* Detail panel mobile */}
      {selected && (
        <div className="lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl">
            <SolicitudDetail
              solicitud={selected}
              onClose={() => setSelected(null)}
              onEdit={handleEdit}
              onDelete={handleDelete}
              onApprove={(id) => setApprovalModal({ id, action: "aprobado" })}
              onReject={(id) => setApprovalModal({ id, action: "rechazado" })}
              onMarkComprado={handleMarkComprado}
            />
          </div>
        </div>
      )}

      {/* Approval modal */}
      {approvalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-[#0f1a2e] rounded-2xl border border-gray-200 dark:border-[#1e3054] w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
              {approvalModal.action === "aprobado" ? (
                <><Check size={18} className="text-emerald-400" /> Aprobar Solicitud</>
              ) : (
                <><XCircle size={18} className="text-red-400" /> Rechazar Solicitud</>
              )}
            </h3>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
                Notas (opcional)
              </label>
              <textarea
                value={approvalNotas}
                onChange={(e) => setApprovalNotas(e.target.value)}
                rows={3}
                placeholder="Comentarios sobre la decision..."
                className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm resize-none outline-none"
              />
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => { setApprovalModal(null); setApprovalNotas(""); }}
                className="flex-1 px-4 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] text-gray-600 dark:text-slate-400 text-sm font-semibold"
              >
                Cancelar
              </button>
              <button
                onClick={handleApproval}
                className={`flex-1 px-4 py-2.5 rounded-lg text-white text-sm font-semibold transition-colors ${
                  approvalModal.action === "aprobado"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-red-600 hover:bg-red-700"
                }`}
              >
                {approvalModal.action === "aprobado" ? "Aprobar" : "Rechazar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Form modal */}
      <SolicitudForm
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditing(null); }}
        onSubmit={editing ? handleUpdate : handleCreate}
        initial={editing}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Detail inline component                                            */
/* ------------------------------------------------------------------ */

function SolicitudDetail({
  solicitud: s,
  onClose,
  onEdit,
  onDelete,
  onApprove,
  onReject,
  onMarkComprado,
}: {
  solicitud: SolicitudCompra;
  onClose: () => void;
  onEdit: (s: SolicitudCompra) => void;
  onDelete: (id: string) => void;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onMarkComprado: (id: string) => void;
}) {
  const estadoConf = ESTADO_SOLICITUD_CONFIG[s.estado] || ESTADO_SOLICITUD_CONFIG.pendiente;
  const prioConf = PRIORIDAD_CONFIG[s.prioridad] || PRIORIDAD_CONFIG.media;

  return (
    <div className="bg-white dark:bg-[#0f1a2e] rounded-2xl border border-gray-100 dark:border-[#1e3054] overflow-hidden sticky top-4">
      {/* Header */}
      <div className="p-4 border-b border-gray-100 dark:border-[#1e3054]">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${estadoConf.bg} ${estadoConf.color}`}>
              {estadoConf.label}
            </span>
            <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${prioConf.bg} ${prioConf.color}`}>
              Prioridad: {prioConf.label}
            </span>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 text-gray-400">
            <X size={16} />
          </button>
        </div>
        <h3 className="text-lg font-bold text-gray-900 dark:text-white">{s.titulo}</h3>
        <p className="text-2xl font-black text-purple-400 mt-1">{formatMoney(s.monto_estimado)}</p>
      </div>

      {/* Body */}
      <div className="p-4 space-y-3">
        <DetailRow label="Categoria" value={getCatLabel(s.categoria)} />
        <DetailRow label="Descripcion" value={s.descripcion} />
        <DetailRow label="Justificacion" value={s.justificacion} />
        {s.proveedor_sugerido && <DetailRow label="Proveedor Sugerido" value={s.proveedor_sugerido} />}
        {s.url_referencia && (
          <div className="py-2 border-b border-gray-50 dark:border-[#1e3054]/50">
            <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-slate-500">URL Referencia</p>
            <a href={s.url_referencia} target="_blank" rel="noopener noreferrer"
              className="text-sm text-blue-400 hover:text-blue-300 flex items-center gap-1 mt-0.5">
              <ExternalLink size={12} /> {s.url_referencia}
            </a>
          </div>
        )}
        {s.fecha_necesidad && <DetailRow label="Fecha Necesidad" value={formatDate(s.fecha_necesidad)} />}
        <DetailRow label="Solicitado por" value={s.solicitado_por} />
        {s.aprobado_por && <DetailRow label="Aprobado por" value={s.aprobado_por} />}
        {s.fecha_aprobacion && <DetailRow label="Fecha Aprobacion" value={formatDateTime(s.fecha_aprobacion)} />}
        {s.notas_aprobacion && (
          <div className="py-2 border-b border-gray-50 dark:border-[#1e3054]/50">
            <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-slate-500">Notas de Aprobacion</p>
            <div className="mt-1 p-2.5 rounded-lg bg-gray-50 dark:bg-[#162036] border border-gray-100 dark:border-[#1e3054]">
              <p className="text-sm text-gray-700 dark:text-slate-300 flex items-start gap-2">
                <MessageSquare size={14} className="text-gray-400 mt-0.5 shrink-0" />
                {s.notas_aprobacion}
              </p>
            </div>
          </div>
        )}
        <DetailRow label="Creado" value={formatDateTime(s.created_at)} />
      </div>

      {/* Actions */}
      <div className="p-4 border-t border-gray-100 dark:border-[#1e3054] space-y-2">
        {s.estado === "pendiente" && (
          <div className="flex gap-2">
            <button
              onClick={() => onApprove(s.id)}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
            >
              <Check size={14} /> Aprobar
            </button>
            <button
              onClick={() => onReject(s.id)}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition-colors"
            >
              <XCircle size={14} /> Rechazar
            </button>
          </div>
        )}
        {s.estado === "aprobado" && (
          <button
            onClick={() => onMarkComprado(s.id)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold transition-colors"
          >
            <Package size={14} /> Marcar como Comprado
          </button>
        )}
        <div className="flex gap-2">
          <button
            onClick={() => onEdit(s)}
            className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-gray-200 dark:border-[#1e3054] text-gray-600 dark:text-slate-300 text-sm font-semibold hover:border-blue-400 hover:text-blue-400 transition-colors"
          >
            <Pencil size={14} /> Editar
          </button>
          {!["cancelado", "comprado"].includes(s.estado) && (
            <button
              onClick={() => onDelete(s.id)}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-gray-200 dark:border-[#1e3054] text-gray-600 dark:text-slate-300 text-sm font-semibold hover:border-red-400 hover:text-red-400 transition-colors"
            >
              <Trash2 size={14} /> Cancelar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="py-2 border-b border-gray-50 dark:border-[#1e3054]/50 last:border-0">
      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-slate-500">{label}</p>
      <p className="text-sm font-medium text-gray-800 dark:text-slate-200 mt-0.5">{value}</p>
    </div>
  );
}
