"use client";

import { Building2, Landmark, Users, UserCheck, Vote, ChevronRight, TrendingUp, AlertTriangle, RefreshCw } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { useRouter } from "next/navigation";

export interface ModuleInfo {
  key: string;
  label: string;
  count: number;
  totalVotes: number;
}

const MODULE_CONFIG: Record<string, { icon: typeof Building2; gradient: string; accentColor: string; glowColor: string }> = {
  Senado: {
    icon: Building2,
    gradient: "from-[#1F3F78] to-[#4A7AE5]",
    accentColor: "#4A7AE5",
    glowColor: "shadow-[#4A7AE5]/20",
  },
  "Cámara": {
    icon: Landmark,
    gradient: "from-[#7C3AED] to-[#A78BFA]",
    accentColor: "#A78BFA",
    glowColor: "shadow-purple-500/20",
  },
  Diputados: {
    icon: Users,
    gradient: "from-[#059669] to-[#34D399]",
    accentColor: "#34D399",
    glowColor: "shadow-emerald-500/20",
  },
  Concejales: {
    icon: UserCheck,
    gradient: "from-[#D97706] to-[#FBBF24]",
    accentColor: "#FBBF24",
    glowColor: "shadow-amber-500/20",
  },
  Ediles: {
    icon: Vote,
    gradient: "from-[#DC2626] to-[#F87171]",
    accentColor: "#F87171",
    glowColor: "shadow-red-500/20",
  },
};

// Fallback for modules with accents (Cámara)
function getConfig(label: string) {
  return MODULE_CONFIG[label] || MODULE_CONFIG[label.normalize("NFD").replace(/[\u0300-\u036f]/g, "")] || MODULE_CONFIG["Senado"];
}

interface ModuleSelectorProps {
  modules: ModuleInfo[];
  totalRecords: number;
  onSelect: (moduleKey: string) => void;
  fetchError?: string | null;
}

export function ModuleSelector({ modules, totalRecords, onSelect, fetchError }: ModuleSelectorProps) {
  const prefersReduced = useReducedMotion();
  const router = useRouter();

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-campaign-primary to-[#4A7AE5] flex items-center justify-center shadow-lg shadow-campaign-primary/20">
            <Users size={24} className="text-white" />
          </div>
          <div>
            <h1 className="text-3xl md:text-4xl font-black text-campaign-dark dark:text-[#f1f5f9] tracking-tight">
              Directorio Politico
            </h1>
            <p className="text-sm text-campaign-text-sec font-medium">
              {totalRecords.toLocaleString()} actores politicos registrados
            </p>
          </div>
        </div>
      </div>

      {/* Error state */}
      {(fetchError || (totalRecords === 0 && modules.length === 0)) && (
        <div className="bg-[#1a1425] border border-amber-500/30 rounded-2xl p-6 space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle size={20} className="text-amber-400 mt-0.5 shrink-0" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-amber-300">
                {fetchError ? "Error cargando el directorio" : "No se encontraron actores politicos"}
              </p>
              <p className="text-xs text-slate-400">
                {fetchError
                  ? "No se pudo conectar con Google Sheets. Verifica las credenciales y permisos del Service Account."
                  : "Las hojas de Google Sheets pueden estar vacias o no accesibles. Verifica que las pestanas SENADO, CAMARA, DIPUTADOS, CONCEJALES y EDILES tengan datos."}
              </p>
            </div>
          </div>
          <button
            onClick={() => router.refresh()}
            className="flex items-center gap-2 px-4 py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 rounded-xl text-sm font-bold transition-colors"
          >
            <RefreshCw size={14} />
            Reintentar
          </button>
        </div>
      )}

      {/* Subtitle */}
      {modules.length > 0 && (
        <div className="flex items-center gap-3">
          <div className="w-1.5 h-6 bg-campaign-yellow rounded-full" />
          <p className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60">
            Selecciona una Agrupacion Electoral
          </p>
        </div>
      )}

      {/* Module Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-5">
        {modules.map((mod, idx) => {
          const config = getConfig(mod.label);
          const Icon = config.icon;

          return (
            <motion.div
              key={mod.key}
              initial={prefersReduced ? false : { opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: Math.min(idx * 0.08, 0.4), ease: "easeOut" }}
            >
              <button
                onClick={() => onSelect(mod.key)}
                className={`w-full text-left bg-gradient-to-br from-[#0f1729] to-[#162036] border border-[#1e3054] rounded-[32px] p-7 min-h-[280px] flex flex-col justify-between relative overflow-hidden group hover:border-[${config.accentColor}]/40 hover:shadow-xl ${config.glowColor} hover:scale-[1.03] active:scale-[0.98] transition-all duration-300 cursor-pointer`}
              >
                {/* Decorative blur circles */}
                <div
                  className="absolute -top-16 -right-16 w-40 h-40 rounded-full blur-3xl opacity-20 group-hover:opacity-40 transition-opacity duration-500"
                  style={{ backgroundColor: config.accentColor }}
                />
                <div
                  className="absolute -bottom-10 -left-10 w-28 h-28 rounded-full blur-3xl opacity-10 group-hover:opacity-25 transition-opacity duration-500"
                  style={{ backgroundColor: config.accentColor }}
                />

                {/* Top Section */}
                <div className="relative z-10">
                  <div
                    className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${config.gradient} flex items-center justify-center shadow-lg mb-5 group-hover:scale-110 transition-transform duration-300`}
                  >
                    <Icon size={28} className="text-white" />
                  </div>
                  <h3 className="text-xl font-black text-[#f1f5f9] tracking-tight mb-1 group-hover:text-white transition-colors">
                    {mod.label}
                  </h3>
                  <p className="text-sm font-bold text-slate-400 tabular-nums">
                    {mod.count.toLocaleString()} actores
                  </p>
                </div>

                {/* Bottom Section */}
                <div className="relative z-10 space-y-4 mt-6">
                  {/* Votes */}
                  <div className="flex items-center gap-2">
                    <TrendingUp size={14} className="text-slate-500" />
                    <span className="text-xs font-bold text-slate-500">
                      {mod.totalVotes.toLocaleString()} votos
                    </span>
                  </div>

                  {/* Accent line */}
                  <div className="h-[2px] rounded-full bg-[#1e3054] overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${config.gradient} group-hover:w-full transition-all duration-500`}
                      style={{ width: "30%" }}
                    />
                  </div>

                  {/* CTA */}
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 group-hover:text-slate-300 transition-colors">
                      Explorar Modulo
                    </span>
                    <div className="w-8 h-8 rounded-xl bg-white/5 flex items-center justify-center group-hover:bg-white/10 transition-colors">
                      <ChevronRight size={14} className="text-slate-400 group-hover:text-white group-hover:translate-x-0.5 transition-all" />
                    </div>
                  </div>
                </div>
              </button>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
