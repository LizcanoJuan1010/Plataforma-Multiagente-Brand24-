/* =================================================================
   Salud 360 – API client functions
   All fetch calls to the backend Patient Registration endpoints
   ================================================================= */

import type {
  Paciente,
  PacienteCreate,
  PacienteUpdate,
  PaginatedResponse,
  Contacto,
  ContactoCreate,
  Alergia,
  AlergiaCreate,
  Condicion,
  CondicionCreate,
  Medicamento,
  MedicamentoCreate,
  Antecedente,
  AntecedenteCreate,
  Consentimiento,
  ConsentimientoCreate,
  Adjunto,
  TimelineEntry,
  AuditoriaEntry,
  CatalogItem,
} from "./types";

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
//  PACIENTES
// ================================================================

export async function fetchPacientes(params: {
  search?: string;
  estado?: string;
  page?: number;
  limit?: number;
} = {}): Promise<PaginatedResponse<Paciente>> {
  const qs = buildQuery(params);
  return request<PaginatedResponse<Paciente>>(`/pacientes${qs}`);
}

export async function fetchPaciente(id: string): Promise<Paciente> {
  return request<Paciente>(`/pacientes/${id}`);
}

export async function createPaciente(
  data: PacienteCreate
): Promise<Paciente> {
  return request<Paciente>("/pacientes", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updatePaciente(
  id: string,
  data: PacienteUpdate
): Promise<Paciente> {
  return request<Paciente>(`/pacientes/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export async function updateEstadoPaciente(
  id: string,
  estado: string
): Promise<void> {
  return request<void>(`/pacientes/${id}/estado`, {
    method: "PATCH",
    body: JSON.stringify({ estado }),
  });
}

export async function checkDuplicados(params: {
  tipo_documento?: string;
  numero_documento?: string;
  primer_nombre?: string;
  primer_apellido?: string;
}): Promise<Paciente[]> {
  const qs = buildQuery(params);
  return request<Paciente[]>(`/pacientes/duplicados${qs}`);
}

// ================================================================
//  CONTACTOS
// ================================================================

export async function fetchContactos(
  pacienteId: string
): Promise<Contacto[]> {
  return request<Contacto[]>(`/pacientes/${pacienteId}/contactos`);
}

export async function createContacto(
  pacienteId: string,
  data: ContactoCreate
): Promise<Contacto> {
  return request<Contacto>(`/pacientes/${pacienteId}/contactos`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateContacto(
  pacienteId: string,
  contactoId: string,
  data: Partial<ContactoCreate>
): Promise<Contacto> {
  return request<Contacto>(
    `/pacientes/${pacienteId}/contactos/${contactoId}`,
    {
      method: "PATCH",
      body: JSON.stringify(data),
    }
  );
}

export async function deleteContacto(
  pacienteId: string,
  contactoId: string
): Promise<void> {
  return request<void>(
    `/pacientes/${pacienteId}/contactos/${contactoId}`,
    { method: "DELETE" }
  );
}

// ================================================================
//  ALERGIAS
// ================================================================

export async function fetchAlergias(
  pacienteId: string
): Promise<Alergia[]> {
  return request<Alergia[]>(`/pacientes/${pacienteId}/alergias`);
}

export async function createAlergia(
  pacienteId: string,
  data: AlergiaCreate
): Promise<Alergia> {
  return request<Alergia>(`/pacientes/${pacienteId}/alergias`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateAlergia(
  pacienteId: string,
  alergiaId: string,
  data: Partial<AlergiaCreate>
): Promise<Alergia> {
  return request<Alergia>(
    `/pacientes/${pacienteId}/alergias/${alergiaId}`,
    {
      method: "PATCH",
      body: JSON.stringify(data),
    }
  );
}

export async function deleteAlergia(
  pacienteId: string,
  alergiaId: string
): Promise<void> {
  return request<void>(
    `/pacientes/${pacienteId}/alergias/${alergiaId}`,
    { method: "DELETE" }
  );
}

// ================================================================
//  CONDICIONES
// ================================================================

export async function fetchCondiciones(
  pacienteId: string
): Promise<Condicion[]> {
  return request<Condicion[]>(`/pacientes/${pacienteId}/condiciones`);
}

export async function createCondicion(
  pacienteId: string,
  data: CondicionCreate
): Promise<Condicion> {
  return request<Condicion>(`/pacientes/${pacienteId}/condiciones`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateCondicion(
  pacienteId: string,
  condicionId: string,
  data: Partial<CondicionCreate>
): Promise<Condicion> {
  return request<Condicion>(
    `/pacientes/${pacienteId}/condiciones/${condicionId}`,
    {
      method: "PATCH",
      body: JSON.stringify(data),
    }
  );
}

export async function deleteCondicion(
  pacienteId: string,
  condicionId: string
): Promise<void> {
  return request<void>(
    `/pacientes/${pacienteId}/condiciones/${condicionId}`,
    { method: "DELETE" }
  );
}

// ================================================================
//  MEDICAMENTOS
// ================================================================

export async function fetchMedicamentos(
  pacienteId: string
): Promise<Medicamento[]> {
  return request<Medicamento[]>(
    `/pacientes/${pacienteId}/medicamentos`
  );
}

export async function createMedicamento(
  pacienteId: string,
  data: MedicamentoCreate
): Promise<Medicamento> {
  return request<Medicamento>(
    `/pacientes/${pacienteId}/medicamentos`,
    {
      method: "POST",
      body: JSON.stringify(data),
    }
  );
}

export async function updateMedicamento(
  pacienteId: string,
  medicamentoId: string,
  data: Partial<MedicamentoCreate>
): Promise<Medicamento> {
  return request<Medicamento>(
    `/pacientes/${pacienteId}/medicamentos/${medicamentoId}`,
    {
      method: "PATCH",
      body: JSON.stringify(data),
    }
  );
}

export async function deleteMedicamento(
  pacienteId: string,
  medicamentoId: string
): Promise<void> {
  return request<void>(
    `/pacientes/${pacienteId}/medicamentos/${medicamentoId}`,
    { method: "DELETE" }
  );
}

// ================================================================
//  ANTECEDENTES
// ================================================================

export async function fetchAntecedentes(
  pacienteId: string
): Promise<Antecedente[]> {
  return request<Antecedente[]>(
    `/pacientes/${pacienteId}/antecedentes`
  );
}

export async function createAntecedente(
  pacienteId: string,
  data: AntecedenteCreate
): Promise<Antecedente> {
  return request<Antecedente>(
    `/pacientes/${pacienteId}/antecedentes`,
    {
      method: "POST",
      body: JSON.stringify(data),
    }
  );
}

export async function deleteAntecedente(
  pacienteId: string,
  antecedenteId: string
): Promise<void> {
  return request<void>(
    `/pacientes/${pacienteId}/antecedentes/${antecedenteId}`,
    { method: "DELETE" }
  );
}

// ================================================================
//  CONSENTIMIENTOS
// ================================================================

export async function fetchConsentimientos(
  pacienteId: string
): Promise<Consentimiento[]> {
  return request<Consentimiento[]>(
    `/pacientes/${pacienteId}/consentimientos`
  );
}

export async function createConsentimiento(
  pacienteId: string,
  data: ConsentimientoCreate
): Promise<Consentimiento> {
  return request<Consentimiento>(
    `/pacientes/${pacienteId}/consentimientos`,
    {
      method: "POST",
      body: JSON.stringify(data),
    }
  );
}

export async function deleteConsentimiento(
  pacienteId: string,
  consentimientoId: string
): Promise<void> {
  return request<void>(
    `/pacientes/${pacienteId}/consentimientos/${consentimientoId}`,
    { method: "DELETE" }
  );
}

// ================================================================
//  ADJUNTOS
// ================================================================

export async function fetchAdjuntos(
  pacienteId: string
): Promise<Adjunto[]> {
  return request<Adjunto[]>(`/pacientes/${pacienteId}/adjuntos`);
}

export async function uploadAdjunto(
  pacienteId: string,
  formData: FormData
): Promise<Adjunto> {
  const url = `${API_BASE}/pacientes/${pacienteId}/adjuntos`;
  const res = await fetch(url, {
    method: "POST",
    body: formData,
  });
  if (!res.ok) {
    throw new Error(`Upload failed: ${res.status}`);
  }
  return res.json();
}

export async function deleteAdjunto(
  pacienteId: string,
  adjuntoId: string
): Promise<void> {
  return request<void>(
    `/pacientes/${pacienteId}/adjuntos/${adjuntoId}`,
    { method: "DELETE" }
  );
}

// ================================================================
//  TIMELINE & AUDITORIA
// ================================================================

export async function fetchTimeline(
  pacienteId: string
): Promise<TimelineEntry[]> {
  return request<TimelineEntry[]>(
    `/pacientes/${pacienteId}/timeline`
  );
}

export async function fetchAuditoria(
  pacienteId: string
): Promise<AuditoriaEntry[]> {
  return request<AuditoriaEntry[]>(
    `/pacientes/${pacienteId}/auditoria`
  );
}

// ================================================================
//  CATALOGOS
// ================================================================

export async function fetchCatalogo(
  tipo: string
): Promise<CatalogItem[]> {
  return request<CatalogItem[]>(`/catalogos/${tipo}`);
}
