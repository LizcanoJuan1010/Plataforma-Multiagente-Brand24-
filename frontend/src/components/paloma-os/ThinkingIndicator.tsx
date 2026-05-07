"use client";

import { Brain } from "lucide-react";
import type { ThinkingState } from "@/hooks/useOrchestratorChat";

interface ThinkingIndicatorProps {
  text?: string;
  state?: ThinkingState | null;
  reasoning?: boolean;
}

export function ThinkingIndicator({ text, state, reasoning }: ThinkingIndicatorProps) {
  // Support both legacy (text-only) and new (state) usage
  const message = state?.message || text;
  const type = state?.type || "general";

  if (!message) return null;

  return (
    <div className="flex items-center gap-3 px-4 py-3 text-sm">
      {reasoning ? (
        <Brain size={16} className="text-violet-400 animate-pulse shrink-0" />
      ) : type === "tool_calling" ? (
        <div className="w-4 h-4 border-2 border-amber-400/30 border-t-amber-400 rounded-full animate-spin shrink-0" />
      ) : type === "generating" ? (
        <div className="flex gap-1 shrink-0">
          <span className="w-2 h-2 bg-emerald-400 rounded-full animate-bounce [animation-delay:0ms]" />
          <span className="w-2 h-2 bg-emerald-400 rounded-full animate-bounce [animation-delay:150ms]" />
          <span className="w-2 h-2 bg-emerald-400 rounded-full animate-bounce [animation-delay:300ms]" />
        </div>
      ) : (
        <div className="flex gap-1 shrink-0">
          <span className="w-2 h-2 bg-cyan-400 rounded-full animate-bounce [animation-delay:0ms]" />
          <span className="w-2 h-2 bg-cyan-400 rounded-full animate-bounce [animation-delay:150ms]" />
          <span className="w-2 h-2 bg-cyan-400 rounded-full animate-bounce [animation-delay:300ms]" />
        </div>
      )}
      <span className={reasoning ? "text-violet-300 italic" : "text-slate-400 italic"}>
        {reasoning ? `🧠 Razonando — ${message}` : message}
      </span>
    </div>
  );
}
