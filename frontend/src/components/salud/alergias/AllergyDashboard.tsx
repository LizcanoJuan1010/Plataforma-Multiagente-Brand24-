"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Plus,
  Loader2,
  AlertTriangle,
  Filter,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  Search,
} from "lucide-react";
import type {
  PatientAllergy,
  AllergyAlert,
  AllergyClinicalSummary,
} from "@/lib/salud/allergy-types";
import {
  fetchPatientAllergies,
  fetchAllergyAlerts,
  fetchAllergySummary,
  updateAllergyEstado,
} from "@/lib/salud/allergy-api";
import {
  SEVERIDAD_OPTIONS,
  ESTADO_ALERGIA_OPTIONS,
} from "@/lib/salud/allergy-constants";
import { TIPOS_ALERGIA_OPTIONS } from "@/lib/salud/constants";
import AllergyCard from "./AllergyCard";
import AllergyForm from "./AllergyForm";
import AllergyAlertBanner from "./AllergyAlertBanner";

interface AllergyDashboardProps {
  pacienteId: string;
}

const EMPTY_SUMMARY: AllergyClinicalSummary = {
  total_alergias_activas: 0,
  tiene_anafilaxia: false,
  tiene_epipen: false,
  alergias_por_tipo: {},
  alertas_activas: 0,
  sustancias_criticas: [],
};

export default function AllergyDashboard({ pacienteId }: AllergyDashboardProps) {
  const [allergies, setAllergies] = useState<PatientAllergy[]>([]);
  const [alerts, setAlerts] = useState<AllergyAlert[]>([]);
  const [summary, setSummary] = useState<AllergyClinicalSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Filters
  const [filterTipo, setFilterTipo] = useState("");
  const [filterSeveridad, setFilterSeveridad] = useState("");
  const [filterEstado, setFilterEstado] = useState("activa");
  const [searchQuery, setSearchQuery] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  // Inactive/resolved section
  const [showInactive, setShowInactive] = useState(false);

  // Form modal
  const [showForm, setShowForm] = useState(false);
  const [editingAllergy, setEditingAllergy] = useState<PatientAllergy | undefined>(undefined);

  const selectCls =
    "bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-blue-500 transition-colors appearance-none";

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [allData, alertData, summaryData] = await Promise.allSettled([
        fetchPatientAllergies(pacienteId),
        fetchAllergyAlerts(pacienteId),
        fetchAllergySummary(pacienteId),
      ]);
      if (allData.status === "fulfilled") setAllergies(allData.value);
      if (alertData.status === "fulfilled") setAlerts(alertData.value);
      if (summaryData.status === "fulfilled") setSummary(summaryData.value);

      if (allData.status === "rejected") {
        throw allData.reason;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar alergias");
    } finally {
      setLoading(false);
    }
  }, [pacienteId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Filter active allergies
  const activeAllergies = useMemo(() => {
    return allergies
      .filter((a) => a.estado === "activa" || a.estado === "en_evaluacion")
      .filter((a) => !filterTipo || a.tipo_alergia === filterTipo)
      .filter((a) => !filterSeveridad || a.severidad === filterSeveridad)
      .filter(
        (a) =>
          !searchQuery ||
          a.sustancia_nombre.toLowerCase().includes(searchQuery.toLowerCase())
      );
  }, [allergies, filterTipo, filterSeveridad, searchQuery]);

  // Inactive / resolved allergies
  const inactiveAllergies = useMemo(() => {
    return allergies.filter(
      (a) => a.estado === "inactiva" || a.estado === "resuelta"
    );
  }, [allergies]);

  const handleEdit = (allergy: PatientAllergy) => {
    setEditingAllergy(allergy);
    setShowForm(true);
  };

  const handleDeactivate = async (allergy: PatientAllergy) => {
    const motivo = window.prompt("Motivo de desactivacion (opcional):");
    if (motivo === null) return; // Cancelled
    try {
      await updateAllergyEstado(pacienteId, allergy.id, "inactiva", motivo || undefined);
      await loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error al desactivar");
    }
  };

  const handleFormClose = () => {
    setShowForm(false);
    setEditingAllergy(undefined);
  };

  const handleFormSaved = () => {
    handleFormClose();
    loadData();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 size={24} className="animate-spin text-blue-400" />
        <span className="text-sm text-slate-400 ml-3">Cargando alergias...</span>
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
          onClick={loadData}
          className="mt-3 px-4 py-2 rounded-lg bg-slate-800 text-sm text-slate-300 hover:bg-slate-700 transition-colors"
        >
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Alert banner */}
      <AllergyAlertBanner alerts={alerts} summary={summary} />

      {/* Header with actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldAlert size={18} className="text-blue-400" />
          <h2 className="text-lg font-bold text-slate-100">
            Alergias
          </h2>
          <span className="text-xs text-slate-500">
            ({activeAllergies.length} activa{activeAllergies.length !== 1 ? "s" : ""})
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
              showFilters
                ? "border-blue-500/50 bg-blue-500/10 text-blue-400"
                : "border-slate-700 text-slate-400 hover:text-slate-200 hover:border-slate-600"
            }`}
          >
            <Filter size={12} />
            Filtros
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingAllergy(undefined);
              setShowForm(true);
            }}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors"
          >
            <Plus size={14} />
            Agregar Alergia
          </button>
        </div>
      </div>

      {/* Filters */}
      {showFilters && (
        <div className="flex flex-wrap items-center gap-3 p-3 rounded-lg border border-slate-800 bg-slate-950/60">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
              placeholder="Buscar por sustancia..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <select
            className={selectCls}
            value={filterTipo}
            onChange={(e) => setFilterTipo(e.target.value)}
          >
            <option value="">Todos los tipos</option>
            {TIPOS_ALERGIA_OPTIONS.map((t) => (
              <option key={t.codigo} value={t.codigo}>
                {t.nombre}
              </option>
            ))}
          </select>
          <select
            className={selectCls}
            value={filterSeveridad}
            onChange={(e) => setFilterSeveridad(e.target.value)}
          >
            <option value="">Todas las severidades</option>
            {SEVERIDAD_OPTIONS.map((s) => (
              <option key={s.codigo} value={s.codigo}>
                {s.nombre}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setFilterTipo("");
              setFilterSeveridad("");
              setSearchQuery("");
            }}
            className="text-[10px] text-slate-500 hover:text-slate-300 transition-colors"
          >
            Limpiar filtros
          </button>
        </div>
      )}

      {/* Active allergies grid */}
      {activeAllergies.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-10 text-center">
          <ShieldAlert size={32} className="text-slate-600 mx-auto mb-3" />
          <p className="text-sm text-slate-400 font-medium">
            {allergies.length === 0
              ? "No hay alergias registradas"
              : "No hay alergias que coincidan con los filtros"}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {allergies.length === 0
              ? "Agregue la primera alergia del paciente"
              : "Ajuste los filtros para ver mas resultados"}
          </p>
          {allergies.length === 0 && (
            <button
              type="button"
              onClick={() => {
                setEditingAllergy(undefined);
                setShowForm(true);
              }}
              className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
            >
              <Plus size={14} />
              Agregar Alergia
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {activeAllergies.map((allergy) => (
            <AllergyCard
              key={allergy.id}
              allergy={allergy}
              onEdit={handleEdit}
              onDeactivate={handleDeactivate}
            />
          ))}
        </div>
      )}

      {/* Inactive / Resolved section */}
      {inactiveAllergies.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/30 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowInactive(!showInactive)}
            className="flex items-center justify-between w-full px-4 py-3 hover:bg-slate-800/30 transition-colors"
          >
            <span className="text-xs font-semibold text-slate-500">
              Alergias inactivas / resueltas ({inactiveAllergies.length})
            </span>
            {showInactive ? (
              <ChevronUp size={14} className="text-slate-500" />
            ) : (
              <ChevronDown size={14} className="text-slate-500" />
            )}
          </button>
          {showInactive && (
            <div className="px-4 pb-4 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {inactiveAllergies.map((allergy) => (
                  <div key={allergy.id} className="opacity-60">
                    <AllergyCard allergy={allergy} onEdit={handleEdit} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Form modal */}
      {showForm && (
        <AllergyForm
          pacienteId={pacienteId}
          initialData={editingAllergy}
          onClose={handleFormClose}
          onSaved={handleFormSaved}
        />
      )}
    </div>
  );
}
