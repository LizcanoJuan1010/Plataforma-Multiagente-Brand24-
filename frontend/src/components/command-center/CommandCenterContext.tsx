"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useSubjects } from "./hooks/useSubjects";
import type { Subject, MonitoringObjective } from "./types";

interface CommandCenterValue {
  // Registro
  subjects: Subject[];
  objective: MonitoringObjective | null;
  loading: boolean;
  // Sujeto principal
  primary: Subject | null;
  primarySlug: string;
  setPrimarySlug: (slug: string) => void;
  // Comparación secundaria
  comparison: Subject[];
  comparisonSlugs: string[];
  toggleComparison: (slug: string) => void;
  clearComparison: () => void;
  comparableSubjects: Subject[];
  comparableSlugs: string[];
  // Filtros globales
  days: number;
  setDays: (d: number) => void;
  platform: string;
  setPlatform: (p: string) => void;
  // Auto-refresh
  tick: number;
}

const Ctx = createContext<CommandCenterValue | null>(null);

export function useCommandCenter(): CommandCenterValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useCommandCenter must be used within CommandCenterProvider");
  return v;
}

export function CommandCenterProvider({ children }: { children: ReactNode }) {
  const { subjects, objective, loading } = useSubjects();

  const [primarySlug, setPrimarySlug] = useState<string>("");
  const [comparisonSlugs, setComparisonSlugs] = useState<string[]>([]);
  const [days, setDays] = useState(14);
  const [platform, setPlatform] = useState("all");
  const [tick, setTick] = useState(0);

  // Sujetos comparables (personas/marcas/instituciones activas).
  const comparableSubjects = useMemo(
    () => subjects.filter((s) => s.is_comparable !== false),
    [subjects]
  );
  const comparableSlugs = useMemo(() => comparableSubjects.map((s) => s.slug), [comparableSubjects]);

  // Default del sujeto principal cuando llegan los datos.
  useEffect(() => {
    if (primarySlug || subjects.length === 0) return;
    const flagged = subjects.find((s) => s.is_primary);
    const firstPerson = comparableSubjects.find((s) => s.type === "person") || comparableSubjects[0];
    setPrimarySlug((flagged || firstPerson || subjects[0]).slug);
  }, [subjects, comparableSubjects, primarySlug]);

  // Auto-refresh cada 60s.
  useEffect(() => {
    const iv = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(iv);
  }, []);

  const primary = useMemo(
    () => subjects.find((s) => s.slug === primarySlug) || null,
    [subjects, primarySlug]
  );

  const comparison = useMemo(
    () => comparisonSlugs.map((slug) => subjects.find((s) => s.slug === slug)).filter(Boolean) as Subject[],
    [comparisonSlugs, subjects]
  );

  const value: CommandCenterValue = {
    subjects, objective, loading,
    primary, primarySlug,
    setPrimarySlug: (slug) => { setPrimarySlug(slug); setComparisonSlugs((p) => p.filter((s) => s !== slug)); },
    comparison, comparisonSlugs,
    toggleComparison: (slug) =>
      setComparisonSlugs((prev) => prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]),
    clearComparison: () => setComparisonSlugs([]),
    comparableSubjects, comparableSlugs,
    days, setDays, platform, setPlatform,
    tick,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
