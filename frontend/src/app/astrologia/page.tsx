"use client";

import { Suspense, useState, useEffect, useCallback, useRef } from "react";
import { Sun, Sparkles, MessageCircle, Users, LayoutDashboard, Timer } from "lucide-react";
import { toast } from "sonner";
import { AstrologiaChatView } from "@/components/astrologia/AstrologiaChatView";
import { BirthDataWizard } from "@/components/astrologia/BirthDataWizard";
import { NatalChartChat } from "@/components/astrologia/NatalChartChat";
import { DayAtGlanceCard } from "@/components/astrologia/DayAtGlanceCard";
import { SubjectSwitcher, type AstroSubject } from "@/components/astrologia/SubjectSwitcher";
import { DeleteSubjectModal } from "@/components/astrologia/DeleteSubjectModal";
import {
  MultiSubjectSelectorModal,
  type RelationshipAnalysisType,
} from "@/components/astrologia/comparison/MultiSubjectSelectorModal";
import { ComparisonView } from "@/components/astrologia/comparison/ComparisonView";
import { NatalInsightsPanel } from "@/components/astrologia/dashboard/NatalInsightsPanel";
import { CosmicWeatherWidget } from "@/components/astrologia/dashboard/CosmicWeatherWidget";
import { PersonalTimelinePanel } from "@/components/astrologia/dashboard/PersonalTimelinePanel";
import { useAuth } from "@/contexts/AuthContext";
import { getSSEBaseUrl } from "@/lib/sseUrl";

type Tab = "today" | "dashboard" | "timeline" | "chart" | "chat";

// localStorage key para persistir selección multi-subject por usuario.
// Lo restauramos al montar la página; si los IDs ya no existen (sujetos
// borrados después), filtramos defensivamente al cargar la lista.
const COMPARE_KEY = (uid: string) => `paloma_astro_compare_${uid}`;

interface BirthProfile {
  user_id: string;
  subject_id?: string;
  name: string;
  birth_date: string;
  birth_time: string;
  time_unknown?: boolean;
  birth_place: string;
  lat: number;
  lng: number;
  tz_str: string;
  gender?: string;
  interests?: string[];
  relationship?: string;
}

const ACTIVE_SUBJECT_KEY = (uid: string) => `paloma_astro_active_subject_${uid}`;

function AstrologiaContent() {
  const { user } = useAuth();
  const userId = user?.id || "default";

  const [subjects, setSubjects] = useState<BirthProfile[]>([]);
  const [activeSubjectId, setActiveSubjectIdState] = useState<string>("self");
  const [loading, setLoading] = useState(true);
  const [wizard, setWizard] = useState<{ open: boolean; mode: "new" | "edit"; profile?: BirthProfile }>({ open: false, mode: "edit" });
  const [deleteTarget, setDeleteTarget] = useState<BirthProfile | null>(null);
  const [tab, setTab] = useState<Tab>("today");
  // Modo multi-comparación: cuando `compareSubjectIds` no es null tiene ≥2 ids,
  // entramos a la vista ComparisonView (oculta las tabs normales).
  const [compareSubjectIds, setCompareSubjectIds] = useState<string[] | null>(null);
  // Tipo de análisis comparativo (amoroso/familiar/amistad/negocios/karmico/general).
  // Se elige en MultiSubjectSelectorModal y se propaga a ComparisonView →
  // AstrologiaChatView → backend (como query `relationship_type=`) → Eros
  // adapta su lectura priorizando aspectos según el dominio.
  const [compareAnalysisType, setCompareAnalysisType] =
    useState<RelationshipAnalysisType>("general");
  const [showCompareSelector, setShowCompareSelector] = useState(false);

  // "Chat inteligente": prompts sugeridos por los widgets se acumulan acá y
  // se inyectan al chat (tab "chat") cuando el user los activa. Esto crea
  // un flujo: ves dato en widget → click "profundizar" → chat con prompt
  // pre-redactado.
  const [pendingChatPrompt, setPendingChatPrompt] = useState<string | null>(null);
  const lastPromptKeyRef = useRef<number>(0);

  const askAgentFromWidget = useCallback((prompt: string) => {
    setPendingChatPrompt(prompt);
    lastPromptKeyRef.current += 1;
    setTab("chat");
    toast.info("Pregunta cargada en el chat", { duration: 1500 });
  }, []);

  const setActiveSubjectId = useCallback((sid: string) => {
    setActiveSubjectIdState(sid);
    if (typeof window !== "undefined") {
      try { window.localStorage.setItem(ACTIVE_SUBJECT_KEY(userId), sid); } catch { /* ignore */ }
    }
  }, [userId]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`${getSSEBaseUrl()}/api/astrology/birth-profiles?user_id=${encodeURIComponent(userId)}`);
      if (r.ok) {
        const data = await r.json();
        const list: BirthProfile[] = data.profiles || [];
        setSubjects(list);
        if (list.length === 0) {
          // Sin perfiles → abrir wizard para el primero (será "self")
          setWizard({ open: true, mode: "new" });
        } else {
          // Restaurar active de localStorage si existe en la lista
          let saved = "";
          if (typeof window !== "undefined") {
            try { saved = window.localStorage.getItem(ACTIVE_SUBJECT_KEY(userId)) || ""; } catch { /* ignore */ }
          }
          const valid = list.find((s) => s.subject_id === saved);
          setActiveSubjectIdState((valid?.subject_id) || list[0].subject_id || "self");
        }
      }
    } catch {
      // silencio
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => { loadAll(); }, [loadAll]);

  // Restaurar selección multi-comparación desde localStorage cuando ya tenemos
  // la lista de sujetos cargada. Filtramos IDs huérfanos defensivamente
  // (un sujeto pudo haberse borrado después de guardar la selección).
  //
  // Soporta DOS shapes:
  //   v1 (legacy): ["sid1", "sid2"]                — solo ids
  //   v2 (actual): { ids: [...], analysisType }    — ids + tipo de análisis
  useEffect(() => {
    if (subjects.length === 0 || typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(COMPARE_KEY(userId));
      if (!raw) return;
      const parsed = JSON.parse(raw);
      let ids: string[] = [];
      let restoredType: RelationshipAnalysisType = "general";
      if (Array.isArray(parsed)) {
        // Shape v1 — solo ids
        ids = parsed;
      } else if (parsed && typeof parsed === "object" && Array.isArray(parsed.ids)) {
        // Shape v2 — { ids, analysisType }
        ids = parsed.ids;
        if (typeof parsed.analysisType === "string") {
          restoredType = parsed.analysisType as RelationshipAnalysisType;
        }
      }
      if (ids.length === 0) return;
      const valid = ids.filter((id: string) =>
        subjects.some((s) => s.subject_id === id)
      );
      if (valid.length >= 2) {
        setCompareSubjectIds(valid);
        setCompareAnalysisType(restoredType);
      } else if (valid.length < ids.length) {
        // Algún ID guardado ya no existe → limpiamos para no dejar basura.
        window.localStorage.removeItem(COMPARE_KEY(userId));
      }
    } catch {
      // JSON inválido → ignoramos silenciosamente.
    }
  }, [subjects, userId]);

  // Si el usuario borra un sujeto que estaba en la comparación activa,
  // notificamos y removemos. Si quedan <2 después, salimos del modo compare.
  useEffect(() => {
    if (!compareSubjectIds) return;
    const stillValid = compareSubjectIds.filter((id) =>
      subjects.some((s) => s.subject_id === id)
    );
    if (stillValid.length === compareSubjectIds.length) return;
    if (stillValid.length >= 2) {
      setCompareSubjectIds(stillValid);
      try {
        window.localStorage.setItem(COMPARE_KEY(userId), JSON.stringify(stillValid));
      } catch { /* ignore */ }
      toast.info("Comparación actualizada: una persona fue eliminada.");
    } else {
      setCompareSubjectIds(null);
      try { window.localStorage.removeItem(COMPARE_KEY(userId)); } catch { /* ignore */ }
      toast.info("Comparación cerrada: quedaron menos de 2 personas.");
    }
  }, [subjects, compareSubjectIds, userId]);

  const activeSubject = subjects.find((s) => s.subject_id === activeSubjectId) || subjects[0];

  // Sujetos seleccionados para la vista de comparación (BirthProfile completos,
  // no solo IDs) — para pasarlos a ComparisonView sin que ese componente
  // tenga que volver a fetchear la lista.
  const compareSelectedProfiles =
    compareSubjectIds
      ? subjects.filter((s) => compareSubjectIds.includes(s.subject_id || ""))
      : [];

  const handleOpenCompareSelector = () => {
    if (subjects.length === 0) {
      // Sin perfiles → abrir wizard directo (no tiene sentido el selector vacío).
      setWizard({ open: true, mode: "new" });
      toast.info("Crea tu primer perfil antes de comparar.");
      return;
    }
    setShowCompareSelector(true);
  };

  const handleConfirmCompare = (ids: string[], analysisType: RelationshipAnalysisType) => {
    // Si queda 1 (o 0) persona seleccionada NO es comparación: salimos del modo
    // comparación y mostramos el perfil único de esa persona, al instante.
    if (ids.length < 2) {
      setCompareSubjectIds(null);
      if (ids.length === 1) setActiveSubjectId(ids[0]);
      try { window.localStorage.removeItem(COMPARE_KEY(userId)); } catch { /* ignore */ }
      setShowCompareSelector(false);
      if (ids.length === 1) {
        const name = subjects.find((s) => s.subject_id === ids[0])?.name;
        toast.success(name ? `Perfil de ${name}` : "Perfil único");
      }
      return;
    }
    setCompareSubjectIds(ids);
    setCompareAnalysisType(analysisType);
    try {
      // Persistimos también el tipo para que al refrescar el navegador, la
      // sesión multi-comparación se restaure con el mismo enfoque.
      window.localStorage.setItem(
        COMPARE_KEY(userId),
        JSON.stringify({ ids, analysisType })
      );
    } catch { /* ignore */ }
    setShowCompareSelector(false);
    const typeLabel =
      analysisType === "general"
        ? `${ids.length} personas`
        : `${ids.length} · ${analysisType}`;
    toast.success(`Comparando ${typeLabel}`);
  };

  const handleExitCompare = () => {
    setCompareSubjectIds(null);
    try { window.localStorage.removeItem(COMPARE_KEY(userId)); } catch { /* ignore */ }
  };

  const handleDeleteRequest = (sid: string) => {
    const target = subjects.find((s) => s.subject_id === sid);
    if (target) setDeleteTarget(target);
  };

  const handleDeleteConfirmed = async (cascade: boolean) => {
    if (!deleteTarget) return;
    const sid = deleteTarget.subject_id || "self";
    try {
      const params = new URLSearchParams({ user_id: userId });
      if (cascade) params.set("cascade_conversations", "true");
      const res = await fetch(
        `${getSSEBaseUrl()}/api/astrology/birth-profiles/${encodeURIComponent(sid)}?${params}`,
        { method: "DELETE" }
      );
      const data = res.ok ? await res.json() : null;
      // Backend hace rebind automático del más antiguo a "self" cuando borramos
      // self con otros perfiles. Si rebound_self_to viene set, el sujeto que
      // ahora ocupa "self" era el con ese id antes. Después del refresh el
      // active vendrá de localStorage o del primer perfil — ajustamos abajo.
      const reboundFrom: string | null = data?.rebound_self_to ?? null;
      if (activeSubjectId === sid) {
        // Si borramos el activo, ir a self (que tras rebind sigue existiendo si
        // había otros) o al primero disponible.
        setActiveSubjectId("self");
      } else if (reboundFrom && activeSubjectId === reboundFrom) {
        // El subject_id que el usuario tenía activo fue promovido a self.
        setActiveSubjectId("self");
      }
      loadAll();
    } catch { /* ignore */ } finally {
      setDeleteTarget(null);
    }
  };

  const subjectsForSwitcher: AstroSubject[] = subjects.map((s) => ({
    subject_id: s.subject_id || "self",
    name: s.name,
    birth_date: s.birth_date,
    birth_time: s.birth_time,
    birth_place: s.birth_place,
    relationship: s.relationship,
  }));

  return (
    <div className="w-full h-screen flex flex-col bg-[#080E1A] text-white overflow-hidden">
      {/* Header */}
      <div className="relative z-20 shrink-0 border-b border-purple-500/10 bg-[#080E1A]/85 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl flex items-center justify-center bg-gradient-to-br from-purple-500/20 to-amber-500/20 border border-purple-500/30 shrink-0">
              <Sparkles size={15} className="text-amber-300" />
            </div>
            <p className="text-xs font-bold text-white shrink-0">Astrología</p>
          </div>
          {subjects.length > 0 && (
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <SubjectSwitcher
                subjects={subjectsForSwitcher}
                activeId={activeSubjectId}
                onSelect={setActiveSubjectId}
                onAddNew={() => setWizard({ open: true, mode: "new" })}
                onEdit={(sid) => {
                  const p = subjects.find((s) => s.subject_id === sid);
                  if (p) setWizard({ open: true, mode: "edit", profile: p });
                }}
                onDelete={handleDeleteRequest}
              />
              {/* Botón Comparar — abre MultiSubjectSelectorModal. Visible en
                  todo momento si hay al menos 1 sujeto (el selector mismo
                  pide ≥2 y ofrece CTA para agregar más). */}
              <button
                onClick={handleOpenCompareSelector}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-gradient-to-br from-purple-500/15 to-amber-500/10 border border-purple-500/30 hover:border-amber-400/50 text-amber-200 hover:text-amber-100 transition-colors text-[11px] sm:text-xs font-bold shrink-0"
                title={
                  compareSubjectIds
                    ? "Editar comparación actual"
                    : "Comparar varias personas"
                }
              >
                <Users size={12} />
                <span className="hidden sm:inline">
                  {compareSubjectIds ? `Comparando ${compareSubjectIds.length}` : "Comparar"}
                </span>
              </button>
            </div>
          )}
        </div>

        {subjects.length > 0 && !compareSubjectIds && (
          <div className="max-w-5xl mx-auto px-3 sm:px-6 flex gap-1 overflow-x-auto">
            <TabButton active={tab === "today"} onClick={() => setTab("today")} icon={<Sun size={13} />} label="Hoy" />
            <TabButton active={tab === "dashboard"} onClick={() => setTab("dashboard")} icon={<LayoutDashboard size={13} />} label="Insights" />
            <TabButton active={tab === "chart"} onClick={() => setTab("chart")} icon={<Sparkles size={13} />} label="Carta natal" />
            <TabButton active={tab === "timeline"} onClick={() => setTab("timeline")} icon={<Timer size={13} />} label="Timeline" />
            <TabButton active={tab === "chat"} onClick={() => setTab("chat")} icon={<MessageCircle size={13} />} label="Oráculo" />
          </div>
        )}
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {/* Modo COMPARACIÓN multi-subject — oculta tabs/contenido normal */}
        {compareSubjectIds && compareSelectedProfiles.length >= 2 && (
          <ComparisonView
            userId={userId}
            subjectIds={compareSubjectIds}
            subjects={compareSelectedProfiles}
            analysisType={compareAnalysisType}
            onExit={handleExitCompare}
            onEditSelection={() => setShowCompareSelector(true)}
          />
        )}

        {!compareSubjectIds && !loading && subjects.length === 0 && !wizard.open && (
          <div className="h-full flex flex-col items-center justify-center px-4 sm:px-6 py-12 text-center">
            <p className="text-slate-400 text-sm mb-4">Configura tu primer perfil natal para empezar.</p>
            <button
              onClick={() => setWizard({ open: true, mode: "new" })}
              className="px-5 py-2.5 rounded-xl text-sm font-bold bg-gradient-to-br from-purple-500 to-amber-500 text-white hover:from-purple-400 hover:to-amber-400 transition-all"
            >
              Crear mi carta natal
            </button>
          </div>
        )}

        {!compareSubjectIds && activeSubject && tab === "today" && (
          <div className="h-full overflow-y-auto">
            <div className="max-w-5xl mx-auto px-3 sm:px-6 py-5 sm:py-7 space-y-5">
              <DayAtGlanceCard userId={userId} subjectId={activeSubject.subject_id} />
              {/* Clima cósmico: VOC + hora planetaria + mundano + eclipses.
                  Usa las coords del sujeto activo si están disponibles. */}
              <CosmicWeatherWidget
                lat={activeSubject.lat}
                lng={activeSubject.lng}
                tzStr={activeSubject.tz_str}
                onAskAgent={askAgentFromWidget}
              />
            </div>
          </div>
        )}

        {!compareSubjectIds && activeSubject && tab === "dashboard" && (
          <div className="h-full overflow-y-auto">
            <div className="max-w-5xl mx-auto px-3 sm:px-6 py-5 sm:py-7 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-black uppercase tracking-[0.25em] text-amber-300/80">
                  Insights natales de {activeSubject.name}
                </p>
              </div>
              {/* Insights natales: patrones + dignidades + partes + estrellas */}
              <NatalInsightsPanel
                key={`insights-${userId}-${activeSubject.subject_id}`}
                userId={userId}
                subjectId={activeSubject.subject_id}
                onAskAgent={askAgentFromWidget}
              />
            </div>
          </div>
        )}

        {!compareSubjectIds && activeSubject && tab === "chart" && (
          <div className="h-full overflow-y-auto">
            <div className="max-w-5xl mx-auto">
              <NatalChartChat
                userId={userId}
                subjectId={activeSubject.subject_id}
                subjectName={activeSubject.name}
              />
            </div>
          </div>
        )}

        {!compareSubjectIds && activeSubject && tab === "timeline" && (
          <div className="h-full overflow-y-auto">
            <div className="max-w-5xl mx-auto px-3 sm:px-6 py-5 sm:py-7">
              <PersonalTimelinePanel
                key={`timeline-${userId}-${activeSubject.subject_id}`}
                userId={userId}
                subjectId={activeSubject.subject_id}
                subjectName={activeSubject.name}
                onAskAgent={askAgentFromWidget}
              />
            </div>
          </div>
        )}

        {!compareSubjectIds && (tab === "chat" || (!activeSubject && subjects.length > 0)) && (
          <div className="h-full flex flex-col">
            <AstrologiaChatView
              key={`${userId}-${activeSubject?.subject_id || "self"}-${lastPromptKeyRef.current}`}
              userId={userId}
              subjectId={activeSubject?.subject_id}
              subjectName={activeSubject?.name}
              initialPrompt={pendingChatPrompt || undefined}
              onSelectSubject={(sid) => setActiveSubjectId(sid)}
            />
          </div>
        )}
      </div>

      {/* Multi-subject selector modal */}
      {showCompareSelector && (
        <MultiSubjectSelectorModal
          userId={userId}
          subjects={subjectsForSwitcher}
          initialSelected={
            compareSubjectIds || (activeSubjectId ? [activeSubjectId] : [])
          }
          initialAnalysisType={compareAnalysisType}
          onCancel={() => setShowCompareSelector(false)}
          onConfirm={handleConfirmCompare}
          onAddNew={() => {
            setShowCompareSelector(false);
            setWizard({ open: true, mode: "new" });
          }}
        />
      )}

      {/* Delete modal */}
      {deleteTarget && (
        <DeleteSubjectModal
          subjectName={deleteTarget.name}
          isSelfRebind={(deleteTarget.subject_id || "self") === "self" && subjects.length > 1}
          onConfirm={handleDeleteConfirmed}
          onCancel={() => setDeleteTarget(null)}
        />
      )}

      {/* Wizard modal */}
      {wizard.open && (
        <BirthDataWizard
          userId={userId}
          mode={wizard.mode}
          initialName={wizard.profile?.name}
          initialProfile={wizard.profile}
          onComplete={(newSid) => {
            setWizard({ open: false, mode: "edit" });
            loadAll().then(() => {
              if (newSid) setActiveSubjectId(newSid);
              setTab("today");
            });
          }}
          onCancel={subjects.length > 0 ? () => setWizard({ open: false, mode: "edit" }) : undefined}
        />
      )}
    </div>
  );
}

function TabButton({
  active, onClick, icon, label,
}: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors border-b-2 -mb-px whitespace-nowrap ${
        active
          ? "text-amber-300 border-amber-400"
          : "text-slate-500 border-transparent hover:text-purple-300"
      }`}
    >
      {icon} {label}
    </button>
  );
}

export default function AstrologiaPage() {
  return (
    <Suspense fallback={<div className="w-full h-screen bg-[#080E1A]" />}>
      <AstrologiaContent />
    </Suspense>
  );
}
