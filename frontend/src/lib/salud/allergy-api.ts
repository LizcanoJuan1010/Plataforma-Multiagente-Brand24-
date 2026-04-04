/* =================================================================
   Salud 360 – Allergy Module API client
   All fetch calls to the backend Allergy endpoints
   ================================================================= */

import type {
  PatientAllergy,
  PatientAllergyFormData,
  AllergyAlert,
  AllergyClinicalSummary,
  AllergyType,
  AllergenSubstance,
  ReactionType,
} from "./allergy-types";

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
//  PATIENT ALLERGIES
// ================================================================

export async function fetchPatientAllergies(
  pacienteId: string
): Promise<PatientAllergy[]> {
  const res = await request<{ items: PatientAllergy[] } | PatientAllergy[]>(
    `/pacientes/${pacienteId}/alergias`
  );
  return Array.isArray(res) ? res : (res?.items ?? []);
}

export async function createPatientAllergy(
  pacienteId: string,
  data: PatientAllergyFormData
): Promise<PatientAllergy> {
  return request<PatientAllergy>(
    `/pacientes/${pacienteId}/alergias`,
    {
      method: "POST",
      body: JSON.stringify(data),
    }
  );
}

export async function updatePatientAllergy(
  pacienteId: string,
  allergyId: string,
  data: Partial<PatientAllergyFormData>
): Promise<PatientAllergy> {
  return request<PatientAllergy>(
    `/pacientes/${pacienteId}/alergias/${allergyId}`,
    {
      method: "PATCH",
      body: JSON.stringify(data),
    }
  );
}

export async function updateAllergyEstado(
  pacienteId: string,
  allergyId: string,
  estado: string,
  motivo?: string
): Promise<void> {
  return request<void>(
    `/pacientes/${pacienteId}/alergias/${allergyId}/estado`,
    {
      method: "PATCH",
      body: JSON.stringify({ estado, motivo }),
    }
  );
}

export async function fetchAllergyAlerts(
  pacienteId: string
): Promise<AllergyAlert[]> {
  const res = await request<{ items: AllergyAlert[] } | AllergyAlert[]>(
    `/pacientes/${pacienteId}/alergias/alertas`
  );
  return Array.isArray(res) ? res : (res?.items ?? []);
}

export async function fetchAllergySummary(
  pacienteId: string
): Promise<AllergyClinicalSummary> {
  const res = await request<AllergyClinicalSummary>(
    `/pacientes/${pacienteId}/alergias/resumen`
  );
  // Ensure all expected fields have defaults
  return {
    total_alergias_activas: res?.total_alergias_activas ?? 0,
    tiene_anafilaxia: res?.tiene_anafilaxia ?? false,
    tiene_epipen: res?.tiene_epipen ?? false,
    alergias_por_tipo: res?.alergias_por_tipo ?? {},
    alertas_activas: res?.alertas_activas ?? 0,
    sustancias_criticas: res?.sustancias_criticas ?? [],
  };
}

// ================================================================
//  CATALOG
// ================================================================

export async function fetchAllergyTypes(): Promise<AllergyType[]> {
  const res = await request<{ items: AllergyType[] } | AllergyType[]>("/alergias/catalogo/tipos");
  return Array.isArray(res) ? res : (res?.items ?? []);
}

export async function searchSubstances(
  query: string,
  tipo?: string
): Promise<AllergenSubstance[]> {
  const qs = buildQuery({ q: query, tipo });
  const res = await request<{ items: AllergenSubstance[] } | AllergenSubstance[]>(`/alergias/catalogo/sustancias${qs}`);
  return Array.isArray(res) ? res : (res?.items ?? []);
}

export async function fetchSubstanceDetail(
  sustanciaId: string
): Promise<AllergenSubstance> {
  return request<AllergenSubstance>(
    `/alergias/catalogo/sustancias/${sustanciaId}`
  );
}

export async function fetchReactionTypes(): Promise<ReactionType[]> {
  const res = await request<{ items: ReactionType[] } | ReactionType[]>("/alergias/catalogo/reacciones");
  return Array.isArray(res) ? res : (res?.items ?? []);
}

export async function seedCatalog(): Promise<{ message: string }> {
  return request<{ message: string }>("/alergias/catalogo/seed", {
    method: "POST",
  });
}
