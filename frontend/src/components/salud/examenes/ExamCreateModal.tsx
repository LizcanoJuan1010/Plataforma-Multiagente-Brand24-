"use client";

import React, { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  ChevronRight,
  ChevronLeft,
  Save,
  Loader2,
  Plus,
  Trash2,
  Search,
  AlertTriangle,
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
  CheckCircle2,
} from "lucide-react";
import type {
  ExamCategory,
  ExamType,
  ExamParameter,
  ExamCreateForm,
  ExamResultForm,
  MedicalExam,
} from "@/lib/salud/exam-types";
import {
  fetchExamCategories,
  fetchExamTypes,
  searchExamParameters,
  createExam,
  addExamResult,
} from "@/lib/salud/exam-api";
import { CATEGORIA_ICONS, ESTADO_VALOR_COLORS } from "@/lib/salud/exam-constants";

interface ExamCreateModalProps {
  pacienteId: string;
  onClose: () => void;
  onCreated: (exam: MedicalExam) => void;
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

const STEPS = [
  { key: "categoria", label: "Categoria" },
  { key: "tipo", label: "Tipo de Examen" },
  { key: "detalles", label: "Detalles" },
  { key: "resultados", label: "Resultados" },
];

const inputCls =
  "w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors";

function calcEstadoValor(
  valor: number,
  rMin: number,
  rMax: number
): string {
  if (rMin === 0 && rMax === 0) return "normal";
  const range = rMax - rMin;
  if (range <= 0) return "normal";
  const critMargin = range * 0.2;
  if (valor < rMin - critMargin) return "critico_bajo";
  if (valor < rMin) return "bajo";
  if (valor > rMax + critMargin) return "critico_alto";
  if (valor > rMax) return "alto";
  return "normal";
}

interface ResultRowLocal extends ExamResultForm {
  _key: string;
  _estado: string;
}

export default function ExamCreateModal({
  pacienteId,
  onClose,
  onCreated,
}: ExamCreateModalProps) {
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Catalog data
  const [categories, setCategories] = useState<ExamCategory[]>([]);
  const [examTypes, setExamTypes] = useState<ExamType[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  // Form state
  const [selectedCategoria, setSelectedCategoria] = useState("");
  const [selectedTipo, setSelectedTipo] = useState("");
  const [tipoSearch, setTipoSearch] = useState("");
  const [form, setForm] = useState<Omit<ExamCreateForm, "paciente_id" | "categoria_codigo" | "tipo_examen_codigo">>({
    nombre_examen: "",
    fecha_realizacion: "",
    fecha_resultado: "",
    profesional_solicitante: "",
    institucion_realizacion: "",
    observaciones_medico: "",
  });

  // Results
  const [results, setResults] = useState<ResultRowLocal[]>([]);
  const [paramSearch, setParamSearch] = useState("");
  const [paramResults, setParamResults] = useState<ExamParameter[]>([]);
  const [searchingParams, setSearchingParams] = useState(false);

  // Load categories on mount
  useEffect(() => {
    setLoadingCatalog(true);
    fetchExamCategories()
      .then(setCategories)
      .catch(() => {
        // Fallback categories
        setCategories([
          { codigo: "laboratorio", nombre: "Laboratorio", descripcion: "Examenes de laboratorio clinico", icono: "TestTubes", color: "purple" },
          { codigo: "imagenologia", nombre: "Imagenologia", descripcion: "Radiografias, ecografias, TAC, resonancia", icono: "Scan", color: "cyan" },
          { codigo: "cardiologia", nombre: "Cardiologia", descripcion: "Electrocardiograma, ecocardiograma", icono: "HeartPulse", color: "rose" },
          { codigo: "neurologia", nombre: "Neurologia", descripcion: "Electroencefalograma, estudios neurologicos", icono: "Brain", color: "indigo" },
          { codigo: "oftalmologia", nombre: "Oftalmologia", descripcion: "Examenes oculares", icono: "Eye", color: "sky" },
          { codigo: "patologia", nombre: "Patologia", descripcion: "Biopsias y estudios patologicos", icono: "Microscope", color: "pink" },
          { codigo: "genetica", nombre: "Genetica", descripcion: "Examenes geneticos y moleculares", icono: "Dna", color: "emerald" },
          { codigo: "otro", nombre: "Otro", descripcion: "Otros examenes medicos", icono: "FileText", color: "slate" },
        ]);
      })
      .finally(() => setLoadingCatalog(false));
  }, []);

  // Load exam types when category changes
  useEffect(() => {
    if (!selectedCategoria) return;
    setLoadingCatalog(true);
    fetchExamTypes(selectedCategoria)
      .then(setExamTypes)
      .catch(() => setExamTypes([]))
      .finally(() => setLoadingCatalog(false));
  }, [selectedCategoria]);

  // Parameter search
  useEffect(() => {
    if (paramSearch.length < 2) {
      setParamResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingParams(true);
      try {
        const res = await searchExamParameters(paramSearch);
        setParamResults(res);
      } catch {
        setParamResults([]);
      } finally {
        setSearchingParams(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [paramSearch]);

  const updateForm = useCallback(
    (updates: Partial<typeof form>) => {
      setForm((prev) => ({ ...prev, ...updates }));
    },
    []
  );

  const addResultRow = (param?: ExamParameter) => {
    const newRow: ResultRowLocal = {
      _key: `${Date.now()}-${Math.random()}`,
      _estado: "normal",
      parametro_codigo: param?.codigo ?? "",
      parametro_nombre: param?.nombre ?? "",
      valor: "",
      unidad: param?.unidad_principal ?? "",
      rango_min: param?.rangos_referencia?.[0]?.rango_min ?? "",
      rango_max: param?.rangos_referencia?.[0]?.rango_max ?? "",
    };
    setResults((prev) => [...prev, newRow]);
    setParamSearch("");
    setParamResults([]);
  };

  const updateResult = (key: string, updates: Partial<ResultRowLocal>) => {
    setResults((prev) =>
      prev.map((r) => {
        if (r._key !== key) return r;
        const updated = { ...r, ...updates };
        // Auto-calculate estado
        const val = Number(updated.valor);
        const rMin = Number(updated.rango_min);
        const rMax = Number(updated.rango_max);
        if (!isNaN(val) && !isNaN(rMin) && !isNaN(rMax)) {
          updated._estado = calcEstadoValor(val, rMin, rMax);
        }
        return updated;
      })
    );
  };

  const removeResult = (key: string) => {
    setResults((prev) => prev.filter((r) => r._key !== key));
  };

  // Navigation
  const goNext = () => {
    if (step === 0 && !selectedCategoria) {
      setError("Seleccione una categoria");
      return;
    }
    if (step === 1 && !selectedTipo && !form.nombre_examen) {
      setError("Seleccione un tipo de examen o ingrese un nombre");
      return;
    }
    setError("");
    if (step < STEPS.length - 1) {
      setDirection(1);
      setStep(step + 1);
    }
  };

  const goPrev = () => {
    setError("");
    if (step > 0) {
      setDirection(-1);
      setStep(step - 1);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setError("");

    try {
      const selectedType = examTypes.find((t) => t.codigo === selectedTipo);

      const examData: ExamCreateForm = {
        paciente_id: pacienteId,
        categoria_codigo: selectedCategoria,
        tipo_examen_codigo: selectedTipo,
        nombre_examen:
          form.nombre_examen || selectedType?.nombre || selectedCategoria,
        fecha_realizacion: form.fecha_realizacion,
        fecha_resultado: form.fecha_resultado,
        profesional_solicitante: form.profesional_solicitante,
        institucion_realizacion: form.institucion_realizacion,
        observaciones_medico: form.observaciones_medico,
      };

      const exam = await createExam(examData);

      // Add results
      for (const r of results) {
        if (!r.parametro_nombre && !r.parametro_codigo) continue;
        await addExamResult(exam.id, {
          parametro_codigo: r.parametro_codigo,
          parametro_nombre: r.parametro_nombre,
          valor: Number(r.valor) || 0,
          unidad: r.unidad,
          rango_min: Number(r.rango_min) || 0,
          rango_max: Number(r.rango_max) || 0,
        });
      }

      onCreated(exam);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error al crear el examen"
      );
    } finally {
      setSaving(false);
    }
  };

  const variants = {
    enter: (d: number) => ({ x: d > 0 ? 300 : -300, opacity: 0 }),
    center: { x: 0, opacity: 1 },
    exit: (d: number) => ({ x: d > 0 ? -300 : 300, opacity: 0 }),
  };

  const filteredTypes = examTypes.filter(
    (t) =>
      !tipoSearch ||
      t.nombre.toLowerCase().includes(tipoSearch.toLowerCase()) ||
      t.codigo.toLowerCase().includes(tipoSearch.toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        transition={{ duration: 0.2 }}
        className="w-full max-w-2xl max-h-[90vh] bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-100">
              Nuevo Examen Medico
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Paso {step + 1} de {STEPS.length}: {STEPS[step].label}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-300 hover:bg-slate-800 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Step indicators */}
        <div className="flex items-center gap-1 px-6 pt-4">
          {STEPS.map((s, i) => (
            <div key={s.key} className="flex-1">
              <div
                className={`w-full h-1 rounded-full transition-colors ${
                  i <= step ? "bg-blue-500" : "bg-slate-800"
                }`}
              />
            </div>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 relative">
          {error && (
            <div className="mb-4 flex items-center gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30">
              <AlertTriangle size={14} className="text-rose-400 shrink-0" />
              <p className="text-xs text-rose-400">{error}</p>
            </div>
          )}

          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={step}
              custom={direction}
              variants={variants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.25, ease: "easeInOut" }}
            >
              {/* Step 1: Category selection */}
              {step === 0 && (
                <div className="space-y-4">
                  <label className="block text-xs font-semibold text-slate-400 mb-2">
                    Seleccione la Categoria del Examen
                  </label>
                  {loadingCatalog ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 size={20} className="animate-spin text-blue-400" />
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {categories.map((cat) => {
                        const catCfg = CATEGORIA_ICONS[cat.codigo] ?? CATEGORIA_ICONS.otro;
                        const CatIcon = ICON_MAP[catCfg.icon] ?? FileText;
                        const isSelected = selectedCategoria === cat.codigo;

                        return (
                          <button
                            key={cat.codigo}
                            type="button"
                            onClick={() => {
                              setSelectedCategoria(cat.codigo);
                              setSelectedTipo("");
                              setError("");
                            }}
                            className={`flex flex-col items-center gap-2 p-4 rounded-xl border transition-all ${
                              isSelected
                                ? `${catCfg.bg} ${catCfg.color} border-current`
                                : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-600"
                            }`}
                          >
                            <CatIcon size={24} />
                            <span className="text-xs font-semibold text-center">
                              {cat.nombre}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Step 2: Exam type selection */}
              {step === 1 && (
                <div className="space-y-4">
                  <label className="block text-xs font-semibold text-slate-400 mb-2">
                    Seleccione el Tipo de Examen
                  </label>

                  {/* Search */}
                  <div className="relative">
                    <Search
                      size={12}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                    />
                    <input
                      className={`${inputCls} pl-8`}
                      placeholder="Buscar tipo de examen..."
                      value={tipoSearch}
                      onChange={(e) => setTipoSearch(e.target.value)}
                    />
                  </div>

                  {loadingCatalog ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 size={20} className="animate-spin text-blue-400" />
                    </div>
                  ) : filteredTypes.length === 0 ? (
                    <div className="space-y-3">
                      <p className="text-xs text-slate-500 text-center py-4">
                        {examTypes.length === 0
                          ? "No hay tipos de examen en esta categoria. Ingrese un nombre manualmente."
                          : "No se encontraron tipos que coincidan."}
                      </p>
                      <div>
                        <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                          Nombre del Examen (manual)
                        </label>
                        <input
                          className={inputCls}
                          placeholder="Ej: Hemograma completo"
                          value={form.nombre_examen}
                          onChange={(e) =>
                            updateForm({ nombre_examen: e.target.value })
                          }
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1 max-h-[300px] overflow-y-auto">
                      {filteredTypes.map((tipo) => {
                        const isSelected = selectedTipo === tipo.codigo;
                        return (
                          <button
                            key={tipo.codigo}
                            type="button"
                            onClick={() => {
                              setSelectedTipo(tipo.codigo);
                              updateForm({ nombre_examen: tipo.nombre });
                              setError("");
                            }}
                            className={`flex items-center justify-between w-full px-4 py-3 rounded-lg border transition-all text-left ${
                              isSelected
                                ? "border-blue-500/50 bg-blue-500/10 text-blue-400"
                                : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-600"
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold">
                                {tipo.nombre}
                              </p>
                              {tipo.descripcion && (
                                <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                                  {tipo.descripcion}
                                </p>
                              )}
                            </div>
                            {isSelected && (
                              <CheckCircle2 size={16} className="text-blue-400 shrink-0" />
                            )}
                            {tipo.requiere_ayuno && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 font-semibold shrink-0 ml-2">
                                Ayuno
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Custom name override */}
                  {examTypes.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                        O ingrese nombre personalizado
                      </label>
                      <input
                        className={inputCls}
                        placeholder="Nombre del examen..."
                        value={form.nombre_examen}
                        onChange={(e) =>
                          updateForm({ nombre_examen: e.target.value })
                        }
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Step 3: Exam details */}
              {step === 2 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                        Fecha de Realizacion
                      </label>
                      <input
                        type="date"
                        className={inputCls}
                        value={form.fecha_realizacion}
                        onChange={(e) =>
                          updateForm({ fecha_realizacion: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                        Fecha de Resultado
                      </label>
                      <input
                        type="date"
                        className={inputCls}
                        value={form.fecha_resultado}
                        onChange={(e) =>
                          updateForm({ fecha_resultado: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                        Profesional Solicitante
                      </label>
                      <input
                        className={inputCls}
                        placeholder="Dr. Juan Perez"
                        value={form.profesional_solicitante}
                        onChange={(e) =>
                          updateForm({ profesional_solicitante: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                        Institucion
                      </label>
                      <input
                        className={inputCls}
                        placeholder="Laboratorio / Clinica"
                        value={form.institucion_realizacion}
                        onChange={(e) =>
                          updateForm({ institucion_realizacion: e.target.value })
                        }
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                      Observaciones del Medico
                    </label>
                    <textarea
                      className={`${inputCls} min-h-[80px] resize-y`}
                      placeholder="Observaciones clinicas relevantes..."
                      value={form.observaciones_medico}
                      onChange={(e) =>
                        updateForm({ observaciones_medico: e.target.value })
                      }
                    />
                  </div>
                </div>
              )}

              {/* Step 4: Results entry */}
              {step === 3 && (
                <div className="space-y-4">
                  <label className="block text-xs font-semibold text-slate-400">
                    Resultados del Examen
                  </label>

                  {/* Parameter search + add */}
                  <div className="relative">
                    <Search
                      size={12}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                    />
                    <input
                      className={`${inputCls} pl-8`}
                      placeholder="Buscar parametro (ej: glucosa, hemoglobina)..."
                      value={paramSearch}
                      onChange={(e) => setParamSearch(e.target.value)}
                    />
                    {searchingParams && (
                      <Loader2
                        size={12}
                        className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-slate-500"
                      />
                    )}
                  </div>

                  {/* Search results dropdown */}
                  {paramResults.length > 0 && (
                    <div className="border border-slate-700 rounded-lg bg-slate-950 max-h-[160px] overflow-y-auto">
                      {paramResults.map((p) => (
                        <button
                          key={p.codigo}
                          type="button"
                          onClick={() => addResultRow(p)}
                          className="flex items-center justify-between w-full px-3 py-2 text-left hover:bg-slate-800/60 transition-colors border-b border-slate-800 last:border-0"
                        >
                          <div>
                            <span className="text-xs font-semibold text-slate-200">
                              {p.nombre}
                            </span>
                            {p.abreviatura && (
                              <span className="text-[10px] text-slate-500 ml-2">
                                ({p.abreviatura})
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-slate-500">
                            {p.unidad_principal}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Add manual parameter button */}
                  <button
                    type="button"
                    onClick={() => addResultRow()}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-slate-700 text-xs text-slate-400 hover:text-slate-200 hover:border-slate-500 transition-colors w-full justify-center"
                  >
                    <Plus size={14} />
                    Agregar parametro manualmente
                  </button>

                  {/* Result rows */}
                  <div className="space-y-3">
                    {results.map((r) => {
                      const estadoColors =
                        ESTADO_VALOR_COLORS[r._estado] ?? ESTADO_VALOR_COLORS.normal;
                      return (
                        <div
                          key={r._key}
                          className={`rounded-lg border p-3 space-y-2 ${estadoColors.border} bg-slate-950/40`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-1 min-w-0">
                              <div
                                className={`w-2 h-2 rounded-full ${estadoColors.dot}`}
                              />
                              <input
                                className="bg-transparent text-sm font-semibold text-slate-200 border-none outline-none flex-1 min-w-0 placeholder-slate-600"
                                placeholder="Nombre del parametro"
                                value={r.parametro_nombre}
                                onChange={(e) =>
                                  updateResult(r._key, {
                                    parametro_nombre: e.target.value,
                                  })
                                }
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => removeResult(r._key)}
                              className="p-1 rounded text-slate-600 hover:text-rose-400 transition-colors"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>

                          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                            <div>
                              <label className="block text-[10px] text-slate-500 mb-0.5">
                                Valor
                              </label>
                              <input
                                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-blue-500"
                                placeholder="0.0"
                                type="number"
                                step="any"
                                value={r.valor}
                                onChange={(e) =>
                                  updateResult(r._key, { valor: e.target.value })
                                }
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500 mb-0.5">
                                Unidad
                              </label>
                              <input
                                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-blue-500"
                                placeholder="mg/dL"
                                value={r.unidad}
                                onChange={(e) =>
                                  updateResult(r._key, { unidad: e.target.value })
                                }
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500 mb-0.5">
                                Rango Min
                              </label>
                              <input
                                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-blue-500"
                                placeholder="0"
                                type="number"
                                step="any"
                                value={r.rango_min}
                                onChange={(e) =>
                                  updateResult(r._key, {
                                    rango_min: e.target.value,
                                  })
                                }
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500 mb-0.5">
                                Rango Max
                              </label>
                              <input
                                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-blue-500"
                                placeholder="0"
                                type="number"
                                step="any"
                                value={r.rango_max}
                                onChange={(e) =>
                                  updateResult(r._key, {
                                    rango_max: e.target.value,
                                  })
                                }
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {results.length === 0 && (
                    <p className="text-xs text-slate-500 text-center py-4">
                      Busque y agregue parametros de resultado, o agregue manualmente.
                      Los resultados son opcionales y se pueden agregar despues.
                    </p>
                  )}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-800">
          <button
            type="button"
            onClick={step === 0 ? onClose : goPrev}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <ChevronLeft size={14} />
            {step === 0 ? "Cancelar" : "Anterior"}
          </button>

          {step < STEPS.length - 1 ? (
            <button
              type="button"
              onClick={goNext}
              className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
            >
              Siguiente
              <ChevronRight size={14} />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors"
            >
              {saving ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Save size={14} />
              )}
              Crear Examen
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
