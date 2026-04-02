"use client";

export const ALL_CANDIDATE_IDS = [
  "paloma_valencia", "clara_lopez", "oscar_lizcano", "raul_botero",
  "miguel_uribe", "sondra_macollins", "ivan_cepeda", "abelardo_espriella",
  "claudia_lopez", "sergio_fajardo", "roy_barreras", "pipe_cordoba",
];

export const CANDIDATE_LABELS: Record<string, string> = {
  paloma_valencia: "Paloma Valencia",
  clara_lopez: "Clara Lopez",
  oscar_lizcano: "Oscar Lizcano",
  raul_botero: "Raul Botero",
  miguel_uribe: "Miguel Uribe",
  sondra_macollins: "Sondra Macollins",
  ivan_cepeda: "Ivan Cepeda",
  abelardo_espriella: "Abelardo Espriella",
  claudia_lopez: "Claudia Lopez",
  sergio_fajardo: "Sergio Fajardo",
  roy_barreras: "Roy Barreras",
  pipe_cordoba: "Pipe Cordoba",
};

export const CANDIDATE_COLORS: Record<string, string> = {
  // Candidatos presidenciales 2026
  paloma_valencia: "#7C3AED",     // Violeta — enfasis principal
  clara_lopez: "#EC4899",          // Rosa
  oscar_lizcano: "#F59E0B",       // Ambar
  raul_botero: "#14B8A6",         // Teal
  miguel_uribe: "#3B82F6",        // Azul
  sondra_macollins: "#A855F7",    // Purpura
  ivan_cepeda: "#EF4444",         // Rojo
  abelardo_espriella: "#F97316",  // Naranja
  claudia_lopez: "#06B6D4",      // Cyan
  sergio_fajardo: "#10B981",      // Esmeralda
  roy_barreras: "#8B5CF6",       // Indigo
  pipe_cordoba: "#84CC16",       // Lima
  // Temas y entidades
  centro_democratico: "#6366F1",
  pacto_historico: "#DC2626",
  gustavo_petro: "#D97706",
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
