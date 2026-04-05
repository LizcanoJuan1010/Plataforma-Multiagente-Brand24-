"use client";

import { useState, useEffect, useCallback } from "react";
import {
  DollarSign,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Plus,
  Search,
  Filter,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  X,
  BarChart3,
  Upload,
} from "lucide-react";

import type {
  RegistroFinanciero,
  RegistroCreate,
  RegistroUpdate,
  ResumenFinanciero,
  GastoPorCategoria,
  TipoMovimiento,
} from "@/lib/financiero/types";
import {
  fetchRegistros,
  fetchResumen,
  fetchGastosPorCategoria,
  createRegistro,
  updateRegistro,
  deleteRegistro,
  uploadComprobante,
} from "@/lib/financiero/api";
import { TIPO_CONFIG, ESTADO_CONFIG, getCategoriaLabel, CATEGORIAS_POR_TIPO } from "@/lib/financiero/constants";
import RegistroForm from "@/components/financiero/RegistroForm";
import RegistroCard from "@/components/financiero/RegistroCard";
import RegistroDetailPanel from "@/components/financiero/RegistroDetailPanel";

function formatMoney(n: number): string {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    minimumFractionDigits: 0,
  }).format(n);
}

export default function FinancieroPage() {
  // Data
  const [registros, setRegistros] = useState<RegistroFinanciero[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [resumen, setResumen] = useState<ResumenFinanciero | null>(null);
  const [gastosCat, setGastosCat] = useState<GastoPorCategoria[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [filterTipo, setFilterTipo] = useState("");
  const [filterEstado, setFilterEstado] = useState("");
  const [filterSearch, setFilterSearch] = useState("");
  const [filterFechaDesde, setFilterFechaDesde] = useState("");
  const [filterFechaHasta, setFilterFechaHasta] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(1);

  // Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<RegistroFinanciero | null>(null);

  // Detail panel
  const [selected, setSelected] = useState<RegistroFinanciero | null>(null);

  // Comprobante upload
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [regRes, resumenRes, gastosRes] = await Promise.all([
        fetchRegistros({
          tipo: filterTipo || undefined,
          estado: filterEstado || undefined,
          search: filterSearch || undefined,
          fecha_desde: filterFechaDesde || undefined,
          fecha_hasta: filterFechaHasta || undefined,
          page,
          limit: 20,
        }),
        fetchResumen({
          fecha_desde: filterFechaDesde || undefined,
          fecha_hasta: filterFechaHasta || undefined,
        }),
        fetchGastosPorCategoria({
          fecha_desde: filterFechaDesde || undefined,
          fecha_hasta: filterFechaHasta || undefined,
        }),
      ]);
      setRegistros(regRes.items);
      setTotal(regRes.total);
      setTotalPages(regRes.total_pages);
      setResumen(resumenRes);
      setGastosCat(gastosRes);
    } catch (err) {
      console.error("Error loading financiero data:", err);
    } finally {
      setLoading(false);
    }
  }, [filterTipo, filterEstado, filterSearch, filterFechaDesde, filterFechaHasta, page]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Update selected if data reloads
  useEffect(() => {
    if (selected) {
      const updated = registros.find((r) => r.id === selected.id);
      if (updated) setSelected(updated);
      else setSelected(null);
    }
  }, [registros]);

  const handleCreate = async (data: RegistroCreate, evidencia?: File | null) => {
    const res = await createRegistro(data);
    if (evidencia && res.registro?.id) {
      await uploadComprobante(res.registro.id, evidencia);
    }
    loadData();
  };

  const handleUpdate = async (data: RegistroCreate, evidencia?: File | null) => {
    if (!editing) return;
    await updateRegistro(editing.id, data as RegistroUpdate);
    if (evidencia) {
      await uploadComprobante(editing.id, evidencia);
    }
    setEditing(null);
    loadData();
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Anular este registro?")) return;
    await deleteRegistro(id);
    if (selected?.id === id) setSelected(null);
    loadData();
  };

  const handleEdit = (r: RegistroFinanciero) => {
    setEditing(r);
    setFormOpen(true);
  };

  const handleSelect = (r: RegistroFinanciero) => {
    setSelected(selected?.id === r.id ? null : r);
  };

  const handleUploadComprobante = async (registroId: string, file: File) => {
    setUploadingId(registroId);
    try {
      await uploadComprobante(registroId, file);
      loadData();
    } finally {
      setUploadingId(null);
    }
  };

  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const activeFilters = [filterTipo, filterEstado, filterSearch, filterFechaDesde, filterFechaHasta].filter(Boolean).length;

  const clearFilters = () => {
    setFilterTipo("");
    setFilterEstado("");
    setFilterSearch("");
    setFilterFechaDesde("");
    setFilterFechaHasta("");
    setPage(1);
  };

  // Gastos chart max for bar width
  const maxGasto = gastosCat.length > 0 ? Math.max(...gastosCat.map((g) => g.total)) : 1;

  return (
    <div className="space-y-6 pb-28 lg:pb-12 font-sans px-3 sm:px-4">
      {/* Header */}
      <div>
        <div className="flex items-center space-x-3 mb-2">
          <div className="p-2 bg-emerald-500/10 dark:bg-emerald-500/15 text-emerald-500 rounded-lg">
            <DollarSign size={20} />
          </div>
          <span className="text-[10px] font-black uppercase tracking-[0.3em] text-emerald-500">
            Finanzas
          </span>
        </div>
        <h1 className="text-4xl font-black text-campaign-dark dark:text-[#f1f5f9] tracking-tight">
          Control Financiero
        </h1>
        <p className="text-sm text-campaign-text-sec mt-2 font-medium">
          Registro de ingresos, gastos y pasivos con comprobantes y reportes.
        </p>
      </div>

      {/* Summary Cards */}
      {resumen && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-white/80 dark:bg-[#162036] rounded-2xl p-4 border border-gray-100 dark:border-[#1e3054]">
            <div className="flex items-center gap-2 mb-1">
              <TrendingUp size={14} className="text-emerald-400" />
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400">
                Ingresos
              </span>
            </div>
            <div className="text-xl font-black text-emerald-400">
              {formatMoney(resumen.ingresos.total)}
            </div>
            <div className="text-[11px] text-gray-400 dark:text-slate-500 mt-0.5">
              {resumen.ingresos.count} registros
            </div>
          </div>

          <div className="bg-white/80 dark:bg-[#162036] rounded-2xl p-4 border border-gray-100 dark:border-[#1e3054]">
            <div className="flex items-center gap-2 mb-1">
              <TrendingDown size={14} className="text-red-400" />
              <span className="text-[10px] font-black uppercase tracking-wider text-red-400">
                Gastos
              </span>
            </div>
            <div className="text-xl font-black text-red-400">
              {formatMoney(resumen.gastos.total)}
            </div>
            <div className="text-[11px] text-gray-400 dark:text-slate-500 mt-0.5">
              {resumen.gastos.count} registros
            </div>
          </div>

          <div className="bg-white/80 dark:bg-[#162036] rounded-2xl p-4 border border-gray-100 dark:border-[#1e3054]">
            <div className="flex items-center gap-2 mb-1">
              <AlertTriangle size={14} className="text-amber-400" />
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-400">
                Pasivos
              </span>
            </div>
            <div className="text-xl font-black text-amber-400">
              {formatMoney(resumen.pasivos.total)}
            </div>
            <div className="text-[11px] text-gray-400 dark:text-slate-500 mt-0.5">
              {resumen.pasivos.count} registros
            </div>
          </div>

          <div className="bg-white/80 dark:bg-[#162036] rounded-2xl p-4 border border-gray-100 dark:border-[#1e3054]">
            <div className="flex items-center gap-2 mb-1">
              <BarChart3 size={14} className={resumen.balance >= 0 ? "text-emerald-400" : "text-red-400"} />
              <span className={`text-[10px] font-black uppercase tracking-wider ${resumen.balance >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                Balance
              </span>
            </div>
            <div className={`text-xl font-black ${resumen.balance >= 0 ? "text-emerald-400" : "text-red-400"}`}>
              {formatMoney(resumen.balance)}
            </div>
            <div className="text-[11px] text-gray-400 dark:text-slate-500 mt-0.5">
              Ingresos - Gastos
            </div>
          </div>
        </div>
      )}

      {/* Gastos por Categoria (mini chart) */}
      {gastosCat.length > 0 && (
        <div className="bg-white/80 dark:bg-[#162036] rounded-2xl p-5 border border-gray-100 dark:border-[#1e3054]">
          <h3 className="text-xs font-black uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-4">
            Gastos por Categoria
          </h3>
          <div className="space-y-2">
            {gastosCat.slice(0, 8).map((g) => (
              <div key={g.categoria} className="flex items-center gap-3">
                <span className="text-xs text-gray-600 dark:text-slate-300 w-36 truncate font-medium">
                  {getCategoriaLabel("gasto", g.categoria)}
                </span>
                <div className="flex-1 h-5 bg-gray-100 dark:bg-[#0f1a2e] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-red-500 to-red-400 rounded-full"
                    style={{ width: `${(g.total / maxGasto) * 100}%` }}
                  />
                </div>
                <span className="text-xs font-bold text-gray-600 dark:text-slate-300 w-28 text-right">
                  {formatMoney(g.total)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={openNew}
          className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors"
        >
          <Plus size={16} /> Nuevo Registro
        </button>

        <div className="flex items-center gap-2 flex-1 min-w-[200px] max-w-sm bg-white dark:bg-[#162036] border border-gray-200 dark:border-[#1e3054] rounded-lg px-3 py-2">
          <Search size={14} className="text-gray-400" />
          <input
            type="text"
            value={filterSearch}
            onChange={(e) => { setFilterSearch(e.target.value); setPage(1); }}
            placeholder="Buscar descripcion, proveedor, referencia..."
            className="flex-1 bg-transparent text-sm text-gray-900 dark:text-white outline-none placeholder:text-gray-400"
          />
          {filterSearch && (
            <button onClick={() => setFilterSearch("")} className="text-gray-400 hover:text-gray-300">
              <X size={14} />
            </button>
          )}
        </div>

        <button
          onClick={() => setShowFilters(!showFilters)}
          className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border text-sm font-semibold transition-colors ${
            activeFilters > 0
              ? "border-blue-500/40 text-blue-400 bg-blue-500/10"
              : "border-gray-200 dark:border-[#1e3054] text-gray-500 dark:text-slate-400"
          }`}
        >
          <Filter size={14} />
          Filtros {activeFilters > 0 && `(${activeFilters})`}
        </button>

        <button
          onClick={loadData}
          className="p-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] text-gray-400 hover:text-blue-400 transition-colors"
          title="Recargar"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
        </button>
      </div>

      {/* Filter Panel */}
      {showFilters && (
        <div className="bg-white/80 dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-1">Tipo</label>
              <select
                value={filterTipo}
                onChange={(e) => { setFilterTipo(e.target.value); setPage(1); }}
                className="w-full px-2 py-2 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1a2e] text-sm text-gray-900 dark:text-white outline-none"
              >
                <option value="">Todos</option>
                <option value="ingreso">Ingreso</option>
                <option value="gasto">Gasto</option>
                <option value="pasivo">Pasivo</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-1">Estado</label>
              <select
                value={filterEstado}
                onChange={(e) => { setFilterEstado(e.target.value); setPage(1); }}
                className="w-full px-2 py-2 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1a2e] text-sm text-gray-900 dark:text-white outline-none"
              >
                <option value="">Todos</option>
                <option value="pendiente">Pendiente</option>
                <option value="aprobado">Aprobado</option>
                <option value="rechazado">Rechazado</option>
                <option value="anulado">Anulado</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-1">Desde</label>
              <input
                type="date"
                value={filterFechaDesde}
                onChange={(e) => { setFilterFechaDesde(e.target.value); setPage(1); }}
                className="w-full px-2 py-2 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1a2e] text-sm text-gray-900 dark:text-white outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-1">Hasta</label>
              <input
                type="date"
                value={filterFechaHasta}
                onChange={(e) => { setFilterFechaHasta(e.target.value); setPage(1); }}
                className="w-full px-2 py-2 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1a2e] text-sm text-gray-900 dark:text-white outline-none"
              />
            </div>
          </div>
          {activeFilters > 0 && (
            <button onClick={clearFilters} className="mt-3 text-xs text-blue-400 hover:text-blue-300 font-semibold">
              Limpiar filtros
            </button>
          )}
        </div>
      )}

      {/* Records List + Detail Panel */}
      <div className={`flex gap-4 ${selected ? "items-start" : ""}`}>
        {/* List */}
        <div className={`space-y-3 transition-all ${selected ? "flex-1 min-w-0" : "w-full"}`}>
          {loading ? (
            <div className="text-center py-12">
              <RefreshCw size={24} className="animate-spin mx-auto text-gray-400 mb-2" />
              <p className="text-sm text-gray-400">Cargando registros...</p>
            </div>
          ) : registros.length === 0 ? (
            <div className="text-center py-12 bg-white/80 dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054]">
              <DollarSign size={32} className="mx-auto text-gray-300 dark:text-slate-600 mb-3" />
              <p className="text-sm text-gray-500 dark:text-slate-400 font-medium">
                No hay registros financieros
              </p>
              <p className="text-xs text-gray-400 dark:text-slate-500 mt-1">
                Crea tu primer registro con el boton "Nuevo Registro"
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <p className="text-xs text-gray-400 dark:text-slate-500 font-medium">
                  {total} registro{total !== 1 ? "s" : ""} encontrado{total !== 1 ? "s" : ""}
                  {selected && (
                    <span className="ml-2 text-blue-400">— Selecciona un registro para ver detalles</span>
                  )}
                </p>
              </div>
              {registros.map((r) => (
                <div
                  key={r.id}
                  className={`relative cursor-pointer transition-all rounded-2xl ${
                    selected?.id === r.id
                      ? "ring-2 ring-blue-500/50 ring-offset-1 ring-offset-transparent"
                      : ""
                  }`}
                  onClick={() => handleSelect(r)}
                >
                  <RegistroCard
                    registro={r}
                    onEdit={handleEdit}
                    onDelete={handleDelete}
                  />
                  {/* Inline comprobante upload */}
                  {!r.comprobante_url && r.estado !== "anulado" && (
                    <label
                      className="absolute bottom-2 right-2 flex items-center gap-1 px-2 py-1 rounded-md bg-gray-100 dark:bg-[#0f1a2e] border border-gray-200 dark:border-[#1e3054] text-[10px] text-gray-400 hover:text-blue-400 cursor-pointer transition-colors"
                      title="Adjuntar comprobante"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Upload size={10} />
                      <span>Comprobante</span>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleUploadComprobante(r.id, file);
                        }}
                      />
                    </label>
                  )}
                </div>
              ))}
            </>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                onClick={() => setPage(Math.max(1, page - 1))}
                disabled={page <= 1}
                className="p-2 rounded-lg border border-gray-200 dark:border-[#1e3054] text-gray-400 hover:text-white disabled:opacity-30 transition-colors"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="text-sm text-gray-500 dark:text-slate-400 font-medium">
                Pagina {page} de {totalPages}
              </span>
              <button
                onClick={() => setPage(Math.min(totalPages, page + 1))}
                disabled={page >= totalPages}
                className="p-2 rounded-lg border border-gray-200 dark:border-[#1e3054] text-gray-400 hover:text-white disabled:opacity-30 transition-colors"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>

        {/* Detail Panel */}
        {selected && (
          <div className="w-[420px] shrink-0 hidden lg:block">
            <RegistroDetailPanel
              registro={selected}
              onClose={() => setSelected(null)}
              onEdit={handleEdit}
              onDelete={handleDelete}
            />
          </div>
        )}
      </div>

      {/* Detail Panel Mobile - overlay */}
      {selected && (
        <div className="lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl">
            <RegistroDetailPanel
              registro={selected}
              onClose={() => setSelected(null)}
              onEdit={handleEdit}
              onDelete={handleDelete}
            />
          </div>
        </div>
      )}

      {/* Modal Form */}
      <RegistroForm
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditing(null); }}
        onSubmit={editing ? handleUpdate : handleCreate}
        initial={editing}
      />
    </div>
  );
}
