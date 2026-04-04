"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, Loader2, Database } from "lucide-react";
import type { Paciente } from "@/lib/salud/types";
import { fetchPaciente } from "@/lib/salud/api";
import { seedCatalog } from "@/lib/salud/allergy-api";
import AllergyDashboard from "@/components/salud/alergias/AllergyDashboard";

export default function PacienteAlergiasPage() {
  const params = useParams();
  const id = params?.id as string;

  const [paciente, setPaciente] = useState<Paciente | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState("");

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
          setError(err instanceof Error ? err.message : "Error al cargar el paciente");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  const handleSeedCatalog = async () => {
    setSeeding(true);
    setSeedMessage("");
    try {
      const result = await seedCatalog();
      setSeedMessage(result.message || "Catalogo sembrado exitosamente");
    } catch (err) {
      setSeedMessage(err instanceof Error ? err.message : "Error al sembrar catalogo");
    } finally {
      setSeeding(false);
    }
  };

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
        <p className="text-rose-400 text-sm mb-4">{error || "Paciente no encontrado"}</p>
        <Link
          href="/salud/pacientes"
          className="text-sm text-blue-400 hover:text-blue-300 font-semibold"
        >
          Volver a la lista de pacientes
        </Link>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2">
        <Link
          href="/salud/pacientes"
          className="flex items-center gap-1 text-sm text-slate-400 hover:text-blue-400 transition-colors"
        >
          <ChevronLeft size={16} />
          Pacientes
        </Link>
        <span className="text-slate-600">/</span>
        <Link
          href={`/salud/pacientes/${id}`}
          className="text-sm text-slate-400 hover:text-blue-400 transition-colors"
        >
          {paciente.primer_nombre} {paciente.primer_apellido}
        </Link>
        <span className="text-slate-600">/</span>
        <span className="text-sm text-slate-300 font-medium">Alergias</span>
      </div>

      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-100">
            Gestion de Alergias
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            {paciente.primer_nombre} {paciente.primer_apellido} &middot; {paciente.tipo_documento} {paciente.numero_documento}
          </p>
        </div>

        {/* Admin: Seed Catalog */}
        <div className="flex items-center gap-3">
          {seedMessage && (
            <span className="text-xs text-slate-400">{seedMessage}</span>
          )}
          <button
            type="button"
            onClick={handleSeedCatalog}
            disabled={seeding}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-semibold text-slate-400 hover:text-slate-200 hover:border-slate-600 disabled:opacity-50 transition-colors"
            title="Sembrar catalogo de sustancias (admin)"
          >
            {seeding ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              <Database size={12} />
            )}
            Sembrar Catalogo
          </button>
        </div>
      </div>

      {/* Dashboard */}
      <AllergyDashboard pacienteId={id} />
    </div>
  );
}
