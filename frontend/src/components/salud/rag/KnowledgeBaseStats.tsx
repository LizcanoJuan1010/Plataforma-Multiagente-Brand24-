"use client";

import {
  FileText,
  Layers,
  Type,
  FolderOpen,
  Globe,
  Clock,
} from "lucide-react";
import type { RAGStats } from "@/lib/salud/rag-types";
import { RAG_CATEGORIAS } from "@/lib/salud/rag-types";

interface KnowledgeBaseStatsProps {
  stats: RAGStats;
  onSelectDocument?: (id: string) => void;
}

function StatCard({
  icon: Icon,
  label,
  value,
  color,
}: {
  icon: React.ElementType;
  label: string;
  value: string | number;
  color: string;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
      <div className="flex items-center gap-3">
        <div
          className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
          style={{ backgroundColor: color + "20" }}
        >
          <Icon size={18} style={{ color }} />
        </div>
        <div className="min-w-0">
          <p className="text-lg font-bold text-slate-100">{typeof value === "number" ? value.toLocaleString() : value}</p>
          <p className="text-[11px] text-slate-500 font-medium">{label}</p>
        </div>
      </div>
    </div>
  );
}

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

export default function KnowledgeBaseStats({ stats, onSelectDocument }: KnowledgeBaseStatsProps) {
  const maxCatCount = Math.max(...Object.values(stats.por_categoria), 1);

  return (
    <div className="space-y-4">
      {/* Summary cards — 2 columns on mobile, 1 on sidebar */}
      <div className="grid grid-cols-2 lg:grid-cols-1 gap-3">
        <StatCard
          icon={FileText}
          label="Documentos"
          value={stats.total_documentos}
          color="#3B82F6"
        />
        <StatCard
          icon={Layers}
          label="Chunks"
          value={stats.total_chunks}
          color="#8B5CF6"
        />
        <StatCard
          icon={Type}
          label="Caracteres"
          value={stats.total_caracteres.toLocaleString()}
          color="#06B6D4"
        />
        {stats.total_fuentes_externas !== undefined && (
          <StatCard
            icon={Globe}
            label="Fuentes Externas"
            value={stats.total_fuentes_externas}
            color="#A855F7"
          />
        )}
      </div>

      {/* Last update */}
      {stats.ultima_actualizacion && (
        <div className="flex items-center gap-2 text-[10px] text-slate-500 px-1">
          <Clock size={11} />
          <span>Actualizado: {formatDate(stats.ultima_actualizacion)}</span>
        </div>
      )}

      {/* Category breakdown */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
        <div className="flex items-center gap-2 mb-3">
          <FolderOpen size={14} className="text-slate-500" />
          <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Por Categoria
          </h3>
        </div>
        <div className="space-y-2.5">
          {RAG_CATEGORIAS.map((cat) => {
            const count = stats.por_categoria[cat.codigo] ?? 0;
            const pct = maxCatCount > 0 ? (count / maxCatCount) * 100 : 0;
            return (
              <div key={cat.codigo} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">{cat.nombre}</span>
                  <span className="text-slate-500 font-medium">{count}</span>
                </div>
                <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: cat.color,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Status breakdown */}
      {Object.keys(stats.por_estado).length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
          <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
            Por Estado
          </h3>
          <div className="flex flex-wrap gap-2">
            {Object.entries(stats.por_estado).map(([estado, count]) => {
              const color =
                estado === "procesado"
                  ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30"
                  : estado === "pendiente_ocr"
                  ? "bg-yellow-500/20 text-yellow-400 border-yellow-500/30"
                  : estado === "error"
                  ? "bg-rose-500/20 text-rose-400 border-rose-500/30"
                  : "bg-slate-500/20 text-slate-400 border-slate-500/30";
              return (
                <span
                  key={estado}
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-lg border ${color}`}
                >
                  {estado.replace(/_/g, " ")}
                  <span className="font-bold">{count}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Recent documents */}
      {stats.documentos_recientes && stats.documentos_recientes.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
          <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
            Recientes
          </h3>
          <div className="space-y-2">
            {stats.documentos_recientes.map((doc) => {
              const cat = RAG_CATEGORIAS.find((c) => c.codigo === doc.categoria);
              return (
                <button
                  key={doc.id}
                  onClick={() => onSelectDocument?.(doc.id)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left hover:bg-slate-800/50 transition-colors"
                >
                  <div
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: cat?.color ?? "#6B7280" }}
                  />
                  <span className="text-xs text-slate-300 truncate flex-1">{doc.titulo}</span>
                  <span className="text-[10px] text-slate-600 shrink-0">
                    {formatDate(doc.creado_en).split(",")[0]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
