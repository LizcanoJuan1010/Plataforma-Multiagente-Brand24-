"use client";

import { Sun, Moon } from "lucide-react";
import { useTheme } from "@/components/providers/ThemeProvider";

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();

  return (
    <button
      onClick={toggleTheme}
      className="p-2.5 rounded-xl bg-campaign-bg/80 dark:bg-muted text-campaign-text-sec hover:text-campaign-primary dark:hover:text-campaign-yellow transition-all hover:scale-105 active:scale-95 border border-gray-100 dark:border-border"
      title={theme === "light" ? "Modo oscuro" : "Modo claro"}
    >
      {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
    </button>
  );
}
