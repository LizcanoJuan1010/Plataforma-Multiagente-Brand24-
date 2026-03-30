"use client";

import { useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";

interface AstrologyAgent {
  id: string;
  emoji: string;
  name: string;
  description: string;
  color: string;
}

interface AstrologyDivision {
  id: string;
  name: string;
  agents: AstrologyAgent[];
}

const ASTROLOGY_AGENTS: AstrologyDivision[] = [
  {
    id: "astrologia_core",
    name: "Orquestacion",
    agents: [
      {
        id: "hermes_astro",
        emoji: "\uD83D\uDD2E",
        name: "Hermes",
        description: "Orquestador central — clasifica, delega y sintetiza",
        color: "#C084FC",
      },
    ],
  },
  {
    id: "astrologia_especialistas",
    name: "Especialistas",
    agents: [
      {
        id: "urania",
        emoji: "\u2B50",
        name: "Urania",
        description: "Carta natal — posiciones, casas, aspectos",
        color: "#818CF8",
      },
      {
        id: "kronos",
        emoji: "\u23F3",
        name: "Kronos",
        description: "Transitos y progresiones — que pasa ahora",
        color: "#38BDF8",
      },
      {
        id: "eros",
        emoji: "\uD83D\uDC95",
        name: "Eros",
        description: "Sinastria y compatibilidad interpersonal",
        color: "#F472B6",
      },
      {
        id: "helios",
        emoji: "\u2600\uFE0F",
        name: "Helios",
        description: "Asesor diario — clima cosmico en tiempo real",
        color: "#FBBF24",
      },
      {
        id: "gaia",
        emoji: "\uD83C\uDF0D",
        name: "Gaia",
        description: "Astrologia mundial — ciclos colectivos",
        color: "#34D399",
      },
      {
        id: "pythia",
        emoji: "\uD83C\uDCCF",
        name: "Pythia",
        description: "Horaria y electiva — mejor momento, si/no",
        color: "#A78BFA",
      },
    ],
  },
];

export function AstrologyAgentSidebar() {
  const [expandedDivisions, setExpandedDivisions] = useState<Record<string, boolean>>({
    astrologia_core: true,
    astrologia_especialistas: true,
  });

  const toggleDivision = (id: string) => {
    setExpandedDivisions((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="w-72 bg-[#0B1120] border-r border-[#1e3054] flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="shrink-0 px-5 py-4 border-b border-[#1e3054]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-gradient-to-br from-purple-500/20 to-amber-500/20 border border-purple-500/30">
            <Sparkles size={16} className="text-purple-400" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white">Astrologia</h2>
            <p className="text-[10px] text-slate-500">7 agentes especializados</p>
          </div>
        </div>
      </div>

      {/* Agent List */}
      <div className="flex-1 overflow-y-auto py-2">
        {ASTROLOGY_AGENTS.map((division) => (
          <div key={division.id} className="mb-1">
            {/* Division Header */}
            <button
              onClick={() => toggleDivision(division.id)}
              className="w-full flex items-center justify-between px-5 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider hover:text-slate-300 transition-colors"
            >
              <span>{division.name}</span>
              <ChevronDown
                size={12}
                className={`transition-transform duration-200 ${
                  expandedDivisions[division.id] ? "rotate-0" : "-rotate-90"
                }`}
              />
            </button>

            {/* Agents */}
            {expandedDivisions[division.id] && (
              <div className="space-y-0.5 px-3">
                {division.agents.map((agent) => (
                  <div
                    key={agent.id}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-white/5 transition-colors group"
                  >
                    <div
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-sm shrink-0"
                      style={{ backgroundColor: `${agent.color}15` }}
                    >
                      {agent.emoji}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white truncate">{agent.name}</p>
                      <p className="text-[10px] text-slate-500 truncate group-hover:text-slate-400 transition-colors">
                        {agent.description}
                      </p>
                    </div>
                    <div
                      className="w-1.5 h-1.5 rounded-full shrink-0 opacity-60"
                      style={{ backgroundColor: agent.color }}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Footer */}
      <div className="shrink-0 px-5 py-3 border-t border-[#1e3054]">
        <p className="text-[9px] text-slate-600 text-center">
          La astrologia es una herramienta de autoconocimiento, no un sustituto del juicio personal.
        </p>
      </div>
    </div>
  );
}
