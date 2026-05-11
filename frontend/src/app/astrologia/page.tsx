"use client";

import { Suspense, useState, useEffect, useCallback } from "react";
import { Sun, Sparkles, MessageCircle } from "lucide-react";
import { AstrologiaChatView } from "@/components/astrologia/AstrologiaChatView";
import { BirthDataWizard } from "@/components/astrologia/BirthDataWizard";
import { NatalChartChat } from "@/components/astrologia/NatalChartChat";
import { DayAtGlanceCard } from "@/components/astrologia/DayAtGlanceCard";
import { SubjectSwitcher, type AstroSubject } from "@/components/astrologia/SubjectSwitcher";
import { DeleteSubjectModal } from "@/components/astrologia/DeleteSubjectModal";
import { useAuth } from "@/contexts/AuthContext";
import { getSSEBaseUrl } from "@/lib/sseUrl";

type Tab = "today" | "chart" | "chat";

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

  const activeSubject = subjects.find((s) => s.subject_id === activeSubjectId) || subjects[0];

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
      <div className="shrink-0 border-b border-purple-500/10 bg-[#080E1A]/85 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl flex items-center justify-center bg-gradient-to-br from-purple-500/20 to-amber-500/20 border border-purple-500/30 shrink-0">
              <Sparkles size={15} className="text-amber-300" />
            </div>
            <p className="text-xs font-bold text-white shrink-0">Astrología</p>
          </div>
          {subjects.length > 0 && (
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
          )}
        </div>

        {subjects.length > 0 && (
          <div className="max-w-5xl mx-auto px-3 sm:px-6 flex gap-1 overflow-x-auto">
            <TabButton active={tab === "today"} onClick={() => setTab("today")} icon={<Sun size={13} />} label="Hoy" />
            <TabButton active={tab === "chart"} onClick={() => setTab("chart")} icon={<Sparkles size={13} />} label="Carta natal" />
            <TabButton active={tab === "chat"} onClick={() => setTab("chat")} icon={<MessageCircle size={13} />} label="Oráculo" />
          </div>
        )}
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {!loading && subjects.length === 0 && !wizard.open && (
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

        {activeSubject && tab === "today" && (
          <div className="h-full overflow-y-auto">
            <div className="max-w-3xl mx-auto px-3 sm:px-6 py-5 sm:py-7 space-y-5">
              <DayAtGlanceCard userId={userId} subjectId={activeSubject.subject_id} />
            </div>
          </div>
        )}

        {activeSubject && tab === "chart" && (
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

        {(tab === "chat" || (!activeSubject && subjects.length > 0)) && (
          <div className="h-full flex flex-col">
            <AstrologiaChatView
              key={`${userId}-${activeSubject?.subject_id || "self"}`}
              userId={userId}
              subjectId={activeSubject?.subject_id}
              subjectName={activeSubject?.name}
              onSelectSubject={(sid) => setActiveSubjectId(sid)}
            />
          </div>
        )}
      </div>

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
