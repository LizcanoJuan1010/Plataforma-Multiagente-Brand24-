"use client";

import { useMemo } from "react";
import type { NeuralDivision, TelemetryEvent } from "@/types/neural-center";

/* ── CSS-only animations (injected once) ── */
const KEYFRAMES = `
@keyframes neural-float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-6px); }
}
@keyframes pulse-ring {
  0% { box-shadow: 0 0 0 0 var(--ring-color); }
  70% { box-shadow: 0 0 0 8px transparent; }
  100% { box-shadow: 0 0 0 0 transparent; }
}
`;

interface DivisionCardsProps {
  divisions: NeuralDivision[];
  activeAgents: Set<string>;
  events: TelemetryEvent[];
}

export function DivisionCards({
  divisions,
  activeAgents,
  events,
}: DivisionCardsProps) {
  // Derive last activity timestamp per division
  const lastActivity = useMemo(() => {
    const map: Record<string, string> = {};
    for (const evt of events) {
      if (evt.division && !map[evt.division]) {
        map[evt.division] = evt.ts;
      }
    }
    return map;
  }, [events]);

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: KEYFRAMES }} />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {divisions.map((div, i) => {
          const hasActive = div.agents.some((a) => activeAgents.has(a.id));
          const lastTs = lastActivity[div.id];

          return (
            <div
              key={div.id}
              className={`
                relative rounded-2xl border bg-white/5 backdrop-blur-xl p-4
                transition-all duration-500
                ${
                  hasActive
                    ? "border-white/20 shadow-lg"
                    : "border-white/10"
                }
              `}
              style={{
                contain: "layout style paint",
                animation: `neural-float ${4 + i * 0.7}s ease-in-out infinite`,
                animationDelay: `${i * 0.3}s`,
                boxShadow: hasActive
                  ? `0 0 30px ${div.color}30, 0 0 60px ${div.color}15`
                  : undefined,
              }}
            >
              {/* Colored left accent */}
              <div
                className="absolute left-0 top-3 bottom-3 w-1 rounded-full"
                style={{ backgroundColor: div.color }}
              />

              {/* Header */}
              <div className="flex items-center justify-between mb-3 pl-3">
                <h3 className="text-xs font-semibold text-white/90 truncate">
                  {div.name}
                </h3>
                <span
                  className="text-[10px] font-mono px-1.5 py-0.5 rounded-full"
                  style={{
                    backgroundColor: `${div.color}20`,
                    color: div.color,
                  }}
                >
                  {div.agent_count}
                </span>
              </div>

              {/* Agent list with animated orbs */}
              <div className="space-y-2 pl-3">
                {div.agents.map((agent) => {
                  const isActive = activeAgents.has(agent.id);
                  return (
                    <div
                      key={agent.id}
                      className="flex items-center gap-2"
                    >
                      {/* Animated orb */}
                      <div className="relative flex-shrink-0">
                        <div
                          className={`
                            w-7 h-7 rounded-full flex items-center justify-center text-xs
                            transition-opacity duration-300
                            ${isActive ? "opacity-100" : "opacity-50"}
                          `}
                          style={{
                            background: `radial-gradient(circle at 30% 30%, ${agent.color}60, ${agent.color}20)`,
                            ["--ring-color" as string]: agent.color,
                            animation: isActive
                              ? "pulse-ring 1.5s ease-out infinite"
                              : undefined,
                          }}
                        >
                          {agent.emoji}
                        </div>
                        {/* Active dot */}
                        {isActive && (
                          <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                        )}
                      </div>

                      <span
                        className={`text-[11px] truncate transition-colors duration-300 ${
                          isActive ? "text-white" : "text-slate-400"
                        }`}
                      >
                        {agent.name}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Last activity */}
              {lastTs && (
                <div className="mt-3 pl-3 text-[9px] text-slate-500 font-mono">
                  {new Date(lastTs).toLocaleTimeString("es-CO", {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
