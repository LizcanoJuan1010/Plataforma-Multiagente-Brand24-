"use client";

import { createContext, useContext, useEffect, useState } from "react";

type Theme = "light" | "dark";
type FontPreset = "compact" | "normal" | "comfortable" | "relaxed";

interface FontPresetConfig {
  label: string;
  description: string;
  baseSize: string;   // rem for html
  scale: number;      // multiplier vs normal
}

export const FONT_PRESETS: Record<FontPreset, FontPresetConfig> = {
  compact: {
    label: "Compacto",
    description: "Texto pequeño, mas contenido visible",
    baseSize: "14px",
    scale: 0.875,
  },
  normal: {
    label: "Normal",
    description: "Tamaño predeterminado de la plataforma",
    baseSize: "16px",
    scale: 1,
  },
  comfortable: {
    label: "Comodo",
    description: "Texto mas grande, lectura facil",
    baseSize: "17px",
    scale: 1.0625,
  },
  relaxed: {
    label: "Relajado",
    description: "Texto grande, ideal para descanso visual",
    baseSize: "18px",
    scale: 1.125,
  },
};

interface ThemeContextValue {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (t: Theme) => void;
  fontPreset: FontPreset;
  setFontPreset: (p: FontPreset) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  toggleTheme: () => {},
  setTheme: () => {},
  fontPreset: "normal",
  setFontPreset: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("dark");
  const [fontPreset, setFontPresetState] = useState<FontPreset>("normal");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const storedTheme = localStorage.getItem("theme") as Theme | null;
    const storedFont = localStorage.getItem("fontPreset") as FontPreset | null;
    const preferred = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    const initial = storedTheme || preferred;
    const initialFont = storedFont || "normal";
    setThemeState(initial);
    setFontPresetState(initialFont);
    document.documentElement.classList.toggle("dark", initial === "dark");
    document.documentElement.style.fontSize = FONT_PRESETS[initialFont].baseSize;
    setMounted(true);
  }, []);

  const applyTheme = (t: Theme) => {
    setThemeState(t);
    localStorage.setItem("theme", t);
    document.documentElement.classList.toggle("dark", t === "dark");
  };

  const toggleTheme = () => {
    applyTheme(theme === "light" ? "dark" : "light");
  };

  const setFontPreset = (p: FontPreset) => {
    setFontPresetState(p);
    localStorage.setItem("fontPreset", p);
    document.documentElement.style.fontSize = FONT_PRESETS[p].baseSize;
  };

  if (!mounted) return <>{children}</>;

  return (
    <ThemeContext.Provider
      value={{
        theme,
        toggleTheme,
        setTheme: applyTheme,
        fontPreset,
        setFontPreset,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}
