"use client";

/**
 * Background ingestion queue for medical exams.
 *
 * Both individual and mass uploads enqueue items here so the user can
 * close the modal and keep working while the AI processes documents.
 * When an item finishes processing, a sonner notification fires telling
 * the user it is ready to validate. Items remain in the queue until the
 * user explicitly removes them or saves the resulting exam.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { ingestExamDocument } from "@/lib/salud/exam-api";
import type {
  ExamIngestionResult,
  AIExtractedParam,
} from "@/lib/salud/exam-types";

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

export type QueueItemStatus =
  | "queued"
  | "processing"
  | "ready"
  | "saved"
  | "failed";

export interface ExamQueueItem {
  id: string;
  pacienteId: string;
  pacienteName: string;
  /** "individual" merges all files into a single exam, "mass" keeps file label */
  mode: "individual" | "mass";
  files: File[];
  /** Display label (single file name or "N documentos") */
  label: string;
  status: QueueItemStatus;
  /** % progress 0-100 across the files */
  progress: number;
  /** Index of file currently being processed (1-based) */
  currentFileIndex: number;
  totalFiles: number;
  result: ExamIngestionResult | null;
  error: string;
  createdAt: number;
  readyAt?: number;
}

interface EnqueueParams {
  pacienteId: string;
  pacienteName: string;
  files: File[];
  mode: "individual" | "mass";
  label?: string;
}

interface ExamIngestionQueueContextValue {
  items: ExamQueueItem[];
  pendingCount: number;
  enqueueExam: (params: EnqueueParams) => string[];
  removeItem: (id: string) => void;
  markSaved: (id: string) => void;
  retryItem: (id: string) => void;
  /** Item the user clicked "Validar" on, page should open the modal */
  activeValidationItem: ExamQueueItem | null;
  openValidation: (id: string) => void;
  closeValidation: () => void;
  /** Floating panel visibility */
  panelOpen: boolean;
  setPanelOpen: (v: boolean) => void;
}

// ----------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------

function genId(): string {
  return `q-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/** Merge multiple ingestion results into one (same patient, same exam) */
function mergeIngestionResults(
  results: ExamIngestionResult[],
): ExamIngestionResult {
  const successful = results.filter((r) => r.ok);
  if (successful.length === 0) return results[0];

  const base = { ...successful[0] };
  const ext = { ...base.ai_extraction };

  const paramMap = new Map<string, AIExtractedParam>();
  for (const result of successful) {
    for (const p of result.ai_extraction.parametros) {
      const key = p.codigo_sugerido || p.nombre;
      const existing = paramMap.get(key);
      if (!existing || p.confianza > existing.confianza) {
        paramMap.set(key, p);
      }
    }
  }
  ext.parametros = Array.from(paramMap.values());

  const hallazgosSet = new Set<string>();
  for (const r of successful) for (const h of r.ai_extraction.hallazgos) hallazgosSet.add(h);
  ext.hallazgos = Array.from(hallazgosSet);

  for (const r of successful) {
    if (r.ai_extraction.resumen_clinico.length > ext.resumen_clinico.length) {
      ext.resumen_clinico = r.ai_extraction.resumen_clinico;
    }
  }

  const alertasMsgs = new Set<string>();
  const alertas: { nivel: string; mensaje: string }[] = [];
  for (const r of successful) {
    for (const a of r.ai_extraction.alertas) {
      if (!alertasMsgs.has(a.mensaje)) {
        alertasMsgs.add(a.mensaje);
        alertas.push(a);
      }
    }
  }
  ext.alertas = alertas;

  const diagNames = new Set<string>();
  const diags: { nombre: string; probabilidad: string; cie10: string }[] = [];
  for (const r of successful) {
    for (const d of r.ai_extraction.diagnosticos_sugeridos) {
      if (!diagNames.has(d.nombre)) {
        diagNames.add(d.nombre);
        diags.push(d);
      }
    }
  }
  ext.diagnosticos_sugeridos = diags;

  const recsSet = new Set<string>();
  for (const r of successful) for (const rec of r.ai_extraction.recomendaciones) recsSet.add(rec);
  ext.recomendaciones = Array.from(recsSet);

  ext.confianza_general = Math.max(...successful.map((r) => r.ai_extraction.confianza_general));

  for (const r of successful) {
    const a = r.ai_extraction;
    if (!ext.fecha_detectada && a.fecha_detectada) ext.fecha_detectada = a.fecha_detectada;
    if (!ext.institucion_detectada && a.institucion_detectada) ext.institucion_detectada = a.institucion_detectada;
    if (!ext.profesional_detectado && a.profesional_detectado) ext.profesional_detectado = a.profesional_detectado;
    if (!ext.tipo_examen_match && a.tipo_examen_match) ext.tipo_examen_match = a.tipo_examen_match;
    if ((!ext.nombre_examen || ext.nombre_examen.length < a.nombre_examen.length) && a.nombre_examen) {
      ext.nombre_examen = a.nombre_examen;
    }
  }

  base.texto_completo_chars = successful.reduce((acc, r) => acc + r.texto_completo_chars, 0);
  base.texto_extraido = successful.map((r) => r.texto_extraido).join("\n\n---\n\n");
  base.ai_extraction = ext;
  (base as any).archivo_ids = successful.map((r) => r.archivo_id).filter(Boolean);
  (base as any).extraccion_ids = successful.map((r) => r.extraccion_id).filter(Boolean);

  return base;
}

// ----------------------------------------------------------------
// Context
// ----------------------------------------------------------------

const ExamIngestionQueueContext = createContext<ExamIngestionQueueContextValue | null>(null);

export function ExamIngestionQueueProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ExamQueueItem[]>([]);
  const [activeValidationItem, setActiveValidationItem] = useState<ExamQueueItem | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);

  // Refs to avoid stale state inside the processing loop
  const itemsRef = useRef<ExamQueueItem[]>(items);
  itemsRef.current = items;
  const isProcessingRef = useRef(false);

  // ----------------------------------------------------------------
  // Background processor — picks queued items one at a time
  // ----------------------------------------------------------------
  const processNext = useCallback(async () => {
    if (isProcessingRef.current) return;
    const next = itemsRef.current.find((it) => it.status === "queued");
    if (!next) return;

    isProcessingRef.current = true;

    setItems((prev) =>
      prev.map((it) =>
        it.id === next.id
          ? { ...it, status: "processing", currentFileIndex: 0, progress: 0 }
          : it,
      ),
    );

    const partials: ExamIngestionResult[] = [];
    let hadError = false;

    for (let i = 0; i < next.files.length; i++) {
      try {
        const r = await ingestExamDocument(next.files[i], next.pacienteId);
        partials.push(r);
      } catch (err) {
        hadError = true;
        partials.push({
          ok: false,
          error: err instanceof Error ? err.message : "Error desconocido",
          archivo_id: "",
          extraccion_id: "",
          texto_extraido: "",
          texto_completo_chars: 0,
          ai_extraction: {
            tipo_examen_detectado: "",
            categoria_detectada: "",
            nombre_examen: "",
            fecha_detectada: null,
            institucion_detectada: null,
            profesional_detectado: null,
            parametros: [],
            resumen_clinico: "",
            hallazgos: [],
            diagnosticos_sugeridos: [],
            recomendaciones: [],
            alertas: [],
            confianza_general: 0,
          },
        } as ExamIngestionResult);
      }

      const progress = Math.round(((i + 1) / next.files.length) * 100);
      setItems((prev) =>
        prev.map((it) =>
          it.id === next.id
            ? { ...it, currentFileIndex: i + 1, progress }
            : it,
        ),
      );
    }

    const successCount = partials.filter((r) => r.ok).length;

    if (successCount === 0) {
      setItems((prev) =>
        prev.map((it) =>
          it.id === next.id
            ? {
                ...it,
                status: "failed",
                error: "No se pudo procesar ningun documento.",
              }
            : it,
        ),
      );
      toast.error(`Error analizando examen de ${next.pacienteName}`, {
        description: "No se pudo procesar el documento. Reintenta desde la cola.",
      });
    } else {
      const merged = mergeIngestionResults(partials);
      setItems((prev) =>
        prev.map((it) =>
          it.id === next.id
            ? {
                ...it,
                status: "ready",
                progress: 100,
                result: merged,
                readyAt: Date.now(),
                error: hadError
                  ? `${next.files.length - successCount}/${next.files.length} documentos fallaron`
                  : "",
              }
            : it,
        ),
      );
      toast.success(`Examen listo para analizar`, {
        description: `${next.pacienteName} - ${next.label}. Abre la cola para validar.`,
        duration: 8000,
        action: {
          label: "Validar",
          onClick: () => {
            const fresh = itemsRef.current.find((it) => it.id === next.id);
            if (fresh) setActiveValidationItem(fresh);
          },
        },
      });
      setPanelOpen(true);
    }

    isProcessingRef.current = false;
    // Try to process next item
    setTimeout(() => processNext(), 100);
  }, []);

  // Trigger processor whenever items list changes (and nothing is running)
  useEffect(() => {
    if (!isProcessingRef.current) {
      const hasQueued = items.some((it) => it.status === "queued");
      if (hasQueued) {
        processNext();
      }
    }
  }, [items, processNext]);

  // ----------------------------------------------------------------
  // Public API
  // ----------------------------------------------------------------
  const enqueueExam = useCallback(
    ({ pacienteId, pacienteName, files, mode, label }: EnqueueParams): string[] => {
      if (!files.length || !pacienteId) return [];

      const newItems: ExamQueueItem[] = [];

      if (mode === "individual") {
        // All files merged into one exam
        newItems.push({
          id: genId(),
          pacienteId,
          pacienteName,
          mode,
          files,
          label:
            label ||
            (files.length === 1
              ? files[0].name
              : `${files.length} documentos`),
          status: "queued",
          progress: 0,
          currentFileIndex: 0,
          totalFiles: files.length,
          result: null,
          error: "",
          createdAt: Date.now(),
        });
      } else {
        // Mass: each file is its own exam item
        for (const f of files) {
          newItems.push({
            id: genId(),
            pacienteId,
            pacienteName,
            mode,
            files: [f],
            label: f.name,
            status: "queued",
            progress: 0,
            currentFileIndex: 0,
            totalFiles: 1,
            result: null,
            error: "",
            createdAt: Date.now(),
          });
        }
      }

      setItems((prev) => [...prev, ...newItems]);
      setPanelOpen(true);

      toast.info(
        newItems.length === 1
          ? "Examen agregado a la cola de analisis"
          : `${newItems.length} examenes agregados a la cola`,
        {
          description: `${pacienteName} - se procesaran en segundo plano.`,
        },
      );

      return newItems.map((it) => it.id);
    },
    [],
  );

  const removeItem = useCallback((id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  }, []);

  const markSaved = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, status: "saved" } : it)),
    );
    // Auto remove saved items after a short while
    setTimeout(() => {
      setItems((prev) => prev.filter((it) => it.id !== id));
    }, 4000);
  }, []);

  const retryItem = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === id
          ? {
              ...it,
              status: "queued",
              progress: 0,
              error: "",
              currentFileIndex: 0,
              result: null,
            }
          : it,
      ),
    );
  }, []);

  const openValidation = useCallback((id: string) => {
    const item = itemsRef.current.find((it) => it.id === id);
    if (item && item.status === "ready") {
      setActiveValidationItem(item);
    }
  }, []);

  const closeValidation = useCallback(() => {
    setActiveValidationItem(null);
  }, []);

  const value = useMemo<ExamIngestionQueueContextValue>(
    () => ({
      items,
      pendingCount: items.filter((it) => it.status !== "saved").length,
      enqueueExam,
      removeItem,
      markSaved,
      retryItem,
      activeValidationItem,
      openValidation,
      closeValidation,
      panelOpen,
      setPanelOpen,
    }),
    [
      items,
      enqueueExam,
      removeItem,
      markSaved,
      retryItem,
      activeValidationItem,
      openValidation,
      closeValidation,
      panelOpen,
    ],
  );

  return (
    <ExamIngestionQueueContext.Provider value={value}>
      {children}
    </ExamIngestionQueueContext.Provider>
  );
}

export function useExamIngestionQueue(): ExamIngestionQueueContextValue {
  const ctx = useContext(ExamIngestionQueueContext);
  if (!ctx) {
    throw new Error(
      "useExamIngestionQueue must be used within ExamIngestionQueueProvider",
    );
  }
  return ctx;
}
