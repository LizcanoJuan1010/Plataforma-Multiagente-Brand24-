"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  User,
  Phone,
  Shield,
  HeartPulse,
  Users,
  FileCheck,
  FileText,
  Clock,
  AlertTriangle,
  ShieldAlert,
  Edit2,
  Activity,
} from "lucide-react";
import type { Paciente } from "@/lib/salud/types";
import AllergyDashboard from "@/components/salud/alergias/AllergyDashboard";
import ExamDashboard from "@/components/salud/examenes/ExamDashboard";
import ExamTrendsPanel from "@/components/salud/examenes/ExamTrendsPanel";
import ExamAIPanel from "@/components/salud/examenes/ExamAIPanel";
import PatientEditModal from "./PatientEditModal";
import type { MedicalExam, ExamAlert as ExamAlertType } from "@/lib/salud/exam-types";
import { fetchPatientExams, fetchPatientExamAlerts } from "@/lib/salud/exam-api";
import { EXAM_ESTADOS } from "@/lib/salud/exam-constants";
import PhotoCapture from "./PhotoCapture";
import {
  getNombreCompleto,
  getIniciales,
  calcularEdad,
  calcularIMC,
  getIMCClassification,
  getEstadoColor,
  getSeveridadColor,
  formatDate,
  esMenorDeEdad,
  calcularCompletitud,
} from "@/lib/salud/utils";
import {
  TIPOS_DOCUMENTO_OPTIONS,
  EPS_LIST,
  REGIMENES_OPTIONS,
  DEPARTAMENTOS_COLOMBIA,
  MUNICIPIOS_POR_DEPARTAMENTO,
  SEVERIDAD_COLORS,
} from "@/lib/salud/constants";
import StatusBadge from "@/components/salud/shared/StatusBadge";
import CompletenessBar from "@/components/salud/shared/CompletenessBar";
import AlertBanner from "@/components/salud/shared/AlertBanner";

interface PatientSummaryProps {
  paciente: Paciente;
  onPatientUpdated?: (p: Paciente) => void;
}

type TabKey = "resumen" | "clinico" | "alergias" | "examenes" | "documentos" | "consentimientos" | "timeline";

const TABS: { key: TabKey; label: string; icon: React.ElementType }[] = [
  { key: "resumen", label: "Resumen", icon: User },
  { key: "clinico", label: "Clinico", icon: HeartPulse },
  { key: "alergias", label: "Alergias", icon: ShieldAlert },
  { key: "examenes", label: "Examenes", icon: Activity },
  { key: "documentos", label: "Documentos", icon: FileText },
  { key: "consentimientos", label: "Consentimientos", icon: FileCheck },
  { key: "timeline", label: "Timeline", icon: Clock },
];

function InfoRow({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="flex justify-between py-2 border-b border-slate-800/30 last:border-0">
      <span className="text-xs text-slate-500">{label}</span>
      <span className="text-xs text-slate-200 font-medium text-right max-w-[60%]">
        {value || "---"}
      </span>
    </div>
  );
}

function SectionBlock({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ElementType;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-800/50">
        <Icon size={14} className="text-blue-400" />
        <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">{title}</h4>
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}

export default function PatientSummary({ paciente, onPatientUpdated }: PatientSummaryProps) {
  const [activeTab, setActiveTab] = useState<TabKey>("resumen");
  const [showEditModal, setShowEditModal] = useState(false);
  const [recentExams, setRecentExams] = useState<MedicalExam[]>([]);
  const [examAlerts, setExamAlerts] = useState<ExamAlertType[]>([]);

  const loadRecentExams = useCallback(async () => {
    try {
      const [exams, alerts] = await Promise.allSettled([
        fetchPatientExams(paciente.id, { limit: 3 }),
        fetchPatientExamAlerts(paciente.id),
      ]);
      if (exams.status === "fulfilled") setRecentExams(exams.value.slice(0, 3));
      if (alerts.status === "fulfilled") setExamAlerts(alerts.value.filter((a) => a.estado === "activa"));
    } catch {}
  }, [paciente.id]);

  useEffect(() => {
    loadRecentExams();
  }, [loadRecentExams]);

  const nombre = getNombreCompleto(paciente);
  const iniciales = getIniciales(paciente);
  const edad = calcularEdad(paciente.fecha_nacimiento);
  const imc = useMemo(
    () =>
      paciente.peso_kg && paciente.estatura_cm
        ? calcularIMC(paciente.peso_kg, paciente.estatura_cm)
        : 0,
    [paciente.peso_kg, paciente.estatura_cm]
  );
  const imcInfo = getIMCClassification(imc);
  const estadoColor = getEstadoColor(paciente.estado);
  const tipoDocLabel = TIPOS_DOCUMENTO_OPTIONS.find((t) => t.codigo === paciente.tipo_documento)?.nombre ?? paciente.tipo_documento;
  const epsLabel = EPS_LIST.find((e) => e.codigo === paciente.aseguramiento?.eps_codigo)?.nombre ?? paciente.aseguramiento?.eps_nombre ?? "Sin EPS";
  const regimenLabel = REGIMENES_OPTIONS.find((r) => r.codigo === paciente.aseguramiento?.regimen)?.nombre ?? "";
  const deptoLabel = DEPARTAMENTOS_COLOMBIA.find((d) => d.codigo === paciente.departamento)?.nombre ?? paciente.departamento ?? "";
  const muniLabel = paciente.departamento && paciente.municipio
    ? MUNICIPIOS_POR_DEPARTAMENTO[paciente.departamento]?.find((m) => m.codigo === paciente.municipio)?.nombre ?? paciente.municipio
    : "";

  const severeAlergias = paciente.alergias?.filter((a) => a.severidad === "severa" || a.severidad === "mortal") ?? [];
  const isMenor = esMenorDeEdad(paciente.fecha_nacimiento);
  const tieneAcudiente = paciente.contactos?.some((c) => c.es_acudiente) ?? false;

  // --- Alerts ---
  const alerts: { level: "critico" | "advertencia" | "info"; title: string; message?: string }[] = [];
  if (severeAlergias.length > 0) {
    alerts.push({
      level: "critico",
      title: `Alergias severas: ${severeAlergias.map((a) => a.sustancia).join(", ")}`,
      message: "Verificar siempre antes de prescribir medicamentos.",
    });
  }
  if (isMenor && !tieneAcudiente) {
    alerts.push({
      level: "advertencia",
      title: "Menor de edad sin acudiente registrado",
      message: "Se requiere un representante legal o acudiente.",
    });
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 p-6 rounded-2xl border border-slate-800 bg-gradient-to-tr from-slate-900 to-slate-900/80">
        <div className="flex items-center gap-4">
          <PhotoCapture
            currentPhotoUrl={paciente.foto_url}
            iniciales={iniciales}
            onPhotoCapture={() => {}}
            disabled
          />
          <div>
            <h1 className="text-xl font-bold text-slate-100">{nombre}</h1>
            <p className="text-sm text-slate-400 mt-0.5">
              {tipoDocLabel} {paciente.numero_documento} &middot; {edad} anos
            </p>
            <div className="flex items-center gap-2 mt-2">
              <StatusBadge label={paciente.estado} colorClasses={estadoColor} size="md" />
              <span className="text-xs text-slate-500">{epsLabel}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="w-40">
            <p className="text-[10px] text-slate-500 mb-1">Completitud del perfil</p>
            <CompletenessBar value={calcularCompletitud(paciente)} size="md" />
          </div>
          <button
            onClick={() => setShowEditModal(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
          >
            <Edit2 size={14} />
            Editar
          </button>
        </div>
      </div>

      {/* Alerts */}
      {alerts.map((a, i) => (
        <AlertBanner key={i} level={a.level} title={a.title} message={a.message} />
      ))}

      {/* Tabs */}
      <div className="flex gap-1 border-b border-slate-800 overflow-x-auto">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-3 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                active
                  ? "border-blue-500 text-blue-400"
                  : "border-transparent text-slate-500 hover:text-slate-300"
              }`}
            >
              <Icon size={14} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab content */}
      {activeTab === "resumen" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SectionBlock icon={User} title="Identificacion">
            <InfoRow label="Nombre completo" value={nombre} />
            <InfoRow label="Documento" value={`${tipoDocLabel} ${paciente.numero_documento}`} />
            <InfoRow label="Fecha nacimiento" value={formatDate(paciente.fecha_nacimiento)} />
            <InfoRow label="Edad" value={`${edad} anos`} />
            <InfoRow label="Sexo" value={paciente.sexo_biologico} />
            <InfoRow label="Genero" value={paciente.genero} />
          </SectionBlock>

          <SectionBlock icon={Phone} title="Contacto">
            <InfoRow label="Celular" value={paciente.celular_principal} />
            <InfoRow label="Celular sec." value={paciente.celular_secundario} />
            <InfoRow label="Correo" value={paciente.correo} />
            <InfoRow label="Direccion" value={paciente.direccion} />
            <InfoRow label="Ubicacion" value={muniLabel ? `${muniLabel}, ${deptoLabel}` : deptoLabel} />
            <InfoRow label="Zona" value={paciente.zona} />
          </SectionBlock>

          <SectionBlock icon={Shield} title="Aseguramiento">
            <InfoRow label="EPS" value={epsLabel} />
            <InfoRow label="Regimen" value={regimenLabel} />
            <InfoRow label="IPS Primaria" value={paciente.aseguramiento?.ips_primaria} />
            <InfoRow label="Estado Afiliacion" value={paciente.aseguramiento?.estado_afiliacion} />
            <InfoRow label="Observaciones" value={paciente.aseguramiento?.observaciones} />
          </SectionBlock>

          <SectionBlock icon={Users} title="Red de Apoyo">
            {(!paciente.contactos || paciente.contactos.length === 0) ? (
              <p className="text-xs text-slate-500">Sin contactos registrados</p>
            ) : (
              paciente.contactos.map((c) => (
                <InfoRow
                  key={c.id}
                  label={`${c.parentesco} ${c.es_acudiente ? "(Acudiente)" : ""}`}
                  value={`${c.nombre_completo} - ${c.celular}`}
                />
              ))
            )}
          </SectionBlock>
        </div>
      )}

      {activeTab === "clinico" && (
        <div className="space-y-4">
          <SectionBlock icon={HeartPulse} title="Datos Clinicos">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
              <div className="bg-slate-950/60 p-3 rounded-lg border border-slate-800 text-center">
                <p className="text-[10px] text-slate-500">Grupo</p>
                <p className="text-lg font-bold text-slate-100">
                  {paciente.grupo_sanguineo ?? "?"}{paciente.rh ?? ""}
                </p>
              </div>
              <div className="bg-slate-950/60 p-3 rounded-lg border border-slate-800 text-center">
                <p className="text-[10px] text-slate-500">Peso</p>
                <p className="text-lg font-bold text-slate-100">
                  {paciente.peso_kg ? `${paciente.peso_kg} kg` : "---"}
                </p>
              </div>
              <div className="bg-slate-950/60 p-3 rounded-lg border border-slate-800 text-center">
                <p className="text-[10px] text-slate-500">Estatura</p>
                <p className="text-lg font-bold text-slate-100">
                  {paciente.estatura_cm ? `${paciente.estatura_cm} cm` : "---"}
                </p>
              </div>
              <div className="bg-slate-950/60 p-3 rounded-lg border border-slate-800 text-center">
                <p className="text-[10px] text-slate-500">IMC</p>
                <p className={`text-lg font-bold ${imc > 0 ? imcInfo.color : "text-slate-500"}`}>
                  {imc > 0 ? imc : "---"}
                </p>
                {imc > 0 && <p className={`text-[10px] ${imcInfo.color}`}>{imcInfo.label}</p>}
              </div>
            </div>
          </SectionBlock>

          {/* Allergies */}
          <SectionBlock icon={AlertTriangle} title={`Alergias (${paciente.alergias?.length ?? 0})`}>
            {(!paciente.alergias || paciente.alergias.length === 0) ? (
              <p className="text-xs text-slate-500">Sin alergias registradas</p>
            ) : (
              <div className="space-y-2">
                {paciente.alergias.map((a) => {
                  const sColor = getSeveridadColor(a.severidad);
                  return (
                    <div
                      key={a.id}
                      className={`flex items-start justify-between p-3 rounded-lg border ${sColor.border} ${sColor.bg}`}
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-200">{a.sustancia}</p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {a.tipo} &middot; {a.reaccion}
                        </p>
                      </div>
                      <StatusBadge label={a.severidad} colorClasses={SEVERIDAD_COLORS[a.severidad]} size="sm" />
                    </div>
                  );
                })}
              </div>
            )}
          </SectionBlock>

          {/* Conditions */}
          <SectionBlock icon={HeartPulse} title={`Condiciones (${paciente.condiciones?.length ?? 0})`}>
            {(!paciente.condiciones || paciente.condiciones.length === 0) ? (
              <p className="text-xs text-slate-500">Sin condiciones registradas</p>
            ) : (
              <div className="space-y-2">
                {paciente.condiciones.map((c) => (
                  <div key={c.id} className="flex items-center justify-between p-3 rounded-lg bg-slate-950/60 border border-slate-800">
                    <div>
                      <p className="text-sm font-semibold text-slate-200">{c.nombre}</p>
                      <p className="text-xs text-slate-500">{c.codigo_cie10 ? `CIE-10: ${c.codigo_cie10}` : ""}</p>
                    </div>
                    <span className="text-xs font-semibold text-slate-400 capitalize">{c.estado}</span>
                  </div>
                ))}
              </div>
            )}
          </SectionBlock>

          {/* Medications */}
          <SectionBlock icon={HeartPulse} title={`Medicamentos (${paciente.medicamentos?.length ?? 0})`}>
            {(!paciente.medicamentos || paciente.medicamentos.length === 0) ? (
              <p className="text-xs text-slate-500">Sin medicamentos registrados</p>
            ) : (
              <div className="space-y-2">
                {paciente.medicamentos.map((m) => (
                  <div key={m.id} className="flex items-center justify-between p-3 rounded-lg bg-slate-950/60 border border-slate-800">
                    <div>
                      <p className="text-sm font-semibold text-slate-200">{m.nombre}</p>
                      <p className="text-xs text-slate-500">
                        {m.dosis} &middot; {m.via_administracion} &middot; {m.frecuencia}
                      </p>
                    </div>
                    <span className={`text-xs font-semibold capitalize ${
                      m.estado === "activo" ? "text-emerald-400" : "text-slate-500"
                    }`}>
                      {m.estado}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </SectionBlock>

          {/* Recent Exams Summary */}
          <SectionBlock icon={Activity} title="Examenes Recientes">
            {recentExams.length === 0 ? (
              <p className="text-xs text-slate-500">Sin examenes registrados</p>
            ) : (
              <div className="space-y-2">
                {recentExams.map((ex) => {
                  const estCfg = EXAM_ESTADOS[ex.estado] ?? EXAM_ESTADOS.borrador;
                  return (
                    <div
                      key={ex.id}
                      className="flex items-center justify-between p-3 rounded-lg bg-slate-950/60 border border-slate-800 cursor-pointer hover:border-slate-700 transition-colors"
                      onClick={() => window.location.href = `/salud/examenes/${ex.id}`}
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-200">{ex.nombre_examen}</p>
                        <p className="text-xs text-slate-500">
                          {ex.fecha_realizacion ? formatDate(ex.fecha_realizacion) : "Sin fecha"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {ex.tiene_alertas && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-orange-500/15 text-orange-400 font-semibold">
                            Alertas
                          </span>
                        )}
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${estCfg.bg} ${estCfg.text}`}>
                          {estCfg.label}
                        </span>
                      </div>
                    </div>
                  );
                })}
                {/* Active alerts from exams */}
                {examAlerts.length > 0 && (
                  <div className="mt-2 p-3 rounded-lg bg-orange-500/5 border border-orange-500/20">
                    <p className="text-[10px] font-semibold text-orange-400 uppercase tracking-wider mb-1">
                      Alertas activas ({examAlerts.length})
                    </p>
                    {examAlerts.slice(0, 3).map((alert) => (
                      <p key={alert.id} className="text-xs text-orange-300/80 mt-0.5">
                        {alert.titulo}
                      </p>
                    ))}
                    {examAlerts.length > 3 && (
                      <p className="text-[10px] text-orange-400/60 mt-1">
                        +{examAlerts.length - 3} alertas mas
                      </p>
                    )}
                  </div>
                )}
                {/* Link to full exams tab */}
                <button
                  type="button"
                  onClick={() => setActiveTab("examenes")}
                  className="w-full text-center text-xs text-blue-400 hover:text-blue-300 font-semibold py-2 transition-colors"
                >
                  Ver todos los examenes →
                </button>
              </div>
            )}
          </SectionBlock>
        </div>
      )}

      {activeTab === "alergias" && (
        <AllergyDashboard pacienteId={paciente.id} />
      )}

      {activeTab === "examenes" && (
        <div className="space-y-6">
          {/* Key Trends section at top */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
              Tendencias Clave
            </h3>
            <ExamTrendsPanel pacienteId={paciente.id} />
          </div>
          {/* AI Insights Panel */}
          <ExamAIPanel pacienteId={paciente.id} />
          {/* Full exam dashboard */}
          <ExamDashboard pacienteId={paciente.id} />
        </div>
      )}

      {activeTab === "documentos" && (
        <SectionBlock icon={FileText} title="Documentos Adjuntos">
          {(!paciente.adjuntos || paciente.adjuntos.length === 0) ? (
            <div className="text-center py-8">
              <FileText className="w-10 h-10 text-slate-600 mx-auto mb-2" />
              <p className="text-xs text-slate-500">No hay documentos adjuntos</p>
            </div>
          ) : (
            <div className="space-y-2">
              {paciente.adjuntos.map((a) => (
                <div key={a.id} className="flex items-center justify-between p-3 rounded-lg bg-slate-950/60 border border-slate-800">
                  <div>
                    <p className="text-sm font-medium text-slate-200">{a.nombre_archivo}</p>
                    <p className="text-xs text-slate-500">
                      {a.tipo} &middot; {formatDate(a.created_at)}
                    </p>
                  </div>
                  <a
                    href={a.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-blue-400 hover:text-blue-300 font-semibold"
                  >
                    Ver
                  </a>
                </div>
              ))}
            </div>
          )}
        </SectionBlock>
      )}

      {activeTab === "consentimientos" && (
        <SectionBlock icon={FileCheck} title="Consentimientos">
          {(!paciente.consentimientos || paciente.consentimientos.length === 0) ? (
            <p className="text-xs text-slate-500">No hay consentimientos registrados</p>
          ) : (
            <div className="space-y-2">
              {paciente.consentimientos.map((c) => (
                <div key={c.id} className="flex items-center justify-between p-3 rounded-lg bg-slate-950/60 border border-slate-800">
                  <div>
                    <p className="text-sm font-medium text-slate-200 capitalize">
                      {c.tipo.replace(/_/g, " ")}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatDate(c.fecha_aceptacion)} &middot; {c.medio_aceptacion}
                    </p>
                  </div>
                  <span className={`text-xs font-semibold ${c.aceptado ? "text-emerald-400" : "text-rose-400"}`}>
                    {c.aceptado ? "Aceptado" : "Rechazado"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </SectionBlock>
      )}

      {activeTab === "timeline" && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6">
          <div className="flex items-center gap-2 mb-4">
            <Clock size={16} className="text-blue-400" />
            <h3 className="text-sm font-semibold text-slate-200">Actividad Reciente</h3>
          </div>
          <p className="text-xs text-slate-500 text-center py-8">
            La linea de tiempo se cargara desde el componente PatientTimeline.
          </p>
        </div>
      )}

      {/* Edit Modal */}
      {showEditModal && (
        <PatientEditModal
          paciente={paciente}
          onClose={() => setShowEditModal(false)}
          onSaved={(updated) => {
            setShowEditModal(false);
            onPatientUpdated?.(updated);
          }}
        />
      )}
    </div>
  );
}
