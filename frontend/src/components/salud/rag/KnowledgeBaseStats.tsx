"use client";

import {
  FileText,
  Layers,
  Type,
  FolderOpen,
} from "lucide-react";
import type { RAGStats } from "@/lib/salud/rag-types";
import { RAG_CATEGORIAS } from "@/lib/salud/rag-types";

interface KnowledgeBaseStatsProps {
  stats: RAGStats;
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
          className="w-9 h-9 rounded-lg flex items-center justify-center"
          style={{ backgroundColor: color + "20" }}
        >
          <Icon size={18} style={{ color }} />
        </div>
        <div>
          <p className="text-lg font-bold text-slate-100">{typeof value === "number" ? value.toLocaleString() : value}</p>
          <p className="text-[11px] text-slate-500 font-medium">{label}</p>
        </div>
      </div>
    </div>
  );
}

export default function KnowledgeBaseStats({ stats }: KnowledgeBaseStatsProps) {
  // Build category bars
  const maxCatCount = Math.max(...Object.values(stats.por_categoria), 1);

  return (
    <div className="space-y-4">
      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
      </div>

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
    </div>
  );
}
