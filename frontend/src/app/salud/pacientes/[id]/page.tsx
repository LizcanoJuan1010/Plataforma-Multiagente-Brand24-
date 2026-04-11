"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, Loader2, Bot } from "lucide-react";
import type { Paciente } from "@/lib/salud/types";
import type { AllergyAlert, AllergyClinicalSummary } from "@/lib/salud/allergy-types";
import { fetchPaciente } from "@/lib/salud/api";
import { fetchAllergyAlerts, fetchAllergySummary } from "@/lib/salud/allergy-api";
import PatientSummary from "@/components/salud/pacientes/PatientSummary";
import AllergyAlertBanner from "@/components/salud/alergias/AllergyAlertBanner";

export default function PacienteDetailPage() {
  const params = useParams();
  const id = params?.id as string;

  const [paciente, setPaciente] = useState<Paciente | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Allergy alerts state
  const [allergyAlerts, setAllergyAlerts] = useState<AllergyAlert[]>([]);
  const [allergySummary, setAllergySummary] = useState<AllergyClinicalSummary | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);

    fetchPaciente(id)
      .then((data) => {
        if (!cancelled) setPaciente(data);
      })
      .catch((err) => {
        if (!cancelled)
          setError(
            err instanceof Error ? err.message : "Error al cargar el paciente"
          );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    // Load allergy alerts in parallel (non-blocking)
    Promise.allSettled([
      fetchAllergyAlerts(id),
      fetchAllergySummary(id),
    ]).then(([alertsResult, summaryResult]) => {
      if (cancelled) return;
      if (alertsResult.status === "fulfilled") setAllergyAlerts(alertsResult.value);
      if (summaryResult.status === "fulfilled") setAllergySummary(summaryResult.value);
    });

    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 size={32} className="animate-spin text-blue-400" />
      </div>
    );
  }

  if (error || !paciente) {
    return (
      <div className="p-6 max-w-4xl mx-auto text-center py-20">
        <p className="text-rose-400 text-sm mb-4">
          {error || "Paciente no encontrado"}
        </p>
        <Link
          href="/salud/pacientes"
          className="text-sm text-blue-400 hover:text-blue-300 font-semibold"
        >
          Volver a la lista de pacientes
        </Link>
      </div>
    );
  }

  const showAllergyBanner =
    allergySummary &&
    (allergySummary.tiene_anafilaxia ||
      allergySummary.tiene_epipen ||
      (allergySummary.sustancias_criticas?.length ?? 0) > 0 ||
      allergyAlerts.some(
        (a) => a.nivel_alerta === "critical" || a.nivel_alerta === "high"
      ));

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Breadcrumb + actions */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Link
            href="/salud/pacientes"
            className="flex items-center gap-1 text-sm text-slate-400 hover:text-blue-400 transition-colors"
          >
            <ChevronLeft size={16} />
            Pacientes
          </Link>
          <span className="text-slate-600">/</span>
          <span className="text-sm text-slate-300 font-medium">
            {paciente.primer_nombre} {paciente.primer_apellido}
          </span>
        </div>
        <Link
          href={`/salud/asistente?paciente=${paciente.id}`}
          className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 rounded-lg text-white text-sm font-semibold transition-colors shadow-lg shadow-emerald-900/30"
        >
          <Bot size={16} />
          Abrir en Asistente IA
        </Link>
      </div>

      {/* Allergy Alert Banner (above everything if critical) */}
      {showAllergyBanner && allergySummary && (
        <AllergyAlertBanner
          alerts={allergyAlerts.filter(
            (a) => a.nivel_alerta === "critical" || a.nivel_alerta === "high"
          )}
          summary={allergySummary}
        />
      )}

      {/* Patient Summary (includes tabs with Alergias) */}
      <PatientSummary paciente={paciente} />
    </div>
  );
}
