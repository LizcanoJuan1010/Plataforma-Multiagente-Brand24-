/* =================================================================
   Salud 360 – Medical Exams Module – API Client
   All fetch calls to the backend Exam endpoints
   ================================================================= */

import type {
  ExamCategory,
  ExamType,
  ExamParameter,
  MedicalExam,
  ExamResult,
  ExamResultForm,
  ExamCreateForm,
  ExamFile,
  ExamAlert,
  ExamSummary,
  TrendPoint,
  ExamIngestionResult,
  ConfirmIngestionData,
  ExamAppointmentRelation,
  ExamTimelineItem,
  ParameterTrendData,
  ConsolidatedSummary,
  ExamSuggestion,
  PatternAnalysis,
  ExamComparison,
  ExamAnalytics,
} from "./exam-types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/salud";

// ---- Generic helpers ----

async function request<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const url = `${API_BASE}${path}`;
  const res = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers as Record<string, string>),
    },
    ...options,
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `API Error ${res.status}: ${res.statusText} – ${body}`
    );
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}

function unwrapItems<T>(res: { items: T[] } | T[]): T[] {
  return Array.isArray(res) ? res : (res?.items ?? []);
}

function buildQuery(params: Record<string, unknown>): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      searchParams.set(key, String(value));
    }
  }
  const qs = searchParams.toString();
  return qs ? `?${qs}` : "";
}

// ================================================================
//  CATALOG
// ================================================================

export async function fetchExamCategories(): Promise<ExamCategory[]> {
  const res = await request<{ items: ExamCategory[] } | ExamCategory[]>(
    "/examenes/catalogo/categorias"
  );
  return unwrapItems(res);
}

export async function fetchExamTypes(
  categoria?: string
): Promise<ExamType[]> {
  const qs = buildQuery({ categoria });
  const res = await request<{ items: ExamType[] } | ExamType[]>(
    `/examenes/catalogo/tipos${qs}`
  );
  return unwrapItems(res);
}

export async function searchExamParameters(
  q: string
): Promise<ExamParameter[]> {
  const qs = buildQuery({ q });
  const res = await request<{ items: ExamParameter[] } | ExamParameter[]>(
    `/examenes/catalogo/parametros${qs}`
  );
  return unwrapItems(res);
}

export async function seedExamCatalog(): Promise<{ message: string }> {
  return request<{ message: string }>("/examenes/catalogo/seed", {
    method: "POST",
  });
}

// ================================================================
//  EXAMS CRUD
// ================================================================

export async function fetchExams(
  params: Record<string, unknown> = {}
): Promise<MedicalExam[]> {
  const qs = buildQuery(params);
  const res = await request<{ items: MedicalExam[] } | MedicalExam[]>(
    `/examenes${qs}`
  );
  return unwrapItems(res);
}

export async function createExam(
  data: ExamCreateForm
): Promise<MedicalExam> {
  const res = await request<{ ok: boolean; examen: MedicalExam } | MedicalExam>("/examenes", {
    method: "POST",
    body: JSON.stringify(data),
  });
  return (res as any).examen || res;
}

export async function fetchExam(id: string): Promise<MedicalExam> {
  const res = await request<{ ok: boolean; examen: MedicalExam } | MedicalExam>(`/examenes/${id}`);
  return (res as any).examen || res;
}

export async function updateExam(
  id: string,
  data: Partial<ExamCreateForm>
): Promise<MedicalExam> {
  const res = await request<{ ok: boolean; examen: MedicalExam } | MedicalExam>(`/examenes/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
  return (res as any).examen || res;
}

export async function deleteExam(id: string): Promise<void> {
  return request<void>(`/examenes/${id}`, {
    method: "DELETE",
  });
}

// ================================================================
//  EXAM RESULTS
// ================================================================

export async function fetchExamResults(
  examId: string
): Promise<ExamResult[]> {
  const res = await request<{ items: ExamResult[] } | ExamResult[]>(
    `/examenes/${examId}/resultados`
  );
  return unwrapItems(res);
}

export async function addExamResult(
  examId: string,
  data: ExamResultForm
): Promise<ExamResult> {
  return request<ExamResult>(`/examenes/${examId}/resultados`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateExamResult(
  examId: string,
  resultId: string,
  data: Partial<ExamResultForm>
): Promise<ExamResult> {
  return request<ExamResult>(`/examenes/${examId}/resultados/${resultId}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export async function validateExamResults(
  examId: string
): Promise<{ message: string }> {
  return request<{ message: string }>(
    `/examenes/${examId}/resultados/validar`,
    { method: "POST" }
  );
}

// ================================================================
//  EXAM FILES
// ================================================================

export async function uploadExamFile(
  examId: string,
  file: File
): Promise<ExamFile> {
  const formData = new FormData();
  formData.append("file", file);

  const url = `${API_BASE}/examenes/${examId}/archivos/upload`;
  const res = await fetch(url, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`API Error ${res.status}: ${res.statusText} – ${body}`);
  }

  return res.json();
}

// ================================================================
//  EXAM ALERTS
// ================================================================

export async function fetchExamAlerts(
  examId: string
): Promise<ExamAlert[]> {
  const res = await request<{ items: ExamAlert[] } | ExamAlert[]>(
    `/examenes/${examId}/alertas`
  );
  return unwrapItems(res);
}

// ================================================================
//  PATIENT-LEVEL ENDPOINTS
// ================================================================

export async function fetchPatientExams(
  pacienteId: string,
  params: Record<string, unknown> = {}
): Promise<MedicalExam[]> {
  const qs = buildQuery(params);
  const res = await request<{ items: MedicalExam[] } | MedicalExam[]>(
    `/pacientes/${pacienteId}/examenes${qs}`
  );
  return unwrapItems(res);
}

export async function fetchPatientExamSummary(
  pacienteId: string
): Promise<ExamSummary> {
  const res = await request<ExamSummary>(
    `/pacientes/${pacienteId}/examenes/resumen`
  );
  return {
    total_examenes: res?.total_examenes ?? 0,
    con_alertas: res?.con_alertas ?? 0,
    ultima_fecha: res?.ultima_fecha ?? "",
    por_categoria: res?.por_categoria ?? {},
  };
}

export async function fetchPatientExamTrends(
  pacienteId: string,
  parametro: string
): Promise<TrendPoint[]> {
  const qs = buildQuery({ parametro });
  const res = await request<{ items: TrendPoint[] } | TrendPoint[]>(
    `/pacientes/${pacienteId}/examenes/tendencias${qs}`
  );
  return unwrapItems(res);
}

export async function fetchPatientExamAlerts(
  pacienteId: string
): Promise<ExamAlert[]> {
  const res = await request<{ items: ExamAlert[] } | ExamAlert[]>(
    `/pacientes/${pacienteId}/examenes/alertas`
  );
  return unwrapItems(res);
}

// ================================================================
//  EXAM INGESTION (AI-powered upload)
// ================================================================

export async function ingestExamDocument(
  file: File,
  pacienteId: string,
): Promise<ExamIngestionResult> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("paciente_id", pacienteId);

  const url = `${API_BASE}/examenes/ingestar`;
  const res = await fetch(url, { method: "POST", body: formData });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Error ${res.status}: ${body}`);
  }
  return res.json();
}

export async function confirmIngestedExam(data: ConfirmIngestionData): Promise<MedicalExam> {
  const res = await request<{ ok: boolean; examen: MedicalExam }>("/examenes/confirmar-ingesta", {
    method: "POST",
    body: JSON.stringify(data),
  });
  return (res as any).examen || res;
}

// ================================================================
//  APPOINTMENT RELATIONS
// ================================================================

export async function linkExamAppointment(
  examId: string,
  citaId: string,
  tipoRelacion: string,
  notas?: string
): Promise<void> {
  return request<void>(`/examenes/${examId}/citas`, {
    method: "POST",
    body: JSON.stringify({ cita_id: citaId, tipo_relacion: tipoRelacion, notas: notas ?? "" }),
  });
}

export async function fetchExamAppointments(
  examId: string
): Promise<ExamAppointmentRelation[]> {
  const res = await request<{ items: ExamAppointmentRelation[] } | ExamAppointmentRelation[]>(
    `/examenes/${examId}/citas`
  );
  return unwrapItems(res);
}

// ================================================================
//  PATIENT EXAM TIMELINE
// ================================================================

export async function fetchPatientExamTimeline(
  pacienteId: string
): Promise<ExamTimelineItem[]> {
  const res = await request<{ items: ExamTimelineItem[] } | ExamTimelineItem[]>(
    `/pacientes/${pacienteId}/examenes/timeline`
  );
  return unwrapItems(res);
}

// ================================================================
//  ALL PARAMETER TRENDS
// ================================================================

export async function fetchAllParameterTrends(
  pacienteId: string
): Promise<Record<string, ParameterTrendData>> {
  return request<Record<string, ParameterTrendData>>(
    `/pacientes/${pacienteId}/examenes/tendencias/todos`
  );
}

// ================================================================
//  RAG FEED
// ================================================================

export async function feedExamToRAG(
  examId: string
): Promise<{ rag_document_id: string; chunks_created: number }> {
  return request<{ rag_document_id: string; chunks_created: number }>(
    `/examenes/${examId}/rag`,
    { method: "POST" }
  );
}

// ================================================================
//  MEDICATION INTERACTIONS
// ================================================================

export async function checkMedicationInteractions(
  examId: string
): Promise<ExamAlert[]> {
  const res = await request<{ items: ExamAlert[] } | ExamAlert[]>(
    `/examenes/${examId}/interacciones`
  );
  return unwrapItems(res);
}

// ================================================================
//  AI ADVANCED (Phase 4)
// ================================================================

export async function generateConsolidatedSummary(
  pacienteId: string
): Promise<ConsolidatedSummary> {
  return request<ConsolidatedSummary>(
    `/pacientes/${pacienteId}/examenes/resumen-consolidado`,
    { method: "POST" }
  );
}

export async function suggestExams(
  pacienteId: string
): Promise<ExamSuggestion[]> {
  const res = await request<{ items: ExamSuggestion[] } | ExamSuggestion[]>(
    `/pacientes/${pacienteId}/examenes/sugerencias`,
    { method: "POST" }
  );
  return unwrapItems(res);
}

export async function detectPatterns(
  pacienteId: string
): Promise<PatternAnalysis> {
  return request<PatternAnalysis>(
    `/pacientes/${pacienteId}/examenes/patrones`,
    { method: "POST" }
  );
}

export async function compareExams(
  examIdCurrent: string,
  examIdPrevious: string
): Promise<ExamComparison> {
  return request<ExamComparison>(
    `/examenes/comparar`,
    {
      method: "POST",
      body: JSON.stringify({ examen_actual: examIdCurrent, examen_anterior: examIdPrevious }),
    }
  );
}

export async function interpretExamResults(
  examId: string
): Promise<{ interpretacion: string }> {
  return request<{ interpretacion: string }>(
    `/examenes/${examId}/interpretar`,
    { method: "POST" }
  );
}

// ================================================================
//  ANALYTICS
// ================================================================

export async function fetchExamAnalytics(): Promise<ExamAnalytics> {
  return request<ExamAnalytics>("/examenes/analytics");
}

export async function fetchPatientExamAnalytics(
  pacienteId: string
): Promise<ExamAnalytics> {
  return request<ExamAnalytics>(
    `/pacientes/${pacienteId}/examenes/analytics`
  );
}

// ================================================================
//  PATIENT EXAM FILES
// ================================================================

export async function fetchPatientExamFiles(
  pacienteId: string
): Promise<any[]> {
  const res = await request<any>(`/pacientes/${pacienteId}/examenes/archivos`);
  return res?.archivos ?? [];
}

// ================================================================
//  MULTI-EXAM AI ANALYSIS
// ================================================================

export async function analyzeMultipleExams(
  pacienteId: string,
  examIds: string[],
  pregunta?: string
): Promise<any> {
  return request<any>(`/pacientes/${pacienteId}/examenes/analizar-ia`, {
    method: "POST",
    body: JSON.stringify({ exam_ids: examIds, pregunta }),
  });
}
