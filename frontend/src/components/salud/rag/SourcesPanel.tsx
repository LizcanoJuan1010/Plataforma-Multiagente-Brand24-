"use client";

import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Globe,
  Plus,
  Trash2,
  RefreshCw,
  Loader2,
  Link,
  Clock,
  FileText,
  X,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
} from "lucide-react";
import type { RAGSource } from "@/lib/salud/rag-types";
import { RAG_CATEGORIAS, RAG_AGENTES, FRECUENCIAS_SYNC } from "@/lib/salud/rag-types";
import { fetchSources, addSource, deleteSource, syncSource, scrapeURL } from "@/lib/salud/rag-api";

function formatDate(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString("es-CO", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return dateStr;
  }
}

function getEstadoColor(estado: string) {
  switch (estado) {
    case "activo":
      return "bg-emerald-500/20 text-emerald-400 border-emerald-500/30";
    case "error":
      return "bg-rose-500/20 text-rose-400 border-rose-500/30";
    case "sincronizando":
      return "bg-blue-500/20 text-blue-400 border-blue-500/30";
    case "inactivo":
      return "bg-slate-500/20 text-slate-400 border-slate-500/30";
    default:
      return "bg-slate-500/20 text-slate-400 border-slate-500/30";
  }
}

export default function SourcesPanel() {
  const [sources, setSources] = useState<RAGSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [showScrapeInput, setShowScrapeInput] = useState(false);
  const [scrapeUrl, setScrapeUrl] = useState("");
  const [scrapeCategoria, setScrapeCategoria] = useState("general");
  const [scrapeAgentes, setScrapeAgentes] = useState<Set<string>>(new Set(["todos"]));
  const [scraping, setScraping] = useState(false);
  const [scrapeSuccess, setScrapeSuccess] = useState(false);
  const [syncingIds, setSyncingIds] = useState<Set<string>>(new Set());

  const loadSources = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchSources();
      setSources(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar fuentes");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSources();
  }, [loadSources]);

  const handleDeleteSource = async (id: string) => {
    if (!confirm("¿Eliminar esta fuente externa?")) return;
    try {
      await deleteSource(id);
      loadSources();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error al eliminar");
    }
  };

  const handleSyncSource = async (id: string) => {
    setSyncingIds((prev) => new Set(prev).add(id));
    try {
      await syncSource(id);
      loadSources();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error al sincronizar");
    } finally {
      setSyncingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const handleScrape = async () => {
    if (!scrapeUrl.trim()) return;
    setScraping(true);
    setScrapeSuccess(false);
    try {
      await scrapeURL(scrapeUrl.trim(), scrapeCategoria, Array.from(scrapeAgentes));
      setScrapeSuccess(true);
      setScrapeUrl("");
      setTimeout(() => {
        setScrapeSuccess(false);
        setShowScrapeInput(false);
      }, 2000);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error al procesar URL");
    } finally {
      setScraping(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Action bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg text-white text-sm font-semibold transition-colors"
        >
          <Plus size={16} />
          Agregar Fuente
        </button>
        <button
          onClick={() => setShowScrapeInput(!showScrapeInput)}
          className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold border border-slate-700 text-slate-300 hover:bg-slate-800 hover:border-slate-600 transition-colors"
        >
          <Link size={16} />
          Agregar desde URL
        </button>
      </div>

      {/* Quick scrape input */}
      {showScrapeInput && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3"
        >
          <p className="text-xs font-semibold text-slate-400">Procesar pagina web con IA</p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={scrapeUrl}
              onChange={(e) => setScrapeUrl(e.target.value)}
              placeholder="https://ejemplo.com/articulo"
              className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
            />
            <select
              value={scrapeCategoria}
              onChange={(e) => setScrapeCategoria(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500 transition-colors appearance-none"
            >
              {RAG_CATEGORIAS.map((cat) => (
                <option key={cat.codigo} value={cat.codigo}>{cat.nombre}</option>
              ))}
            </select>
            <button
              onClick={handleScrape}
              disabled={scraping || !scrapeUrl.trim()}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 rounded-lg text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            >
              {scraping ? (
                <Loader2 size={14} className="animate-spin" />
              ) : scrapeSuccess ? (
                <CheckCircle2 size={14} />
              ) : (
                <ExternalLink size={14} />
              )}
              {scraping ? "Procesando..." : scrapeSuccess ? "Listo" : "Procesar"}
            </button>
          </div>
          {/* Agent selector for scrape */}
          <div>
            <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Agentes asignados</p>
            <div className="flex flex-wrap gap-1.5">
              {RAG_AGENTES.map((agente) => {
                const isSelected = scrapeAgentes.has(agente.codigo);
                const isTodos = agente.codigo === "todos";
                return (
                  <button
                    key={agente.codigo}
                    type="button"
                    onClick={() => {
                      setScrapeAgentes((prev) => {
                        const next = new Set(prev);
                        if (isTodos) {
                          if (isSelected) { next.delete("todos"); } else { next.clear(); next.add("todos"); }
                        } else {
                          next.delete("todos");
                          if (isSelected) { next.delete(agente.codigo); } else { next.add(agente.codigo); }
                          if (next.size === 0) next.add("todos");
                        }
                        return next;
                      });
                    }}
                    className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-1 rounded-lg border transition-all ${
                      isSelected
                        ? "border-opacity-60"
                        : "bg-slate-950 text-slate-400 border-slate-700 hover:border-slate-600"
                    }`}
                    style={
                      isSelected
                        ? { backgroundColor: agente.color + "20", borderColor: agente.color + "50", color: agente.color }
                        : undefined
                    }
                  >
                    <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: agente.color }} />
                    {agente.nombre}
                  </button>
                );
              })}
            </div>
          </div>
        </motion.div>
      )}

      {/* Sources list */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 size={24} className="animate-spin text-blue-400" />
        </div>
      ) : error ? (
        <div className="text-center py-12">
          <p className="text-rose-400 text-sm mb-3">{error}</p>
          <button
            onClick={loadSources}
            className="text-sm text-blue-400 hover:text-blue-300 font-semibold"
          >
            Reintentar
          </button>
        </div>
      ) : sources.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 border border-dashed border-slate-700 rounded-2xl">
          <Globe className="w-12 h-12 text-slate-600 mb-4" />
          <p className="text-slate-500 text-sm font-medium mb-1">
            No hay fuentes externas configuradas
          </p>
          <p className="text-slate-600 text-xs mb-4">
            Conecta fuentes web para sincronizar contenido automaticamente.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {sources.map((source) => {
            const catInfo = RAG_CATEGORIAS.find((c) => c.codigo === source.categoria);
            const isSyncing = syncingIds.has(source.id);
            return (
              <div
                key={source.id}
                className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 hover:border-slate-700 transition-colors"
              >
                <div className="flex items-start gap-3">
                  <div className="shrink-0 w-10 h-10 rounded-lg bg-purple-500/10 flex items-center justify-center">
                    <Globe size={20} className="text-purple-400" />
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-100 truncate">{source.nombre}</h3>
                        <a
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-blue-400 hover:text-blue-300 truncate block"
                        >
                          {source.url}
                        </a>
                      </div>
                      <span className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${getEstadoColor(source.estado)}`}>
                        {source.estado}
                      </span>
                    </div>

                    {/* Info chips */}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      {catInfo && (
                        <span
                          className="inline-flex items-center text-[10px] font-medium px-2 py-0.5 rounded-full border"
                          style={{ color: catInfo.color, borderColor: catInfo.color + "40", backgroundColor: catInfo.color + "15" }}
                        >
                          {catInfo.nombre}
                        </span>
                      )}
                      <span className="flex items-center gap-1">
                        <Clock size={11} />
                        {FRECUENCIAS_SYNC.find((f) => f.value === source.frecuencia_sync)?.label || source.frecuencia_sync}
                      </span>
                      <span className="flex items-center gap-1">
                        <FileText size={11} />
                        {source.documentos_generados} doc{source.documentos_generados !== 1 ? "s" : ""}
                      </span>
                      {source.ultima_sincronizacion && (
                        <span className="text-[10px] text-slate-600">
                          Sync: {formatDate(source.ultima_sincronizacion)}
                        </span>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        onClick={() => handleSyncSource(source.id)}
                        disabled={isSyncing}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-400 hover:bg-blue-500/10 border border-transparent hover:border-blue-500/30 transition-all disabled:opacity-50"
                      >
                        {isSyncing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                        Sincronizar
                      </button>
                      <button
                        onClick={() => handleDeleteSource(source.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/30 transition-all"
                      >
                        <Trash2 size={13} />
                        Eliminar
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Source Modal */}
      {showAddModal && (
        <AddSourceModal
          onClose={() => setShowAddModal(false)}
          onAdded={() => {
            setShowAddModal(false);
            loadSources();
          }}
        />
      )}
    </div>
  );
}

// ------ Add Source Modal ------

function AddSourceModal({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const [nombre, setNombre] = useState("");
  const [url, setUrl] = useState("");
  const [categoria, setCategoria] = useState("general");
  const [frecuencia, setFrecuencia] = useState("manual");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async () => {
    if (!nombre.trim() || !url.trim()) {
      setError("Nombre y URL son obligatorios.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await addSource({
        nombre: nombre.trim(),
        url: url.trim(),
        categoria,
        frecuencia_sync: frecuencia,
      });
      onAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al agregar fuente.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      >
        <motion.div
          className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-md max-sm:max-h-full max-sm:h-full max-sm:rounded-none max-sm:border-0"
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between p-5 border-b border-slate-800">
            <h2 className="text-lg font-bold text-slate-100">Agregar Fuente Externa</h2>
            <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors">
              <X size={18} />
            </button>
          </div>

          <div className="p-5 space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-400 mb-1.5 block">Nombre *</label>
              <input
                type="text"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Nombre descriptivo"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-400 mb-1.5 block">URL *</label>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://ejemplo.com/recurso"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-400 mb-1.5 block">Categoria</label>
              <select
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500 transition-colors appearance-none"
              >
                {RAG_CATEGORIAS.map((cat) => (
                  <option key={cat.codigo} value={cat.codigo}>{cat.nombre}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-400 mb-1.5 block">Frecuencia de Sincronizacion</label>
              <select
                value={frecuencia}
                onChange={(e) => setFrecuencia(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500 transition-colors appearance-none"
              >
                {FRECUENCIAS_SYNC.map((f) => (
                  <option key={f.value} value={f.value}>{f.label}</option>
                ))}
              </select>
            </div>

            {error && (
              <div className="flex items-center gap-2 text-rose-400 text-sm">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={onClose}
                disabled={saving}
                className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                onClick={handleSubmit}
                disabled={saving}
                className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 rounded-lg text-white text-sm font-semibold transition-colors disabled:opacity-50"
              >
                {saving ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
                Agregar
              </button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
