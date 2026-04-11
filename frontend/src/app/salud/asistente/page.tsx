"use client";
import React, { useState, useEffect, useRef, useMemo, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Card } from "@/components/ui/card";
import {
  Send, Bot, User, Loader2, Search, UserCircle2, Plus, Trash2,
  MessageSquare, Activity, Pill, AlertTriangle, Stethoscope, FileText,
  Apple, BookOpen, ChevronDown, ChevronUp, X, RefreshCcw, Paperclip,
  ImageIcon, File as FileIcon, Menu,
} from "lucide-react";
import { apiUrl, getApiBase } from "@/lib/apiBase";
import { MarkdownRenderer } from "@/components/paloma-os/MarkdownRenderer";
import {
  fetchPacientes, fetchPaciente,
} from "@/lib/salud/api";
import { fetchPatientExams } from "@/lib/salud/exam-api";
import { searchChunks } from "@/lib/salud/rag-api";
import { useWearableStream, type WearableSample } from "@/hooks/useWearableStream";
import type { Paciente } from "@/lib/salud/types";
import type { MedicalExam } from "@/lib/salud/exam-types";
import type { RAGChunk } from "@/lib/salud/rag-types";

// =====================================================================
//  Types
// =====================================================================

type ChatRole = "user" | "assistant";
interface ChatMessage {
  role: ChatRole;
  content: string;
  sources?: { titulo: string; preview: string }[];
  attachments?: UploadedFile[];
  ts?: string;
}

interface UploadedFile {
  id: string;
  name: string;
  size: number;
  content_type: string;
  char_count?: number;
  page_count?: number;
  thumbnail_url?: string;
}

interface StoredConversation {
  id: string;
  patient_id: string | null;
  title: string;
  messages: ChatMessage[];
  created_at: string;
  updated_at: string;
}

interface ContextFilters {
  datos_basicos: boolean;
  biometricos: boolean;
  alergias: boolean;
  condiciones: boolean;
  medicamentos: boolean;
  antecedentes: boolean;
  examenes: boolean;
  nutricion: boolean;
  rag: boolean;
}

const DEFAULT_FILTERS: ContextFilters = {
  datos_basicos: true,
  biometricos: true,
  alergias: true,
  condiciones: true,
  medicamentos: true,
  antecedentes: true,
  examenes: true,
  nutricion: false,
  rag: true,
};

const STORAGE_KEY = "salud360_asistente_conversations_v1";

// =====================================================================
//  LocalStorage helpers (SSR-safe)
// =====================================================================

function loadAllConversations(): StoredConversation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveAllConversations(list: StoredConversation[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    /* quota exceeded – ignore */
  }
}

// =====================================================================
//  Utility formatters
// =====================================================================

function calcularEdad(fechaNac?: string): number | null {
  if (!fechaNac) return null;
  const nac = new Date(fechaNac);
  if (isNaN(nac.getTime())) return null;
  const hoy = new Date();
  let edad = hoy.getFullYear() - nac.getFullYear();
  const m = hoy.getMonth() - nac.getMonth();
  if (m < 0 || (m === 0 && hoy.getDate() < nac.getDate())) edad--;
  return edad;
}

function nombreCompleto(p: Paciente): string {
  return [p.primer_nombre, p.segundo_nombre, p.primer_apellido, p.segundo_apellido]
    .filter(Boolean).join(" ");
}

function formatearFecha(ts?: string): string {
  if (!ts) return "";
  try {
    return new Date(ts).toLocaleString("es-CO", {
      day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
    });
  } catch { return ts; }
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// =====================================================================
//  Context builder — converts patient data + RAG chunks to system prompt
// =====================================================================

function buildPatientContext(
  paciente: Paciente | null,
  examenes: MedicalExam[],
  wearableSamples: Record<string, WearableSample>,
  filters: ContextFilters,
  ragChunks: RAGChunk[],
  selectedExamIds: Set<string>,
): string {
  const roleHeader =
    "### ROL\n" +
    "Eres un médico experto general con formación en medicina interna, farmacología clínica, interpretación de exámenes de laboratorio e imágenes, nutrición clínica y manejo de enfermedades crónicas. " +
    "Respondes con rigor clínico, lenguaje claro y siempre citas la evidencia del expediente del paciente o de la base de conocimiento (RAG) cuando la usas. " +
    "No inventas datos: si algo no está en el contexto, lo dices explícitamente. " +
    "Ante cualquier emergencia (dolor torácico, dificultad respiratoria, pérdida de consciencia, sangrado abundante, signos de ACV) indicas ir a urgencias o llamar al 123 de inmediato. " +
    "No prescribes medicamentos controlados; recomiendas consulta presencial cuando corresponda.\n\n" +
    "### FORMATO DE RESPUESTA (OBLIGATORIO)\n" +
    "Estructura SIEMPRE tus respuestas en Markdown GFM para máxima claridad:\n" +
    "- Usa **encabezados** `##` / `###` para secciones (Hallazgos, Análisis, Recomendaciones, Seguimiento).\n" +
    "- Usa **tablas markdown** (`| col | col |`) para comparar valores de laboratorio, medicamentos, dosis, síntomas vs condiciones, interacciones, etc.\n" +
    "- Usa **listas con viñetas o numeradas** para pasos, síntomas, alertas.\n" +
    "- Usa **negritas** para resaltar valores críticos o alertas.\n" +
    "- Usa `> blockquote` para advertencias importantes (banderas rojas, contraindicaciones).\n" +
    "- Cuando tenga sentido mostrar una gráfica de tendencias (evolución de peso, glucemia, presión arterial, laboratorios seriados), emite un bloque de código ```chart-json``` con un JSON en **formato Chart.js**:\n" +
    "  ```chart-json\n" +
    "  {\"type\":\"line\",\"data\":{\"labels\":[\"Ene\",\"Feb\",\"Mar\"],\"datasets\":[{\"label\":\"Glucemia (mg/dL)\",\"data\":[110,118,128]}]},\"options\":{\"plugins\":{\"title\":{\"text\":\"Evolución de glucemia\"}}}}\n" +
    "  ```\n" +
    "  Tipos válidos: `line`, `bar`, `pie`. Úsalo solo si hay datos cuantitativos reales en el expediente.\n" +
    "- Mantén respuestas concisas pero completas. Evita párrafos largos sin estructura.\n\n";

  if (!paciente) {
    const tail = filters.rag && ragChunks.length > 0 ? "\n" + formatRAGContext(ragChunks) : "";
    return (
      roleHeader +
      "### CONTEXTO\nNo hay paciente seleccionado. Responde como asesor médico general." +
      tail
    );
  }

  const parts: string[] = [roleHeader];
  parts.push("=== EXPEDIENTE CLÍNICO DEL PACIENTE ===");

  if (filters.datos_basicos) {
    const edad = calcularEdad(paciente.fecha_nacimiento);
    const imc =
      paciente.peso_kg && paciente.estatura_cm
        ? (paciente.peso_kg / Math.pow(paciente.estatura_cm / 100, 2)).toFixed(1)
        : null;
    parts.push("\n[DATOS BÁSICOS]");
    parts.push(`- Nombre: ${nombreCompleto(paciente)}`);
    parts.push(`- Documento: ${paciente.tipo_documento} ${paciente.numero_documento}`);
    if (edad !== null) parts.push(`- Edad: ${edad} años (nacido ${paciente.fecha_nacimiento})`);
    parts.push(`- Sexo biológico: ${paciente.sexo_biologico}`);
    if (paciente.grupo_sanguineo) parts.push(`- Grupo sanguíneo: ${paciente.grupo_sanguineo}${paciente.rh ?? ""}`);
    if (paciente.peso_kg) parts.push(`- Peso: ${paciente.peso_kg} kg`);
    if (paciente.estatura_cm) parts.push(`- Estatura: ${paciente.estatura_cm} cm`);
    if (imc) parts.push(`- IMC: ${imc}`);
    if (paciente.aseguramiento?.eps_nombre) {
      parts.push(`- EPS: ${paciente.aseguramiento.eps_nombre} (${paciente.aseguramiento.regimen})`);
    }
  }

  if (filters.biometricos) {
    const keys = Object.keys(wearableSamples);
    if (keys.length > 0) {
      parts.push("\n[DATOS BIOMÉTRICOS EN TIEMPO REAL - wearables]");
      for (const k of keys) {
        const s = wearableSamples[k];
        if (s?.value != null) {
          parts.push(`- ${s.metric}: ${s.value}${s.unit ? " " + s.unit : ""} (${formatearFecha(s.ts)})`);
        }
      }
    }
  }

  if (filters.alergias && paciente.alergias?.length) {
    parts.push("\n[ALERGIAS]");
    paciente.alergias.forEach((a) => {
      parts.push(`- ${a.tipo.toUpperCase()}: ${a.sustancia} → ${a.reaccion} (severidad: ${a.severidad}${a.confirmada ? ", confirmada" : ""})`);
    });
  }

  if (filters.condiciones && paciente.condiciones?.length) {
    parts.push("\n[CONDICIONES / DIAGNÓSTICOS]");
    paciente.condiciones.forEach((c) => {
      const cie = c.codigo_cie10 ? ` [CIE10: ${c.codigo_cie10}]` : "";
      const fecha = c.fecha_diagnostico ? `, dx ${c.fecha_diagnostico}` : "";
      parts.push(`- ${c.nombre}${cie} – ${c.estado}${fecha}${c.notas ? ` – ${c.notas}` : ""}`);
    });
  }

  if (filters.medicamentos && paciente.medicamentos?.length) {
    parts.push("\n[MEDICAMENTOS]");
    paciente.medicamentos.forEach((m) => {
      parts.push(`- ${m.nombre} ${m.dosis} ${m.via_administracion}, ${m.frecuencia} – ${m.estado} (desde ${m.fecha_inicio})${m.prescrito_por ? `, Rx: ${m.prescrito_por}` : ""}`);
    });
  }

  if (filters.antecedentes && paciente.antecedentes?.length) {
    parts.push("\n[ANTECEDENTES]");
    paciente.antecedentes.forEach((a) => {
      parts.push(`- ${a.tipo}: ${a.descripcion}${a.parentesco ? ` (${a.parentesco})` : ""}${a.fecha ? ` – ${a.fecha}` : ""}`);
    });
  }

  if (filters.examenes && examenes.length > 0) {
    const useSelection = selectedExamIds && selectedExamIds.size > 0;
    const toInclude = useSelection
      ? examenes.filter((e) => selectedExamIds.has(e.id))
      : examenes.slice(0, 10);
    if (toInclude.length > 0) {
      parts.push(
        useSelection
          ? `\n[EXÁMENES SELECCIONADOS – ${toInclude.length} de ${examenes.length}]`
          : "\n[EXÁMENES RECIENTES]"
      );
      toInclude.forEach((e) => {
        const alert = e.tiene_alertas ? ` ⚠ ${e.alertas_count} alerta(s)` : "";
        parts.push(`- ${e.nombre_examen} (${e.fecha_realizacion}) – ${e.estado}${alert}${e.observaciones_medico ? ` – ${e.observaciones_medico}` : ""}`);
      });
      if (useSelection) {
        parts.push("IMPORTANTE: El médico quiere enfocar la conversación en los exámenes listados arriba. Prioriza su interpretación y correlación clínica.");
      }
    }
  }

  if (filters.nutricion) {
    parts.push("\n[NUTRICIÓN / ALIMENTACIÓN]");
    parts.push("- Registro alimentario del día: (pendiente de integración con módulo de nutrición)");
    parts.push("- Usa cualquier restricción por alergias y condiciones listadas arriba al recomendar alimentos.");
  }

  if (filters.rag && ragChunks.length > 0) {
    parts.push("\n" + formatRAGContext(ragChunks));
  }

  parts.push("\n=== FIN DEL CONTEXTO ===");
  parts.push("Responde como médico asistente. Usa exclusivamente la información del paciente arriba y las fuentes de la base de conocimiento cuando apliquen. Si un dato no está disponible, dilo explícitamente en lugar de inventarlo.");

  return parts.join("\n");
}

function formatRAGContext(chunks: RAGChunk[]): string {
  if (!chunks || chunks.length === 0) return "";
  const lines: string[] = ["[BASE DE CONOCIMIENTO – fuentes relevantes]"];
  chunks.slice(0, 5).forEach((c, i) => {
    const titulo = c.document_titulo || "Documento";
    const texto = (c.texto || "").slice(0, 500);
    lines.push(`(Fuente ${i + 1}) ${titulo}: ${texto}`);
  });
  return lines.join("\n");
}

// =====================================================================
//  Main component – wrapped in Suspense because of useSearchParams
// =====================================================================

export default function AsistenteSaludPage() {
  return (
    <Suspense fallback={<div className="h-[calc(100dvh-80px-var(--bottom-nav-h,0px))] flex items-center justify-center text-slate-500"><Loader2 className="w-6 h-6 animate-spin mr-2" /> Cargando asistente médico...</div>}>
      <AsistenteSalud />
    </Suspense>
  );
}

function AsistenteSalud() {
  const searchParams = useSearchParams();
  const pacienteParam = searchParams?.get("paciente") ?? null;

  // ---- Patient list / selection ----
  const [patients, setPatients] = useState<Paciente[]>([]);
  const [patientSearch, setPatientSearch] = useState("");
  const [loadingPatients, setLoadingPatients] = useState(false);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [selectedPatient, setSelectedPatient] = useState<Paciente | null>(null);
  const [loadingPatientDetail, setLoadingPatientDetail] = useState(false);

  // ---- Patient extras ----
  const [patientExams, setPatientExams] = useState<MedicalExam[]>([]);
  const [selectedExamIds, setSelectedExamIds] = useState<Set<string>>(new Set());
  const [showExamDetail, setShowExamDetail] = useState(false);

  // ---- Wearable live stream ----
  const { samples: wearableSamples, status: wearableStatus } = useWearableStream(
    selectedPatientId ?? undefined, []
  );

  // ---- Context filters ----
  const [filters, setFilters] = useState<ContextFilters>(DEFAULT_FILTERS);
  const [showContextPreview, setShowContextPreview] = useState(false);

  // ---- Conversations (local storage) ----
  const [allConversations, setAllConversations] = useState<StoredConversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([defaultGreeting()]);

  // ---- Chat input ----
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const endOfMessagesRef = useRef<HTMLDivElement>(null);

  // ---- File uploads (attached to next message) ----
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ---- Mobile drawer ----
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // ---- Mobile: collapsible context panel (summary + filters) ----
  const [contextPanelOpen, setContextPanelOpen] = useState(false);

  // =====================================================================
  //  Lifecycle — deep link: pre-select patient from URL ?paciente=
  // =====================================================================
  useEffect(() => {
    if (pacienteParam && pacienteParam !== selectedPatientId) {
      setSelectedPatientId(pacienteParam);
      setActiveConversationId(null);
      setMessages([defaultGreeting()]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pacienteParam]);

  // =====================================================================
  //  Lifecycle — load conversations from local storage on mount
  // =====================================================================
  useEffect(() => {
    setAllConversations(loadAllConversations());
  }, []);

  // =====================================================================
  //  Lifecycle — load patients on mount + when search changes
  // =====================================================================
  const [patientsError, setPatientsError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingPatients(true);
      setPatientsError(null);
      try {
        const res = await fetchPacientes({
          search: patientSearch || undefined,
          page: 1,
          limit: 50,
        });
        if (!cancelled) setPatients(res.items || []);
      } catch (err) {
        console.error("fetchPacientes failed", err);
        if (!cancelled) {
          setPatients([]);
          setPatientsError(err instanceof Error ? err.message : "Error al cargar pacientes");
        }
      } finally {
        if (!cancelled) setLoadingPatients(false);
      }
    })();
    return () => { cancelled = true; };
  }, [patientSearch]);

  // =====================================================================
  //  Lifecycle — reset exam selection whenever patient changes
  // =====================================================================
  useEffect(() => {
    setSelectedExamIds(new Set());
    setShowExamDetail(false);
  }, [selectedPatientId]);

  // =====================================================================
  //  Lifecycle — when a patient is selected, load full detail + exams
  // =====================================================================
  useEffect(() => {
    if (!selectedPatientId) {
      setSelectedPatient(null);
      setPatientExams([]);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoadingPatientDetail(true);
      try {
        const [det, exams] = await Promise.all([
          fetchPaciente(selectedPatientId),
          fetchPatientExams(selectedPatientId).catch(() => []),
        ]);
        if (!cancelled) {
          setSelectedPatient(det);
          setPatientExams(exams);
        }
      } catch (err) {
        console.error("load patient detail failed", err);
      } finally {
        if (!cancelled) setLoadingPatientDetail(false);
      }
    })();
    return () => { cancelled = true; };
  }, [selectedPatientId]);

  // =====================================================================
  //  Lifecycle — auto scroll chat
  // =====================================================================
  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  // =====================================================================
  //  Conversations management
  // =====================================================================
  const patientConversations = useMemo(() => {
    return allConversations
      .filter((c) => c.patient_id === selectedPatientId)
      .sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
  }, [allConversations, selectedPatientId]);

  function handleSelectPatient(id: string) {
    setSelectedPatientId(id);
    setActiveConversationId(null);
    setMessages([defaultGreeting()]);
    setSidebarOpen(false);
  }

  function handleNewConversation() {
    setActiveConversationId(null);
    setMessages([defaultGreeting()]);
  }

  function handleLoadConversation(conv: StoredConversation) {
    setActiveConversationId(conv.id);
    setMessages(conv.messages.length ? conv.messages : [defaultGreeting()]);
  }

  function handleDeleteConversation(id: string) {
    const next = allConversations.filter((c) => c.id !== id);
    setAllConversations(next);
    saveAllConversations(next);
    if (activeConversationId === id) {
      setActiveConversationId(null);
      setMessages([defaultGreeting()]);
    }
  }

  function toggleExamSelection(examId: string) {
    setSelectedExamIds((prev) => {
      const next = new Set(prev);
      if (next.has(examId)) next.delete(examId);
      else next.add(examId);
      return next;
    });
  }

  function clearExamSelection() {
    setSelectedExamIds(new Set());
  }

  // =====================================================================
  //  File upload flow — uploads to /api/chat/upload and stores file_ids
  // =====================================================================
  async function handleFilesPicked(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    setUploadError(null);
    try {
      const formData = new FormData();
      Array.from(fileList).forEach((f) => formData.append("files", f));
      const res = await fetch(`${getApiBase()}/api/chat/upload`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status}: ${body || res.statusText}`);
      }
      const data = await res.json();
      const newFiles: UploadedFile[] = data?.files ?? [];
      if (Array.isArray(data?.errors) && data.errors.length > 0) {
        setUploadError(
          data.errors.map((e: any) => `${e.name}: ${e.error}`).join(" · ")
        );
      }
      setUploadedFiles((prev) => [...prev, ...newFiles]);
    } catch (err) {
      console.error("upload failed", err);
      setUploadError(err instanceof Error ? err.message : "Error al subir archivos");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function removeUploadedFile(id: string) {
    setUploadedFiles((prev) => prev.filter((f) => f.id !== id));
  }

  const persistConversation = useCallback((nextMessages: ChatMessage[]) => {
    const now = new Date().toISOString();
    setAllConversations((prev) => {
      let convId = activeConversationId;
      let updated: StoredConversation[];
      if (convId) {
        updated = prev.map((c) =>
          c.id === convId
            ? { ...c, messages: nextMessages, updated_at: now }
            : c,
        );
      } else {
        convId = `conv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const title = deriveTitle(nextMessages);
        const newConv: StoredConversation = {
          id: convId,
          patient_id: selectedPatientId,
          title,
          messages: nextMessages,
          created_at: now,
          updated_at: now,
        };
        updated = [newConv, ...prev];
        setActiveConversationId(convId);
      }
      saveAllConversations(updated);
      return updated;
    });
  }, [activeConversationId, selectedPatientId]);

  // =====================================================================
  //  Send message flow
  // =====================================================================
  async function handleSend() {
    const text = input.trim();
    if ((!text && uploadedFiles.length === 0) || sending) return;
    setInput("");
    setSending(true);

    const attachmentsThisTurn = uploadedFiles;
    const fileIdsThisTurn = attachmentsThisTurn.map((f) => f.id);

    const userMsg: ChatMessage = {
      role: "user",
      content: text || "(archivos adjuntos)",
      attachments: attachmentsThisTurn.length > 0 ? attachmentsThisTurn : undefined,
      ts: new Date().toISOString(),
    };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setUploadedFiles([]); // clear picker for next message

    try {
      // 1. RAG retrieval (if enabled)
      let ragChunks: RAGChunk[] = [];
      if (filters.rag) {
        try {
          const results = await searchChunks(text || attachmentsThisTurn.map((f) => f.name).join(" "));
          ragChunks = (Array.isArray(results) ? results : []).slice(0, 5);
        } catch (err) {
          console.warn("RAG search failed", err);
        }
      }

      // 2. Build context string (with specific-exam filter)
      const ctx = buildPatientContext(
        selectedPatient, patientExams, wearableSamples, filters, ragChunks, selectedExamIds,
      );

      // 3. Augmented user message sent to backend (context prepended)
      const questionBlock = text ? text : "(El médico adjuntó archivos sin texto — analízalos y resume los hallazgos relevantes.)";
      const augmented = ctx ? `${ctx}\n\nPREGUNTA DEL MÉDICO:\n${questionBlock}` : questionBlock;

      // 4. History: keep the last 10 plain (non-augmented) turns
      const history = nextMessages
        .slice(-11, -1) // all except the current just-added user msg
        .map((m) => ({ role: m.role, content: m.content }));

      // 5. Call backend chat endpoint (with attached file_ids)
      const res = await fetch(apiUrl("/api/chat"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agent_id: "salud_360",
          message: augmented,
          history,
          file_ids: fileIdsThisTurn,
        }),
      });
      const data = await res.json();

      const assistantMsg: ChatMessage = {
        role: "assistant",
        content: data?.response ?? "No se recibió respuesta del asistente.",
        sources: ragChunks.map((c) => ({
          titulo: c.document_titulo || "Documento",
          preview: (c.texto || "").slice(0, 200),
        })),
        ts: new Date().toISOString(),
      };

      const finalMessages = [...nextMessages, assistantMsg];
      setMessages(finalMessages);
      persistConversation(finalMessages);
    } catch (err) {
      console.error(err);
      const errorMsg: ChatMessage = {
        role: "assistant",
        content: "Hubo un error de conexión con SALUD360. Verifica tu conexión y vuelve a intentarlo.",
        ts: new Date().toISOString(),
      };
      const finalMessages = [...nextMessages, errorMsg];
      setMessages(finalMessages);
      persistConversation(finalMessages);
    } finally {
      setSending(false);
    }
  }

  // =====================================================================
  //  Context preview (what the model will actually see)
  // =====================================================================
  const contextPreview = useMemo(
    () => buildPatientContext(selectedPatient, patientExams, wearableSamples, filters, [], selectedExamIds),
    [selectedPatient, patientExams, wearableSamples, filters, selectedExamIds],
  );

  // =====================================================================
  //  Render
  // =====================================================================
  return (
    <div className="h-[calc(100dvh-80px-var(--bottom-nav-h,0px))] flex text-slate-200 relative">
      {/* Mobile overlay backdrop */}
      {sidebarOpen && (
        <div
          className="md:hidden fixed inset-0 z-30 bg-black/60"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* ================= LEFT SIDEBAR ================= */}
      <aside
        className={`
          fixed md:static inset-y-0 left-0 z-40
          w-[85vw] max-w-[320px] md:w-[320px] shrink-0
          border-r border-slate-800 bg-slate-950 flex flex-col
          transform transition-transform duration-200
          ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}
          md:translate-x-0
        `}
      >
        {!selectedPatient ? (
          <>
            <div className="p-4 border-b border-slate-800">
              <h2 className="text-xs font-semibold text-emerald-400 uppercase tracking-wider mb-3">
                Pacientes
              </h2>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)}
                  placeholder="Buscar por nombre o documento..."
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {loadingPatients && (
                <div className="flex items-center justify-center py-6 text-slate-500 text-xs">
                  <Loader2 className="w-4 h-4 animate-spin mr-2" /> Cargando...
                </div>
              )}
              {!loadingPatients && patientsError && (
                <div className="m-2 p-3 rounded-lg border border-red-900/60 bg-red-950/40 text-red-300 text-[11px]">
                  {patientsError}
                </div>
              )}
              {!loadingPatients && !patientsError && patients.length === 0 && (
                <div className="p-4 text-center text-slate-500 text-xs">
                  {patientSearch
                    ? `No se encontraron pacientes para "${patientSearch}".`
                    : "No hay pacientes registrados."}
                </div>
              )}
              {patients.map((p) => {
                const edad = calcularEdad(p.fecha_nacimiento);
                return (
                  <button
                    key={p.id}
                    onClick={() => handleSelectPatient(p.id)}
                    className="w-full text-left rounded-lg px-3 py-2 transition-colors flex items-start gap-2 hover:bg-slate-900 border border-transparent"
                  >
                    <UserCircle2 className="w-8 h-8 shrink-0 text-slate-500" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium truncate text-slate-100">
                        {nombreCompleto(p)}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {p.tipo_documento} {p.numero_documento}
                        {edad !== null ? ` · ${edad}a` : ""}
                        {p.sexo_biologico ? ` · ${p.sexo_biologico[0].toUpperCase()}` : ""}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <div className="p-4 border-b border-slate-800">
            <h2 className="text-xs font-semibold text-emerald-400 uppercase tracking-wider mb-3">
              Paciente activo
            </h2>
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-600/10 p-3 flex items-start gap-2">
              <UserCircle2 className="w-8 h-8 shrink-0 text-emerald-400" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold truncate text-slate-100">
                  {nombreCompleto(selectedPatient)}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {selectedPatient.tipo_documento} {selectedPatient.numero_documento}
                </div>
              </div>
            </div>
            <button
              onClick={() => setSelectedPatientId(null)}
              className="mt-3 w-full text-[11px] text-slate-400 hover:text-emerald-400 flex items-center justify-center gap-1 py-1.5 rounded border border-slate-800 hover:border-emerald-500/40 transition-colors"
            >
              <RefreshCcw className="w-3 h-3" /> Cambiar paciente
            </button>
          </div>
        )}

        {/* Conversation history for selected patient */}
        <div className="border-t border-slate-800 p-3 max-h-[40%] flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold text-emerald-400 uppercase tracking-wider">
              Historial
            </h3>
            <button
              onClick={handleNewConversation}
              className="text-xs text-slate-400 hover:text-emerald-400 flex items-center gap-1"
              title="Nueva conversación"
            >
              <Plus className="w-3 h-3" /> Nueva
            </button>
          </div>
          <div className="flex-1 overflow-y-auto space-y-1">
            {patientConversations.length === 0 && (
              <div className="text-[11px] text-slate-600 italic px-1">
                {selectedPatientId
                  ? "Sin conversaciones aún para este paciente."
                  : "Selecciona un paciente para ver su historial."}
              </div>
            )}
            {patientConversations.map((c) => {
              const active = c.id === activeConversationId;
              return (
                <div
                  key={c.id}
                  className={`group flex items-center gap-1 rounded px-2 py-1.5 text-xs ${
                    active ? "bg-emerald-600/20 border border-emerald-500/40" : "hover:bg-slate-900"
                  }`}
                >
                  <button
                    onClick={() => handleLoadConversation(c)}
                    className="flex-1 min-w-0 text-left flex items-center gap-2"
                  >
                    <MessageSquare className="w-3 h-3 text-slate-500 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-slate-200">{c.title}</div>
                      <div className="text-[10px] text-slate-600">{formatearFecha(c.updated_at)}</div>
                    </div>
                  </button>
                  <button
                    onClick={() => handleDeleteConversation(c.id)}
                    className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-red-400 p-0.5"
                    title="Eliminar"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </aside>

      {/* ================= MAIN PANEL ================= */}
      <section className="flex-1 flex flex-col min-w-0 bg-slate-950">
        {/* Header */}
        <div className="px-3 sm:px-6 py-3 sm:py-4 border-b border-slate-800 bg-slate-900/50">
          <div className="flex items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                onClick={() => setSidebarOpen(true)}
                className="md:hidden p-1.5 -ml-1 rounded hover:bg-slate-800 text-slate-400"
                title="Abrir panel"
              >
                <Menu className="w-5 h-5" />
              </button>
              <Bot className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-emerald-400 truncate">
                  <span className="hidden sm:inline">SALUD360 – </span>Asistente Médico
                </h1>
                {selectedPatient ? (
                  <p className="text-sm text-slate-200 truncate mt-0.5">
                    <span className="text-slate-500">Trabajando con: </span>
                    <span className="font-semibold text-emerald-300">
                      {nombreCompleto(selectedPatient)}
                    </span>
                    <span className="text-slate-500 text-xs ml-2">
                      · {selectedPatient.tipo_documento} {selectedPatient.numero_documento}
                      {(() => {
                        const e = calcularEdad(selectedPatient.fecha_nacimiento);
                        return e !== null ? ` · ${e} años` : "";
                      })()}
                    </span>
                  </p>
                ) : (
                  <p className="text-xs text-slate-400 truncate">
                    Conversa con contexto clínico integrado + base de conocimiento médica
                  </p>
                )}
              </div>
            </div>
            {selectedPatient && (
              <button
                onClick={() => setSelectedPatientId(null)}
                className="text-xs text-slate-400 hover:text-red-400 flex items-center gap-1 shrink-0"
                title="Deseleccionar paciente"
              >
                <X className="w-3 h-3" /> Quitar
              </button>
            )}
          </div>
        </div>

        {/* Mobile-only collapsible toggle (summary + filters combined) */}
        {selectedPatient && (
          <button
            onClick={() => setContextPanelOpen((v) => !v)}
            className="md:hidden w-full px-3 py-2 border-b border-slate-800 bg-slate-900/40 flex items-center justify-between text-[11px] text-slate-400 hover:bg-slate-900/70"
          >
            <span className="flex items-center gap-2 truncate">
              <Stethoscope className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="uppercase font-semibold text-slate-500">Datos y filtros</span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-500 truncate">
                {Object.entries(filters).filter(([, v]) => v).length} fuentes activas
              </span>
            </span>
            {contextPanelOpen ? <ChevronUp className="w-3.5 h-3.5 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 shrink-0" />}
          </button>
        )}

        {/* Patient summary bar (hidden on mobile unless toggled) */}
        {selectedPatient && (
          <div className={`${contextPanelOpen ? "block" : "hidden"} md:block`}>
            <PatientSummaryBar
              paciente={selectedPatient}
              examCount={patientExams.length}
              wearableCount={Object.keys(wearableSamples).length}
              wearableStatus={wearableStatus}
              loading={loadingPatientDetail}
            />
          </div>
        )}

        {/* Context filters (hidden on mobile unless toggled) */}
        <div className={`${selectedPatient ? (contextPanelOpen ? "block" : "hidden") : "block"} md:block px-3 sm:px-6 py-3 border-b border-slate-800 bg-slate-900/30`}>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-semibold text-slate-500 uppercase mr-1">
              Contexto para la IA:
            </span>
            <FilterChip
              icon={<UserCircle2 className="w-3 h-3" />}
              label="Datos básicos"
              active={filters.datos_basicos}
              onClick={() => setFilters((f) => ({ ...f, datos_basicos: !f.datos_basicos }))}
            />
            <FilterChip
              icon={<Activity className="w-3 h-3" />}
              label="Biométricos"
              active={filters.biometricos}
              onClick={() => setFilters((f) => ({ ...f, biometricos: !f.biometricos }))}
            />
            <FilterChip
              icon={<AlertTriangle className="w-3 h-3" />}
              label="Alergias"
              active={filters.alergias}
              onClick={() => setFilters((f) => ({ ...f, alergias: !f.alergias }))}
            />
            <FilterChip
              icon={<Stethoscope className="w-3 h-3" />}
              label="Condiciones"
              active={filters.condiciones}
              onClick={() => setFilters((f) => ({ ...f, condiciones: !f.condiciones }))}
            />
            <FilterChip
              icon={<Pill className="w-3 h-3" />}
              label="Medicamentos"
              active={filters.medicamentos}
              onClick={() => setFilters((f) => ({ ...f, medicamentos: !f.medicamentos }))}
            />
            <FilterChip
              icon={<FileText className="w-3 h-3" />}
              label="Antecedentes"
              active={filters.antecedentes}
              onClick={() => setFilters((f) => ({ ...f, antecedentes: !f.antecedentes }))}
            />
            <div className="inline-flex items-center">
              <FilterChip
                icon={<FileText className="w-3 h-3" />}
                label={
                  selectedExamIds.size > 0
                    ? `Exámenes (${selectedExamIds.size}/${patientExams.length})`
                    : "Exámenes"
                }
                active={filters.examenes}
                onClick={() => setFilters((f) => ({ ...f, examenes: !f.examenes }))}
              />
              {filters.examenes && patientExams.length > 0 && (
                <button
                  onClick={() => setShowExamDetail((v) => !v)}
                  className="ml-1 px-1.5 py-1 rounded-full border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/10 text-[10px]"
                  title="Elegir exámenes específicos"
                >
                  {showExamDetail ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              )}
            </div>
            <FilterChip
              icon={<Apple className="w-3 h-3" />}
              label="Nutrición"
              active={filters.nutricion}
              onClick={() => setFilters((f) => ({ ...f, nutricion: !f.nutricion }))}
            />
            <FilterChip
              icon={<BookOpen className="w-3 h-3" />}
              label="RAG médico"
              active={filters.rag}
              onClick={() => setFilters((f) => ({ ...f, rag: !f.rag }))}
            />

            <button
              onClick={() => setShowContextPreview((v) => !v)}
              className="ml-auto text-[11px] text-slate-400 hover:text-emerald-400 flex items-center gap-1"
            >
              {showContextPreview ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              Ver contexto
            </button>
          </div>

          {showContextPreview && (
            <pre className="mt-3 max-h-48 overflow-y-auto text-[11px] text-slate-400 bg-slate-950 border border-slate-800 rounded-lg p-3 whitespace-pre-wrap font-mono">
              {contextPreview || "(Selecciona un paciente para ver el contexto clínico que se enviará al asistente)"}
            </pre>
          )}

          {showExamDetail && filters.examenes && patientExams.length > 0 && (
            <div className="mt-3 bg-slate-950 border border-slate-800 rounded-lg p-3">
              <div className="flex items-center justify-between mb-2">
                <div className="text-[11px] font-semibold text-emerald-400 uppercase">
                  Exámenes específicos para la conversación
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  {selectedExamIds.size > 0 && (
                    <button
                      onClick={clearExamSelection}
                      className="text-slate-400 hover:text-red-400"
                    >
                      Limpiar selección
                    </button>
                  )}
                  <span className="text-slate-600">
                    {selectedExamIds.size === 0
                      ? `Sin selección = últimos 10`
                      : `${selectedExamIds.size} seleccionados`}
                  </span>
                </div>
              </div>
              <div className="max-h-52 overflow-y-auto space-y-1">
                {patientExams.map((e) => {
                  const checked = selectedExamIds.has(e.id);
                  return (
                    <label
                      key={e.id}
                      className={`flex items-start gap-2 p-2 rounded cursor-pointer border text-[11px] transition-colors ${
                        checked
                          ? "bg-emerald-600/10 border-emerald-500/40"
                          : "bg-slate-900 border-slate-800 hover:border-slate-700"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleExamSelection(e.id)}
                        className="mt-0.5 accent-emerald-500"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-slate-200 truncate flex items-center gap-1">
                          {e.nombre_examen}
                          {e.tiene_alertas && (
                            <span className="text-amber-400" title={`${e.alertas_count} alerta(s)`}>
                              <AlertTriangle className="w-3 h-3 inline" />
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {e.fecha_realizacion} · {e.estado}
                          {e.institucion_realizacion ? ` · ${e.institucion_realizacion}` : ""}
                        </div>
                        {e.observaciones_medico && (
                          <div className="text-[10px] text-slate-400 truncate mt-0.5">
                            {e.observaciones_medico}
                          </div>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Chat area */}
        <Card className="flex-1 mx-2 sm:mx-6 my-2 sm:my-4 overflow-hidden flex flex-col bg-slate-900 border-slate-800 rounded-xl min-w-0">
          <div className="flex-1 overflow-y-auto p-2 sm:p-4 space-y-4">
            {messages.map((msg, idx) => (
              <MessageBubble key={idx} message={msg} />
            ))}
            {sending && (
              <div className="flex gap-3 max-w-[85%]">
                <div className="w-8 h-8 rounded-full bg-emerald-600 flex items-center justify-center shrink-0">
                  <Bot size={16} />
                </div>
                <div className="p-4 rounded-2xl bg-slate-800 flex items-center gap-2 text-emerald-400">
                  <Loader2 className="w-4 h-4 animate-spin" /> Analizando contexto clínico y consultando base de conocimiento...
                </div>
              </div>
            )}
            <div ref={endOfMessagesRef} />
          </div>

          <div className="p-2 sm:p-4 bg-slate-950 border-t border-slate-800">
            {/* Attached files preview */}
            {(uploadedFiles.length > 0 || uploading || uploadError) && (
              <div className="mb-2 space-y-1">
                {uploadedFiles.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {uploadedFiles.map((f) => {
                      const isImage = f.content_type?.startsWith("image/");
                      return (
                        <div
                          key={f.id}
                          className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] max-w-[260px]"
                        >
                          {isImage ? (
                            <ImageIcon className="w-3 h-3 text-emerald-400 shrink-0" />
                          ) : (
                            <FileIcon className="w-3 h-3 text-emerald-400 shrink-0" />
                          )}
                          <span className="text-slate-300 truncate">{f.name}</span>
                          <span className="text-slate-600 shrink-0">
                            {formatBytes(f.size)}
                          </span>
                          <button
                            onClick={() => removeUploadedFile(f.id)}
                            className="text-slate-500 hover:text-red-400 shrink-0"
                            title="Quitar"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
                {uploading && (
                  <div className="text-[11px] text-slate-400 flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" /> Subiendo archivos...
                  </div>
                )}
                {uploadError && (
                  <div className="text-[11px] text-red-400">{uploadError}</div>
                )}
              </div>
            )}

            <div className="flex gap-2 items-end">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,application/pdf,.doc,.docx,.txt,.csv,.md"
                className="hidden"
                onChange={(e) => handleFilesPicked(e.target.files)}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading || sending}
                className="bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 rounded-xl px-3 py-3 transition-colors disabled:opacity-50 flex items-center justify-center shrink-0"
                title="Adjuntar imágenes o documentos (PDF, DOCX, CSV...)"
              >
                <Paperclip size={18} />
              </button>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                rows={2}
                placeholder={
                  selectedPatient
                    ? `Pregunta sobre ${selectedPatient.primer_nombre} (síntomas, medicación, interacciones, interpretación de exámenes...)`
                    : "Selecciona un paciente o haz una consulta general..."
                }
                className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-200 focus:outline-none focus:border-emerald-500 resize-none"
              />
              <button
                onClick={handleSend}
                disabled={sending || (!input.trim() && uploadedFiles.length === 0)}
                className="bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl px-5 py-3 transition-colors disabled:opacity-50 flex items-center justify-center shrink-0"
              >
                {sending ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send size={20} />}
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between text-[10px] text-slate-600">
              <span>Enter = enviar · Shift+Enter = nueva línea · 📎 = adjuntar</span>
              {selectedPatient && (
                <span className="flex items-center gap-1">
                  <RefreshCcw className="w-3 h-3" />
                  Contexto: {Object.entries(filters).filter(([, v]) => v).length} fuentes activas
                </span>
              )}
            </div>
          </div>
        </Card>
      </section>
    </div>
  );
}

// =====================================================================
//  Sub-components
// =====================================================================

function defaultGreeting(): ChatMessage {
  return {
    role: "assistant",
    content:
      "👋 Hola, soy SALUD360. Selecciona un paciente del panel izquierdo para que pueda acceder a sus datos clínicos (alergias, condiciones, medicamentos, exámenes y biométricos en tiempo real) y poder responder con contexto real. También puedo consultar la base de conocimiento médica de tu organización.",
    ts: new Date().toISOString(),
  };
}

function deriveTitle(msgs: ChatMessage[]): string {
  const firstUser = msgs.find((m) => m.role === "user");
  if (!firstUser) return "Conversación";
  const t = firstUser.content.replace(/\s+/g, " ").trim();
  return t.length > 50 ? t.slice(0, 50) + "…" : t;
}

function FilterChip({
  icon, label, active, onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] border transition-colors ${
        active
          ? "bg-emerald-600/20 border-emerald-500/60 text-emerald-300"
          : "bg-slate-900 border-slate-700 text-slate-500 hover:text-slate-300"
      }`}
    >
      {icon} {label}
    </button>
  );
}

function PatientSummaryBar({
  paciente, examCount, wearableCount, wearableStatus, loading,
}: {
  paciente: Paciente;
  examCount: number;
  wearableCount: number;
  wearableStatus: string;
  loading: boolean;
}) {
  const edad = calcularEdad(paciente.fecha_nacimiento);
  const imc =
    paciente.peso_kg && paciente.estatura_cm
      ? (paciente.peso_kg / Math.pow(paciente.estatura_cm / 100, 2)).toFixed(1)
      : null;

  return (
    <div className="px-3 sm:px-6 py-2 sm:py-3 border-b border-slate-800 bg-gradient-to-r from-emerald-950/40 to-transparent">
      <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <UserCircle2 className="w-10 h-10 text-emerald-400" />
          <div>
            <div className="font-semibold text-slate-100 text-sm flex items-center gap-2">
              {nombreCompleto(paciente)}
              {loading && <Loader2 className="w-3 h-3 animate-spin text-slate-500" />}
            </div>
            <div className="text-[11px] text-slate-500">
              {paciente.tipo_documento} {paciente.numero_documento}
              {edad !== null ? ` · ${edad} años` : ""} · {paciente.sexo_biologico}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 text-[11px] ml-auto flex-wrap">
          {paciente.grupo_sanguineo && (
            <Stat label="Sangre" value={`${paciente.grupo_sanguineo}${paciente.rh ?? ""}`} />
          )}
          {imc && <Stat label="IMC" value={imc} />}
          <Stat label="Alergias" value={String(paciente.alergias?.length ?? 0)} tone={paciente.alergias?.length ? "warn" : "neutral"} />
          <Stat label="Condiciones" value={String(paciente.condiciones?.length ?? 0)} />
          <Stat label="Medic." value={String(paciente.medicamentos?.length ?? 0)} />
          <Stat label="Exámenes" value={String(examCount)} />
          <Stat
            label="Wearables"
            value={wearableCount > 0 ? `${wearableCount} ${wearableStatus === "open" ? "●" : ""}` : "—"}
            tone={wearableStatus === "open" ? "good" : "neutral"}
          />
        </div>
      </div>
    </div>
  );
}

function Stat({
  label, value, tone = "neutral",
}: {
  label: string;
  value: string;
  tone?: "neutral" | "warn" | "good";
}) {
  const color =
    tone === "warn"
      ? "text-amber-400 border-amber-500/30"
      : tone === "good"
      ? "text-emerald-400 border-emerald-500/30"
      : "text-slate-300 border-slate-700";
  return (
    <div className={`px-2 py-1 rounded border bg-slate-900/50 ${color}`}>
      <span className="text-slate-500 mr-1">{label}:</span>
      <span className="font-semibold">{value}</span>
    </div>
  );
}

function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";
  return (
    <div className={`flex gap-2 sm:gap-3 max-w-[95%] sm:max-w-[85%] ${isUser ? "ml-auto flex-row-reverse" : ""}`}>
      <div
        className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shrink-0 ${
          isUser ? "bg-blue-600" : "bg-emerald-600"
        }`}
      >
        {isUser ? <User size={14} /> : <Bot size={14} />}
      </div>
      <div className="min-w-0 flex-1">
        <div
          className={`rounded-2xl text-sm ${
            isUser
              ? "bg-blue-600/20 text-blue-50 p-3 sm:p-4 whitespace-pre-wrap"
              : "bg-slate-800 text-slate-200 p-3 sm:p-4 overflow-x-auto"
          }`}
        >
          {isUser ? (
            message.content
          ) : (
            <MarkdownRenderer accentColor="cyan">{message.content}</MarkdownRenderer>
          )}
        </div>
        {message.attachments && message.attachments.length > 0 && (
          <div className={`mt-2 flex flex-wrap gap-1.5 ${isUser ? "justify-end" : ""}`}>
            {message.attachments.map((f) => {
              const isImage = f.content_type?.startsWith("image/");
              return (
                <div
                  key={f.id}
                  className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] max-w-[220px]"
                >
                  {isImage ? (
                    <ImageIcon className="w-3 h-3 text-emerald-400 shrink-0" />
                  ) : (
                    <FileIcon className="w-3 h-3 text-emerald-400 shrink-0" />
                  )}
                  <span className="text-slate-300 truncate">{f.name}</span>
                  <span className="text-slate-600 shrink-0">{formatBytes(f.size)}</span>
                </div>
              );
            })}
          </div>
        )}
        {message.sources && message.sources.length > 0 && (
          <div className="mt-2 space-y-1">
            <div className="text-[10px] text-slate-500 uppercase font-semibold">
              Fuentes consultadas
            </div>
            {message.sources.map((s, i) => (
              <div
                key={i}
                className="text-[11px] bg-slate-900 border border-slate-800 rounded-lg p-2 text-slate-400"
              >
                <div className="font-semibold text-emerald-400 mb-0.5">{s.titulo}</div>
                <div className="line-clamp-2">{s.preview}</div>
              </div>
            ))}
          </div>
        )}
        {message.ts && (
          <div className={`text-[10px] text-slate-600 mt-1 ${isUser ? "text-right" : ""}`}>
            {formatearFecha(message.ts)}
          </div>
        )}
      </div>
    </div>
  );
}
