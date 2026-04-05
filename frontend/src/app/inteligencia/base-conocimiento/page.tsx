"use client";

import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  Upload,
  BookOpen,
  Bot,
  FileText,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Database,
  Globe,
  Settings,
} from "lucide-react";
import type { RAGDocument, RAGStats, AgenteIA } from "@/lib/salud/rag-types";
import { RAG_CATEGORIAS, RAG_AGENTES } from "@/lib/salud/rag-types";
import { fetchDocuments, deleteDocument, fetchRAGStats } from "@/lib/salud/rag-api";
import DocumentCard from "@/components/salud/rag/DocumentCard";
import DocumentUploadModal from "@/components/salud/rag/DocumentUploadModal";
import DocumentDetailModal from "@/components/salud/rag/DocumentDetailModal";
import RAGQueryPanel from "@/components/salud/rag/RAGQueryPanel";
import KnowledgeBaseStats from "@/components/salud/rag/KnowledgeBaseStats";
import SourcesPanel from "@/components/salud/rag/SourcesPanel";
import ChatConfigPanel from "@/components/inteligencia/ChatConfigPanel";

type TabKey = "documentos" | "consultar" | "fuentes" | "config";

export default function BaseConocimientoPage() {
  const [tab, setTab] = useState<TabKey>("documentos");
  const [showUpload, setShowUpload] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<RAGDocument | null>(null);

  // Documents state
  const [documents, setDocuments] = useState<RAGDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [agenteFilter, setAgenteFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  // Stats state
  const [stats, setStats] = useState<RAGStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetchDocuments({
        categoria: catFilter || undefined,
        search: search || undefined,
        agente: agenteFilter || undefined,
        page,
      });
      setDocuments(res.items);
      setTotalPages(res.total_pages);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar documentos");
      setDocuments([]);
    } finally {
      setLoading(false);
    }
  }, [search, catFilter, agenteFilter, page]);

  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    try {
      const s = await fetchRAGStats();
      setStats(s);
    } catch {
      // Stats are non-critical
      setStats(null);
    } finally {
      setStatsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useEffect(() => {
    setPage(1);
  }, [search, catFilter, agenteFilter]);

  const handleDelete = async (id: string) => {
    if (!confirm("¿Estas seguro de eliminar este documento? Se eliminaran todos sus chunks.")) {
      return;
    }
    try {
      await deleteDocument(id);
      loadDocuments();
      loadStats();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error al eliminar");
    }
  };

  const handleUploaded = () => {
    loadDocuments();
    loadStats();
  };

  const handleDocUpdated = () => {
    loadDocuments();
    loadStats();
  };

  const tabs: { key: TabKey; label: string; icon: React.ElementType }[] = [
    { key: "documentos", label: "Documentos", icon: BookOpen },
    { key: "consultar", label: "Consultar IA", icon: Bot },
    { key: "fuentes", label: "Fuentes", icon: Globe },
    { key: "config", label: "Config Chat", icon: Settings },
  ];

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-indigo-400 to-purple-400">
            Base de Conocimiento IA
          </h1>
          <p className="text-slate-400 mt-1 text-sm">
            Sistema RAG universal para todos los agentes de IA
            {total > 0 && (
              <span className="text-slate-500">
                {" "}
                &middot; {total} documento{total !== 1 ? "s" : ""}
              </span>
            )}
          </p>
        </div>
        <button
          onClick={() => setShowUpload(true)}
          className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-white text-sm font-semibold transition-colors shrink-0"
        >
          <Upload size={18} />
          Subir Documento
        </button>
      </div>

      {/* Main layout */}
      <div className="flex flex-col lg:flex-row gap-6">
        {/* Left sidebar — Stats */}
        <div className="lg:w-72 shrink-0">
          {statsLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 size={24} className="animate-spin text-indigo-400" />
            </div>
          ) : stats ? (
            <KnowledgeBaseStats stats={stats} />
          ) : (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6 text-center">
              <Database size={24} className="mx-auto text-slate-600 mb-2" />
              <p className="text-xs text-slate-500">No hay estadisticas disponibles</p>
            </div>
          )}
        </div>

        {/* Right content area */}
        <div className="flex-1 min-w-0 space-y-4">
          {/* Tabs — scrollable on mobile */}
          <div className="flex items-center gap-1 border-b border-slate-800 pb-0 overflow-x-auto">
            {tabs.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-all -mb-px whitespace-nowrap shrink-0 ${
                  tab === key
                    ? "text-indigo-400 border-indigo-400"
                    : "text-slate-500 border-transparent hover:text-slate-300 hover:border-slate-700"
                }`}
              >
                <Icon size={16} />
                {label}
              </button>
            ))}
          </div>

          {/* Tab content */}
          {tab === "documentos" ? (
            <div className="space-y-4">
              {/* Filters */}
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search
                    size={16}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                  />
                  <input
                    type="text"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
                    placeholder="Buscar por titulo o contenido..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              </div>

              {/* Agent filter chips */}
              <div>
                <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-2">Agente</p>
                <div className="flex flex-wrap gap-2 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:pb-2">
                  <button
                    onClick={() => setAgenteFilter("")}
                    className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition-all shrink-0 ${
                      agenteFilter === ""
                        ? "bg-indigo-600 text-white border-indigo-500"
                        : "bg-slate-950 text-slate-400 border-slate-700 hover:border-slate-600 hover:text-slate-300"
                    }`}
                  >
                    Todos
                  </button>
                  {RAG_AGENTES.filter((a) => a.codigo !== "todos").map((agente) => (
                    <button
                      key={agente.codigo}
                      onClick={() => setAgenteFilter(agente.codigo)}
                      className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition-all shrink-0 flex items-center gap-1.5 ${
                        agenteFilter === agente.codigo
                          ? "text-white border-opacity-60"
                          : "bg-slate-950 text-slate-400 border-slate-700 hover:border-slate-600 hover:text-slate-300"
                      }`}
                      style={
                        agenteFilter === agente.codigo
                          ? { backgroundColor: agente.color + "30", borderColor: agente.color + "60", color: agente.color }
                          : undefined
                      }
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: agente.color }}
                      />
                      {agente.nombre}
                    </button>
                  ))}
                </div>
              </div>

              {/* Category filter chips — scrollable on mobile */}
              <div>
                <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-2">Categoria</p>
                <div className="flex flex-wrap gap-2 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:pb-2">
                  <button
                    onClick={() => setCatFilter("")}
                    className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition-all shrink-0 ${
                      catFilter === ""
                        ? "bg-indigo-600 text-white border-indigo-500"
                        : "bg-slate-950 text-slate-400 border-slate-700 hover:border-slate-600 hover:text-slate-300"
                    }`}
                  >
                    Todos
                  </button>
                  {RAG_CATEGORIAS.map((cat) => (
                    <button
                      key={cat.codigo}
                      onClick={() => setCatFilter(cat.codigo)}
                      className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition-all shrink-0 ${
                        catFilter === cat.codigo
                          ? "text-white border-opacity-60"
                          : "bg-slate-950 text-slate-400 border-slate-700 hover:border-slate-600 hover:text-slate-300"
                      }`}
                      style={
                        catFilter === cat.codigo
                          ? { backgroundColor: cat.color + "30", borderColor: cat.color + "60", color: cat.color }
                          : undefined
                      }
                    >
                      {cat.nombre}
                    </button>
                  ))}
                </div>
              </div>

              {/* Document grid */}
              {loading ? (
                <div className="flex items-center justify-center py-20">
                  <Loader2 size={32} className="animate-spin text-indigo-400" />
                </div>
              ) : error ? (
                <div className="text-center py-16">
                  <p className="text-rose-400 text-sm mb-3">{error}</p>
                  <button
                    onClick={loadDocuments}
                    className="text-sm text-indigo-400 hover:text-indigo-300 font-semibold"
                  >
                    Reintentar
                  </button>
                </div>
              ) : documents.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 border border-dashed border-slate-700 rounded-2xl">
                  <FileText className="w-12 h-12 text-slate-600 mb-4" />
                  <p className="text-slate-500 text-sm font-medium mb-1">
                    No se encontraron documentos
                  </p>
                  <p className="text-slate-600 text-xs mb-4">
                    {search || catFilter || agenteFilter
                      ? "Intenta con otros filtros de busqueda."
                      : "Comienza subiendo el primer documento a la base de conocimiento."}
                  </p>
                  {!search && !catFilter && !agenteFilter && (
                    <button
                      onClick={() => setShowUpload(true)}
                      className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-white text-sm font-semibold transition-colors"
                    >
                      <Upload size={16} />
                      Subir Documento
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={`${page}-${search}-${catFilter}-${agenteFilter}`}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.2 }}
                      className="grid grid-cols-1 md:grid-cols-2 gap-4"
                    >
                      {documents.map((doc) => (
                        <DocumentCard
                          key={doc.id}
                          document={doc}
                          onDelete={handleDelete}
                          onSelect={setSelectedDoc}
                          onUpdated={handleDocUpdated}
                        />
                      ))}
                    </motion.div>
                  </AnimatePresence>

                  {/* Pagination */}
                  {totalPages > 1 && (
                    <div className="flex items-center justify-center gap-2 pt-4">
                      <button
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        disabled={page === 1}
                        className="p-2 rounded-lg border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                      >
                        <ChevronLeft size={16} />
                      </button>
                      <div className="flex items-center gap-1">
                        {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
                          let pageNum: number;
                          if (totalPages <= 7) {
                            pageNum = i + 1;
                          } else if (page <= 4) {
                            pageNum = i + 1;
                          } else if (page >= totalPages - 3) {
                            pageNum = totalPages - 6 + i;
                          } else {
                            pageNum = page - 3 + i;
                          }
                          return (
                            <button
                              key={pageNum}
                              onClick={() => setPage(pageNum)}
                              className={`w-8 h-8 rounded-lg text-xs font-semibold transition-colors ${
                                page === pageNum
                                  ? "bg-indigo-600 text-white"
                                  : "text-slate-400 hover:text-white hover:bg-slate-800"
                              }`}
                            >
                              {pageNum}
                            </button>
                          );
                        })}
                      </div>
                      <button
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        disabled={page === totalPages}
                        className="p-2 rounded-lg border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                      >
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : tab === "consultar" ? (
            <RAGQueryPanel />
          ) : tab === "fuentes" ? (
            <SourcesPanel />
          ) : (
            /* Config Chat tab */
            <ChatConfigPanel />
          )}
        </div>
      </div>

      {/* Upload modal */}
      {showUpload && (
        <DocumentUploadModal
          onClose={() => setShowUpload(false)}
          onUploaded={handleUploaded}
        />
      )}

      {/* Document detail modal */}
      {selectedDoc && (
        <DocumentDetailModal
          document={selectedDoc}
          onClose={() => setSelectedDoc(null)}
          onDelete={(id) => {
            handleDelete(id);
            setSelectedDoc(null);
          }}
          onUpdated={handleDocUpdated}
        />
      )}
    </div>
  );
}
