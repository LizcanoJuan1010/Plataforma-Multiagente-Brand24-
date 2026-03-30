"use client";

export const CANDIDATE_COLORS: Record<string, string> = {
  paloma_valencia: "#7C3AED",
  gustavo_petro: "#F59E0B",
  ivan_cepeda: "#EF4444",
  fico_gutierrez: "#3B82F6",
  sergio_fajardo: "#10B981",
  vargas_lleras: "#F97316",
};

interface CandidateSelectorProps {
  candidates: Record<string, string>;
  selected: string[];
  onToggle: (entityId: string) => void;
}

export function CandidateSelector({ candidates, selected, onToggle }: CandidateSelectorProps) {
  const entries = Object.entries(candidates);

  if (entries.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {entries.map(([id, label]) => {
        const isActive = selected.includes(id);
        const color = CANDIDATE_COLORS[id] || "#6B7280";
        return (
          <button
            key={id}
            onClick={() => onToggle(id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all duration-200 ${
              isActive
                ? "shadow-sm"
                : "bg-transparent border-gray-200 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-500 opacity-50 hover:opacity-80"
            }`}
            style={
              isActive
                ? {
                    backgroundColor: `${color}15`,
                    borderColor: `${color}40`,
                    color: color,
                  }
                : undefined
            }
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: color }}
            />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
