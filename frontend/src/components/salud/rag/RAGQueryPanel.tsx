"use client";

import { useState, useRef, useEffect } from "react";
import {
  Send,
  Loader2,
  Bot,
  User,
  ChevronDown,
  ChevronUp,
  FileText,
  Sparkles,
  MessageSquareText,
  ExternalLink,
  Copy,
  Check,
} from "lucide-react";
import type { RAGQueryResult, RAGQuerySource } from "@/lib/salud/rag-types";
import { RAG_CATEGORIAS } from "@/lib/salud/rag-types";
import { queryRAG } from "@/lib/salud/rag-api";

interface HistoryEntry {
  pregunta: string;
  result: RAGQueryResult;
}

const SUGGESTED_QUESTIONS = [
  "¿Cual es el protocolo para manejo de hipertension?",
  "¿Que dice la guia sobre alergias a penicilina?",
  "¿Cuales son los efectos adversos del ibuprofeno?",
];

function SourceCard({ source }: { source: RAGQuerySource }) {
  const [expanded, setExpanded] = useState(false);

  const relevanceColor =
    source.relevance >= 0.8
      ? "text-emerald-400 bg-emerald-500/20"
      : source.relevance >= 0.5
      ? "text-yellow-400 bg-yellow-500/20"
      : "text-slate-400 bg-slate-500/20";

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/50 overflow-hidden">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center gap-3 p-3 text-left hover:bg-slate-800/50 transition-colors"
      >
        <FileText size={14} className="text-blue-400 shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-slate-200 truncate">
            {source.document_titulo}
          </p>
          <p className="text-[10px] text-slate-500">Chunk #{source.chunk_index}</p>
        </div>
        <span
          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${relevanceColor}`}
        >
          {(source.relevance * 100).toFixed(0)}%
        </span>
        {expanded ? (
          <ChevronUp size={14} className="text-slate-500" />
        ) : (
          <ChevronDown size={14} className="text-slate-500" />
        )}
      </button>
      {expanded && (
        <div className="px-3 pb-3 border-t border-slate-800">
          <p className="text-xs text-slate-400 leading-relaxed mt-2 whitespace-pre-wrap">
            {source.preview}
          </p>
        </div>
      )}
    </div>
  );
}

function renderMarkdown(text: string) {
  const lines = text.split("\n");
  return lines.map((line, i) => {
    if (line.match(/^[\s]*[-*]\s/)) {
      const content = line.replace(/^[\s]*[-*]\s/, "");
      return (
        <li key={i} className="ml-4 list-disc text-slate-300">
          <span dangerouslySetInnerHTML={{ __html: inlineMarkdown(content) }} />
        </li>
      );
    }
    if (line.match(/^[\s]*\d+\.\s/)) {
      const content = line.replace(/^[\s]*\d+\.\s/, "");
      return (
        <li key={i} className="ml-4 list-decimal text-slate-300">
          <span dangerouslySetInnerHTML={{ __html: inlineMarkdown(content) }} />
        </li>
      );
    }
    if (line.startsWith("### ")) {
      return (
        <h4 key={i} className="text-sm font-bold text-slate-100 mt-3 mb-1">
          {line.replace("### ", "")}
        </h4>
      );
    }
    if (line.startsWith("## ")) {
      return (
        <h3 key={i} className="text-base font-bold text-slate-100 mt-3 mb-1">
          {line.replace("## ", "")}
        </h3>
      );
    }
    if (line.trim() === "") {
      return <br key={i} />;
    }
    return (
      <p
        key={i}
        className="text-slate-300 leading-relaxed"
        dangerouslySetInnerHTML={{ __html: inlineMarkdown(line) }}
      />
    );
  });
}

function inlineMarkdown(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '<strong class="text-slate-100 font-semibold">$1</strong>')
    .replace(/\*(.+?)\*/g, '<em class="text-slate-200">$1</em>')
    .replace(/`(.+?)`/g, '<code class="bg-slate-800 px-1 py-0.5 rounded text-blue-300 text-xs">$1</code>');
}

interface RAGQueryPanelProps {
  onSendToAssistant?: (pregunta: string, respuesta: string) => void;
}

export default function RAGQueryPanel({ onSendToAssistant }: RAGQueryPanelProps) {
  const [pregunta, setPregunta] = useState("");
  const [categoria, setCategoria] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [history, loading]);

  const handleSubmit = async (question?: string) => {
    const q = (question || pregunta).trim();
    if (!q || loading) return;

    setPregunta("");
    setLoading(true);
    setError("");

    try {
      const result = await queryRAG(q, categoria || undefined);
      setHistory((prev) => [...prev, { pregunta: q, result }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al consultar.");
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleCopyResponse = (idx: number, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 2000);
  };

  const handleSendToAssistant = (entry: HistoryEntry) => {
    if (onSendToAssistant) {
      onSendToAssistant(entry.pregunta, entry.result.respuesta);
    }
  };

  return (
    <div className="flex flex-col h-[600px] max-sm:h-[calc(100vh-200px)] rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden">
      {/* Category filter bar */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-800 bg-slate-950/50 overflow-x-auto">
        <span className="text-xs font-semibold text-slate-500 shrink-0">Filtrar por:</span>
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <button
            onClick={() => setCategoria("")}
            className={`shrink-0 text-[10px] font-semibold px-2.5 py-1 rounded-full border transition-all ${
              categoria === ""
                ? "bg-blue-600 text-white border-blue-500"
                : "bg-slate-950 text-slate-400 border-slate-700 hover:border-slate-600"
            }`}
          >
            Todas
          </button>
          {RAG_CATEGORIAS.map((cat) => (
            <button
              key={cat.codigo}
              onClick={() => setCategoria(cat.codigo)}
              className={`shrink-0 text-[10px] font-semibold px-2.5 py-1 rounded-full border transition-all ${
                categoria === cat.codigo
                  ? "text-white border-opacity-60"
                  : "bg-slate-950 text-slate-400 border-slate-700 hover:border-slate-600"
              }`}
              style={
                categoria === cat.codigo
                  ? { backgroundColor: cat.color + "30", borderColor: cat.color + "60", color: cat.color }
                  : undefined
              }
            >
              {cat.nombre}
            </button>
          ))}
        </div>
      </div>

      {/* Messages area */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-6">
        {history.length === 0 && !loading ? (
          <div className="flex flex-col items-center justify-center h-full text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
              <Sparkles size={28} className="text-blue-400" />
            </div>
            <div>
              <p className="text-slate-200 font-semibold">Consulta la Base de Conocimiento</p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm">
                Haz preguntas sobre los documentos cargados. La IA buscara en la base de
                conocimiento y te dara respuestas con fuentes.
              </p>
            </div>
            <div className="space-y-2 w-full max-w-md">
              <p className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">
                Preguntas sugeridas
              </p>
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  onClick={() => handleSubmit(q)}
                  className="w-full text-left px-4 py-2.5 rounded-lg border border-slate-800 bg-slate-950/50 text-xs text-slate-400 hover:text-slate-200 hover:border-slate-700 hover:bg-slate-800/50 transition-all"
                >
                  <MessageSquareText size={12} className="inline mr-2 text-blue-400" />
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {history.map((entry, idx) => (
              <div key={idx} className="space-y-4">
                {/* User question */}
                <div className="flex items-start gap-3">
                  <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
                    <User size={14} className="text-white" />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm text-slate-100 font-medium">{entry.pregunta}</p>
                  </div>
                </div>

                {/* AI answer */}
                <div className="flex items-start gap-3">
                  <div className="w-7 h-7 rounded-lg bg-emerald-600 flex items-center justify-center shrink-0">
                    <Bot size={14} className="text-white" />
                  </div>
                  <div className="flex-1 space-y-3">
                    <div className="text-sm leading-relaxed">
                      {renderMarkdown(entry.result.respuesta)}
                    </div>

                    {/* Action buttons */}
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        onClick={() => handleCopyResponse(idx, entry.result.respuesta)}
                        className="flex items-center gap-1 text-[10px] text-slate-500 hover:text-slate-300 transition-colors px-2 py-1 rounded border border-transparent hover:border-slate-700"
                      >
                        {copiedIdx === idx ? <Check size={10} className="text-emerald-400" /> : <Copy size={10} />}
                        {copiedIdx === idx ? "Copiado" : "Copiar"}
                      </button>
                      {onSendToAssistant && (
                        <button
                          onClick={() => handleSendToAssistant(entry)}
                          className="flex items-center gap-1 text-[10px] text-blue-400 hover:text-blue-300 transition-colors px-2 py-1 rounded border border-transparent hover:border-blue-500/30"
                        >
                          <ExternalLink size={10} />
                          Enviar al Asistente
                        </button>
                      )}
                    </div>

                    {/* Sources */}
                    {entry.result.fuentes.length > 0 && (
                      <div className="space-y-2 mt-3">
                        <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                          Fuentes ({entry.result.total_chunks_encontrados} chunks encontrados)
                        </p>
                        <div className="space-y-1.5">
                          {entry.result.fuentes.map((src, sIdx) => (
                            <SourceCard key={sIdx} source={src} />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </>
        )}

        {/* Loading indicator */}
        {loading && (
          <div className="flex items-start gap-3">
            <div className="w-7 h-7 rounded-lg bg-emerald-600 flex items-center justify-center shrink-0">
              <Bot size={14} className="text-white" />
            </div>
            <div className="flex items-center gap-2 py-2">
              <Loader2 size={16} className="animate-spin text-blue-400" />
              <span className="text-xs text-slate-500">Buscando en la base de conocimiento...</span>
            </div>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="text-center py-4">
            <p className="text-rose-400 text-sm">{error}</p>
            <button
              onClick={() => setError("")}
              className="text-xs text-blue-400 hover:text-blue-300 mt-1"
            >
              Cerrar
            </button>
          </div>
        )}
      </div>

      {/* Input bar */}
      <div className="border-t border-slate-800 bg-slate-950/50 p-3">
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            value={pregunta}
            onChange={(e) => setPregunta(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Escribe tu pregunta..."
            disabled={loading}
            className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors disabled:opacity-50"
          />
          <button
            onClick={() => handleSubmit()}
            disabled={loading || !pregunta.trim()}
            className="p-2.5 bg-blue-600 hover:bg-blue-500 rounded-lg text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          >
            {loading ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <Send size={18} />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
