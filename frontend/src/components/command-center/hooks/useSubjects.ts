"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiBase";
import { CANDIDATE_COLORS } from "@/components/redes-sociales/CandidateSelector";
import type { Subject, MonitoringObjective } from "../types";

const FALLBACK_COLORS = [
  "#4A7AE5", "#dc2626", "#1d4ed8", "#f59e0b", "#10b981",
  "#8b5cf6", "#ec4899", "#0ea5e9", "#22c55e", "#eab308",
];

function colorFor(slug: string, given: string | undefined, idx: number): string {
  if (given) return given;
  if (CANDIDATE_COLORS[slug]) return CANDIDATE_COLORS[slug];
  return FALLBACK_COLORS[idx % FALLBACK_COLORS.length];
}

function normalize(raw: any, idx: number): Subject {
  return {
    slug: raw.slug,
    label: raw.label || raw.slug,
    type: raw.type || "person",
    color: colorFor(raw.slug, raw.color, idx),
    is_primary: !!raw.is_primary,
    is_comparable: raw.is_comparable !== false,
    is_active: raw.is_active !== false,
    priority: raw.priority ?? 1,
  };
}

/**
 * Carga los sujetos ACTIVOS del registro dinámico (`/api/subjects`) y el
 * objetivo/evento configurable (`/api/objective`). Si el backend nuevo no está
 * disponible, cae a `/api/social/sentiment/candidates` para funcionar igual.
 */
export function useSubjects() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [objective, setObjective] = useState<MonitoringObjective | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function fallback(): Promise<Subject[]> {
      try {
        const r = await apiFetch("/api/social/sentiment/candidates?days=14");
        const d = await r.json();
        const map: Record<string, string> = d?.candidates || {};
        return Object.entries(map).map(([slug, label], i) =>
          normalize({ slug, label, type: "person" }, i)
        );
      } catch {
        return [];
      }
    }

    (async () => {
      try {
        const r = await apiFetch("/api/subjects?active=true");
        const d = await r.json();
        const list = Array.isArray(d?.subjects)
          ? d.subjects.map((s: any, i: number) => normalize(s, i))
          : [];
        const finalList = list.length ? list : await fallback();
        if (!cancelled) setSubjects(finalList);
      } catch {
        const fb = await fallback();
        if (!cancelled) setSubjects(fb);
      } finally {
        if (!cancelled) setLoading(false);
      }

      try {
        const ro = await apiFetch("/api/objective");
        const od = await ro.json();
        if (!cancelled && od && typeof od === "object") {
          setObjective({
            name: od.name || "Evento",
            target_date: od.target_date || "",
            is_active: od.is_active !== false,
          });
        }
      } catch {
        /* objetivo opcional */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return { subjects, objective, loading };
}
