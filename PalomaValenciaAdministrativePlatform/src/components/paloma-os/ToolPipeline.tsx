"use client";

import type { ToolExecution } from "@/types/paloma-os";

const TOOL_ICONS: Record<string, string> = {
  web_search: "M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z",
  read_file: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
  list_documents: "M4 6h16M4 10h16M4 14h16M4 18h16",
  google_trends: "M3 17l6-6 4 4 8-8M17 7h4v4",
  google_trends_related: "M7 7h10v10M7 17L17 7M3 21l4-4",
  google_trending: "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z",
  generate_chart: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
  save_memory: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2",
  search_news: "M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2",
  analyze_actor: "M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z",
  create_alert: "M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9",
};

const DEFAULT_ICON = "M13 10V3L4 14h7v7l9-11h-7z";

interface ToolPipelineProps {
  tools: ToolExecution[];
}

export function ToolPipeline({ tools }: ToolPipelineProps) {
  if (!tools || tools.length === 0) return null;

  return (
    <div className="space-y-2 my-2">
      {tools.map((tool, i) => (
        <div
          key={`${tool.name}-${i}`}
          className={`flex items-start gap-3 px-3 py-2 rounded-xl border text-xs ${
            tool.status === "running"
              ? "border-cyan-500/30 bg-cyan-500/5"
              : "border-green-500/30 bg-green-500/5"
          }`}
        >
          <div className="mt-0.5 shrink-0">
            {tool.status === "running" ? (
              <div className="w-4 h-4 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
            ) : (
              <svg className="w-4 h-4 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <svg className="w-3.5 h-3.5 text-slate-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d={TOOL_ICONS[tool.name] || DEFAULT_ICON} />
              </svg>
              <span className="font-semibold text-white">{tool.label}</span>
              {tool.status === "done" && tool.chars > 0 && (
                <span className="text-slate-500">({tool.chars.toLocaleString()} chars)</span>
              )}
            </div>
            {tool.args && (
              <p className="text-slate-500 mt-0.5 truncate">{tool.args}</p>
            )}
            {tool.status === "done" && tool.preview && (
              <p className="text-slate-400 mt-1 line-clamp-2">{tool.preview}</p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
