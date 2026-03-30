"use client";

import { ChevronDown, ChevronRight, HelpCircle, Zap } from "lucide-react";
import type { Division, Agent, SelectedAgent } from "@/types/paloma-os";

const DIVISION_ICONS: Record<string, string> = {
  producto_estrategia: "M12 8V4m0 4a4 4 0 100 8 4 4 0 000-8zM12 20v-4M4 12h4m8 0h4",
  contexto_relaciones: "M12 21a9 9 0 100-18 9 9 0 000 18zM3.6 9h16.8M3.6 15h16.8M12 3a15.3 15.3 0 014 18M12 3a15.3 15.3 0 00-4 18",
  paid_media: "M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z",
  soporte_war_room: "M3 21h18M3 10h18M3 7l9-4 9 4M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3",
  crisis_testing: "M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z",
};

const AGENT_ICONS: Record<string, string> = {
  // Producto y Estrategia
  trend_researcher: "M13 7h8m0 0v8m0-8l-8 8-4-4-6 6",
  feedback_synthesizer: "M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z",
  // Contexto y Relaciones
  content_writer: "M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z",
  video_director: "M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z",
  social_media_responder: "M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z",
  message_manager: "M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z",
  political_profiler: "M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z",
  search_query_analyst: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
  whatsapp_chatbot: "M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z",
  // Paid Media
  behavioral_nudge_engine: "M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z",
  cultural_intelligence_strategist: "M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  ad_creative_strategist: "M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z",
  // Soporte y War Room
  cerebro_central: "M9.75 3.104v5.714a2.25 2.25 0 01-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 014.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19.8 15.3M14.25 3.104c.251.023.501.05.75.082M19.8 15.3l-1.57.393A9.065 9.065 0 0112 15a9.065 9.065 0 00-6.23.693L5 14.5m14.8.8l1.402 1.402c1.232 1.232.65 3.318-1.067 3.611A48.309 48.309 0 0112 21c-2.773 0-5.491-.235-8.135-.687-1.718-.293-2.3-2.379-1.067-3.61L5 14.5",
  analyst_reporter: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
  social_media_radar: "M5.636 18.364a9 9 0 010-12.728m12.728 0a9 9 0 010 12.728m-9.9-2.829a5 5 0 010-7.07m7.072 0a5 5 0 010 7.07M13 12a1 1 0 11-2 0 1 1 0 012 0z",
  calendar_manager: "M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z",
  fiscal_control: "M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z",
  executive_summary_generator: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01",
  legal_compliance_checker: "M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3",
  report_distribution_agent: "M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z",
  platform_guide: "M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  // Crisis y Testing
  incident_response_commander: "M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z",
  reality_checker: "M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z",
  social_media_crisis: "M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z",
  // Juridico y Legal
  legal_agent: "M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3",
};

const DEFAULT_ICON = "M4 6h16M4 12h16M4 18h16";

interface AgentSidebarProps {
  divisions: Division[];
  selectedAgent: SelectedAgent | null;
  onSelectAgent: (agent: Agent, division: Division) => void;
  expandedDivisions: Record<string, boolean>;
  onToggleDivision: (divId: string) => void;
  totalAgents: number;
  isOrchestratorMode?: boolean;
  onSelectOrchestrator?: () => void;
}

export function AgentSidebar({
  divisions,
  selectedAgent,
  onSelectAgent,
  expandedDivisions,
  onToggleDivision,
  totalAgents,
  isOrchestratorMode,
  onSelectOrchestrator,
}: AgentSidebarProps) {
  return (
    <div className="w-[280px] shrink-0 bg-[#0B1120] border-r border-[#1e3054] flex flex-col h-full">
      {/* Header */}
      <div className="p-4 border-b border-[#1e3054]">
        <div className="flex items-center gap-2 mb-1">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center">
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 3.104v5.714a2.25 2.25 0 01-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 014.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19.8 15.3M14.25 3.104c.251.023.501.05.75.082M19.8 15.3l-1.57.393A9.065 9.065 0 0112 15a9.065 9.065 0 00-6.23.693L5 14.5m14.8.8l1.402 1.402c1.232 1.232.65 3.318-1.067 3.611A48.309 48.309 0 0112 21c-2.773 0-5.491-.235-8.135-.687-1.718-.293-2.3-2.379-1.067-3.61L5 14.5" />
            </svg>
          </div>
          <div>
            <h1 className="text-sm font-bold text-white">Condor AI</h1>
            <p className="text-[10px] text-slate-500">{totalAgents} agentes disponibles</p>
          </div>
        </div>
      </div>

      {/* Divisions */}
      <div className="flex-1 overflow-y-auto py-2">
        {/* Chat Unificado entry */}
        {onSelectOrchestrator && (
          <div className="px-3 mb-2">
            <button
              onClick={onSelectOrchestrator}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition-all ${
                isOrchestratorMode
                  ? "bg-gradient-to-r from-cyan-500/15 to-violet-500/15 border border-cyan-500/30"
                  : "hover:bg-white/5 border border-transparent"
              }`}
            >
              <div className="w-6 h-6 rounded-lg bg-gradient-to-br from-cyan-500/30 to-violet-500/30 flex items-center justify-center shrink-0">
                <Zap size={12} className="text-cyan-400" />
              </div>
              <div className="min-w-0">
                <p className={`text-xs font-bold truncate ${
                  isOrchestratorMode ? "text-cyan-400" : "text-slate-300"
                }`}>
                  Chat Unificado
                </p>
                <p className="text-[10px] text-slate-500 truncate">Ruteo automatico</p>
              </div>
            </button>
          </div>
        )}

        {divisions.map((div) => (
          <div key={div.id} className="mb-1">
            <button
              onClick={() => onToggleDivision(div.id)}
              className="w-full flex items-center gap-2 px-4 py-2 text-left hover:bg-white/5 transition-colors"
            >
              <svg
                className="w-4 h-4 shrink-0"
                style={{ color: div.color }}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                strokeWidth={1.5}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d={DIVISION_ICONS[div.id] || DEFAULT_ICON} />
              </svg>
              <span className="text-xs font-bold text-slate-300 flex-1 truncate">{div.name}</span>
              {expandedDivisions[div.id] ? (
                <ChevronDown size={14} className="text-slate-500" />
              ) : (
                <ChevronRight size={14} className="text-slate-500" />
              )}
            </button>

            {expandedDivisions[div.id] && (
              <div className="ml-4 border-l border-[#1e3054]">
                {div.agents.map((agent) => (
                  <button
                    key={agent.id}
                    onClick={() => onSelectAgent(agent, div)}
                    className={`w-full flex items-center gap-2 px-4 py-2 text-left transition-colors ${
                      selectedAgent?.id === agent.id
                        ? "bg-cyan-500/10 border-l-2 border-cyan-400 -ml-px"
                        : "hover:bg-white/5"
                    }`}
                  >
                    <svg
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: agent.color }}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      strokeWidth={1.5}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d={AGENT_ICONS[agent.id] || DEFAULT_ICON} />
                    </svg>
                    <div className="min-w-0">
                      <p className={`text-xs font-medium truncate ${
                        selectedAgent?.id === agent.id ? "text-cyan-400" : "text-slate-300"
                      }`}>
                        {agent.name}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Help button */}
      <div className="p-3 border-t border-[#1e3054]">
        <button
          onClick={() => {
            const guideDiv = divisions.find((d) =>
              d.agents.some((a) => a.id === "platform_guide")
            );
            if (guideDiv) {
              const guide = guideDiv.agents.find((a) => a.id === "platform_guide")!;
              onSelectAgent(guide, guideDiv);
            }
          }}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
        >
          <HelpCircle size={14} />
          <span>Ayuda</span>
        </button>
      </div>
    </div>
  );
}
