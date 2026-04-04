"use client";

import { Settings, Sun, Moon, Type } from "lucide-react";
import { useTheme, FONT_PRESETS } from "@/components/providers/ThemeProvider";

export function PlatformSettings() {
  const { theme, setTheme, fontPreset, setFontPreset } = useTheme();

  const themeOptions = [
    { value: "light" as const, label: "Claro", icon: Sun, preview: "bg-slate-100 border-slate-300" },
    { value: "dark" as const, label: "Oscuro", icon: Moon, preview: "bg-slate-900 border-slate-700" },
  ];

  const fontKeys = Object.keys(FONT_PRESETS) as (keyof typeof FONT_PRESETS)[];

  return (
    <div className="space-y-6">
      {/* ---- Theme ---- */}
      <div className="bg-white/80 dark:bg-[#162036] rounded-2xl shadow-sm border border-gray-100 dark:border-[#1e3054] overflow-hidden">
        <div className="p-5 border-b border-gray-50 dark:border-[#1e3054]">
          <h2 className="text-base font-black text-campaign-dark dark:text-[#f1f5f9] tracking-tight flex items-center">
            <Settings size={16} className="mr-2.5 text-campaign-primary dark:text-[#4A7AE5]" />
            Tema de interfaz
          </h2>
        </div>
        <div className="p-5">
          <div className="grid grid-cols-2 gap-3">
            {themeOptions.map(({ value, label, icon: Icon, preview }) => (
              <button
                key={value}
                onClick={() => setTheme(value)}
                className={`flex items-center gap-3 px-4 py-3.5 rounded-xl border-2 transition-all text-left ${
                  theme === value
                    ? "border-campaign-primary dark:border-[#4A7AE5] bg-campaign-primary/5 dark:bg-[#4A7AE5]/10"
                    : "border-gray-100 dark:border-[#1e3054] hover:border-gray-200 dark:hover:border-[#2a3f6a]"
                }`}
              >
                <div className={`w-8 h-8 rounded-lg ${preview} border flex items-center justify-center`}>
                  <Icon size={16} className={theme === value ? "text-campaign-primary dark:text-[#4A7AE5]" : "text-slate-400"} />
                </div>
                <div>
                  <p className={`text-sm font-bold ${theme === value ? "text-campaign-primary dark:text-[#4A7AE5]" : "text-campaign-dark dark:text-slate-300"}`}>
                    {label}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ---- Font size presets ---- */}
      <div className="bg-white/80 dark:bg-[#162036] rounded-2xl shadow-sm border border-gray-100 dark:border-[#1e3054] overflow-hidden">
        <div className="p-5 border-b border-gray-50 dark:border-[#1e3054]">
          <h2 className="text-base font-black text-campaign-dark dark:text-[#f1f5f9] tracking-tight flex items-center">
            <Type size={16} className="mr-2.5 text-campaign-primary dark:text-[#4A7AE5]" />
            Estilo de lectura
          </h2>
          <p className="text-xs text-campaign-text-sec mt-1">
            Ajusta el tamaño del texto segun tu preferencia
          </p>
        </div>
        <div className="p-5 space-y-2">
          {fontKeys.map((key) => {
            const preset = FONT_PRESETS[key];
            const active = fontPreset === key;
            return (
              <button
                key={key}
                onClick={() => setFontPreset(key)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border-2 transition-all text-left ${
                  active
                    ? "border-campaign-primary dark:border-[#4A7AE5] bg-campaign-primary/5 dark:bg-[#4A7AE5]/10"
                    : "border-gray-100 dark:border-[#1e3054] hover:border-gray-200 dark:hover:border-[#2a3f6a]"
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center font-black shrink-0 ${
                    active
                      ? "bg-campaign-primary/10 dark:bg-[#4A7AE5]/20 text-campaign-primary dark:text-[#4A7AE5]"
                      : "bg-gray-50 dark:bg-[#0f1729] text-slate-400"
                  }`}
                  style={{ fontSize: `${12 * preset.scale}px` }}
                >
                  Aa
                </div>
                <div className="flex-1 min-w-0">
                  <p className={`text-sm font-bold ${active ? "text-campaign-primary dark:text-[#4A7AE5]" : "text-campaign-dark dark:text-slate-300"}`}>
                    {preset.label}
                  </p>
                  <p className="text-[11px] text-campaign-text-sec truncate">
                    {preset.description}
                  </p>
                </div>
                {active && (
                  <div className="w-2 h-2 rounded-full bg-campaign-primary dark:bg-[#4A7AE5] shrink-0" />
                )}
              </button>
            );
          })}
        </div>

        {/* Preview */}
        <div className="mx-5 mb-5 p-4 rounded-xl bg-gray-50 dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054]">
          <p className="text-[10px] font-black uppercase tracking-widest text-campaign-text-sec mb-2">Vista previa</p>
          <p className="text-campaign-dark dark:text-slate-200 font-semibold">
            Panel de Control Estrategico
          </p>
          <p className="text-campaign-text-sec text-sm mt-1">
            Este es un ejemplo de como se vera el texto en la plataforma con el estilo seleccionado.
          </p>
        </div>
      </div>
    </div>
  );
}
