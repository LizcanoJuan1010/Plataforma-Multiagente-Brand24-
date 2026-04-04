"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  Loader2,
  AlertTriangle,
  Bot,
  TestTubes,
  Scan,
  HeartPulse,
  Brain,
  Eye,
  Ear,
  Microscope,
  ScanLine,
  Dna,
  FileText,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import type { ExamTimelineItem } from "@/lib/salud/exam-types";
import { fetchPatientExamTimeline } from "@/lib/salud/exam-api";
import { EXAM_ESTADOS, CATEGORIA_ICONS } from "@/lib/salud/exam-constants";

interface ExamTimelineProps {
  pacienteId: string;
}

const ICON_MAP: Record<string, React.ElementType> = {
  TestTubes,
  Scan,
  HeartPulse,
  Brain,
  Eye,
  Ear,
  Microscope,
  ScanLine,
  Dna,
  FileText,
};

function formatDate(dateStr: string): string {
  if (!dateStr) return "---";
  try {
    return new Date(dateStr).toLocaleDateString("es-CO", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch {
    return dateStr;
  }
}

function getMonthYearKey(dateStr: string): string {
  if (!dateStr) return "Sin fecha";
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString("es-CO", { year: "numeric", month: "long" });
  } catch {
    return "Sin fecha";
  }
}

interface MonthGroup {
  key: string;
  label: string;
  items: ExamTimelineItem[];
}

export default function ExamTimeline({ pacienteId }: ExamTimelineProps) {
  const router = useRouter();
  const [items, setItems] = useState<ExamTimelineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());

  const loadTimeline = useCallback(async () => {
    if (!pacienteId) return;
    setLoading(true);
    setError("");
    try {
      const data = await fetchPatientExamTimeline(pacienteId);
      setItems(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar timeline");
    } finally {
      setLoading(false);
    }
  }, [pacienteId]);

  useEffect(() => {
    loadTimeline();
  }, [loadTimeline]);

  const groups = useMemo<MonthGroup[]>(() => {
    const sorted = [...items].sort(
      (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
    );
    const groupMap = new Map<string, ExamTimelineItem[]>();
    for (const item of sorted) {
      const key = getMonthYearKey(item.fecha);
      if (!groupMap.has(key)) groupMap.set(key, []);
      groupMap.get(key)!.push(item);
    }
    return Array.from(groupMap.entries()).map(([key, groupItems]) => ({
      key,
      label: key.charAt(0).toUpperCase() + key.slice(1),
      items: groupItems,
    }));
  }, [items]);

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 size={24} className="animate-spin text-blue-400" />
        <span className="text-sm text-slate-400 ml-3">Cargando timeline...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-center">
        <AlertTriangle size={24} className="text-rose-400 mx-auto mb-2" />
        <p className="text-sm text-rose-400">{error}</p>
        <button
          type="button"
          onClick={loadTimeline}
          className="mt-3 px-4 py-2 rounded-lg bg-slate-800 text-sm text-slate-300 hover:bg-slate-700 transition-colors"
        >
          Reintentar
        </button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-10 text-center">
        <FileText size={32} className="text-slate-600 mx-auto mb-3" />
        <p className="text-sm text-slate-400 font-medium">
          No hay examenes en el timeline
        </p>
        <p className="text-xs text-slate-500 mt-1">
          Los examenes apareceran aqui una vez se registren
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {groups.map((group) => {
        const isCollapsed = collapsedGroups.has(group.key);
        return (
          <div key={group.key}>
            {/* Month header */}
            <button
              type="button"
              onClick={() => toggleGroup(group.key)}
              className="flex items-center gap-2 mb-3 group"
            >
              {isCollapsed ? (
                <ChevronRight size={14} className="text-slate-500" />
              ) : (
                <ChevronDown size={14} className="text-slate-500" />
              )}
              <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider group-hover:text-slate-200 transition-colors">
                {group.label}
              </h3>
              <span className="text-[10px] text-slate-600">
                ({group.items.length})
              </span>
            </button>

            <AnimatePresence>
              {!isCollapsed && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2 }}
                  className="relative pl-6"
                >
                  {/* Vertical line */}
                  <div className="absolute left-2 top-0 bottom-0 w-px bg-slate-800" />

                  <div className="space-y-3">
                    {group.items.map((item, idx) => {
                      const catCfg =
                        CATEGORIA_ICONS[item.categoria] ?? CATEGORIA_ICONS.otro;
                      const CatIcon = ICON_MAP[catCfg.icon] ?? FileText;
                      const estadoCfg =
                        EXAM_ESTADOS[item.estado] ?? EXAM_ESTADOS.borrador;

                      return (
                        <motion.div
                          key={item.id}
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: idx * 0.05 }}
                          className="relative"
                        >
                          {/* Timeline dot */}
                          <div
                            className={`absolute -left-[18px] top-3 w-3 h-3 rounded-full border-2 border-slate-900 ${
                              item.tiene_alertas ? "bg-orange-400" : catCfg.color.replace("text-", "bg-")
                            }`}
                          />

                          {/* Card */}
                          <button
                            type="button"
                            onClick={() => router.push(`/salud/examenes/${item.id}`)}
                            className="w-full text-left rounded-xl border border-slate-800 bg-slate-900/50 p-4 hover:border-slate-700 hover:bg-slate-900/80 transition-all group"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-start gap-3 min-w-0">
                                <div
                                  className={`shrink-0 w-9 h-9 rounded-lg flex items-center justify-center ${catCfg.bg}`}
                                >
                                  <CatIcon size={18} className={catCfg.color} />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-slate-200 group-hover:text-blue-400 transition-colors truncate">
                                    {item.titulo}
                                  </p>
                                  <p className="text-[10px] text-slate-500 mt-0.5">
                                    {formatDate(item.fecha)}
                                    {item.institucion ? ` \u00b7 ${item.institucion}` : ""}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {item.procesado_por_ia && (
                                  <span title="Procesado por IA"><Bot size={14} className="text-purple-400" /></span>
                                )}
                                <span
                                  className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${estadoCfg.bg} ${estadoCfg.text}`}
                                >
                                  {estadoCfg.label}
                                </span>
                              </div>
                            </div>

                            {/* Badges row */}
                            <div className="flex items-center gap-2 mt-2 pl-12">
                              {item.resultados_count > 0 && (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
                                  {item.resultados_count} resultado{item.resultados_count !== 1 ? "s" : ""}
                                </span>
                              )}
                              {item.alertas_count > 0 && (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-400 font-semibold">
                                  {item.alertas_count} alerta{item.alertas_count !== 1 ? "s" : ""}
                                </span>
                              )}
                            </div>
                          </button>
                        </motion.div>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
