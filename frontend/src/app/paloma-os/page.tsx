"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import type { Agent, Division, SelectedAgent } from "@/types/paloma-os";
import { useAgents } from "@/hooks/useAgents";
import { AgentSidebar } from "@/components/paloma-os/AgentSidebar";
import { ChatView } from "@/components/paloma-os/ChatView";

function PalomaOSApp() {
  const searchParams = useSearchParams();
  const agentParam = searchParams.get("agent");
  const messageParam = searchParams.get("message");

  const { divisions, isLoading, isWakingUp, error, totalAgents } = useAgents();
  const [selectedAgent, setSelectedAgent] = useState<SelectedAgent | null>(null);
  const [expandedDivisions, setExpandedDivisions] = useState<Record<string, boolean>>({});

  // Expand first division on load
  useEffect(() => {
    if (divisions.length > 0 && Object.keys(expandedDivisions).length === 0) {
      setExpandedDivisions({ [divisions[0].id]: true });
    }
  }, [divisions]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-select agent from URL param
  useEffect(() => {
    if (!agentParam || divisions.length === 0 || selectedAgent) return;
    for (const div of divisions) {
      const agent = div.agents.find((a) => a.id === agentParam);
      if (agent) {
        setExpandedDivisions((prev) => ({ ...prev, [div.id]: true }));
        setSelectedAgent({ ...agent, divisionName: div.name });
        break;
      }
    }
  }, [agentParam, divisions]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelectAgent = useCallback((agent: Agent, division: Division) => {
    setSelectedAgent({ ...agent, divisionName: division.name });
  }, []);

  const handleToggleDivision = useCallback((divId: string) => {
    setExpandedDivisions((prev) => ({ ...prev, [divId]: !prev[divId] }));
  }, []);

  if (isLoading) {
    return (
      <div className="w-full h-screen bg-[#080E1A] flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-sm text-slate-400">
            {isWakingUp ? "Despertando servidor de agentes..." : "Conectando con PalomaOS..."}
          </p>
          {isWakingUp && (
            <p className="text-xs text-slate-600 mt-2">Esto puede tardar hasta 60 segundos</p>
          )}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="w-full h-screen bg-[#080E1A] flex items-center justify-center">
        <div className="text-center max-w-md">
          <div className="w-12 h-12 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto mb-4">
            <svg className="w-6 h-6 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <p className="text-red-400 font-semibold mb-2">PalomaOS no disponible</p>
          <p className="text-sm text-slate-400 mb-4">
            El servidor de agentes IA no esta respondiendo. Verifica que el servicio este activo.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="text-cyan-400 text-sm hover:underline font-medium"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-[#080E1A] overflow-hidden">
      <AgentSidebar
        divisions={divisions}
        selectedAgent={selectedAgent}
        onSelectAgent={handleSelectAgent}
        expandedDivisions={expandedDivisions}
        onToggleDivision={handleToggleDivision}
        totalAgents={totalAgents}
      />
      <ChatView selectedAgent={selectedAgent} initialMessage={messageParam || undefined} />
    </div>
  );
}

export default function PalomaOSPage() {
  return (
    <Suspense fallback={<div className="w-full h-screen bg-[#080E1A]" />}>
      <PalomaOSApp />
    </Suspense>
  );
}
