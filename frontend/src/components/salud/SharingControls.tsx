"use client";

import { useState } from "react";
import { Save } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const ALL_METRICS = [
  { key: "heart_rate",              label: "Ritmo cardiaco" },
  { key: "heart_rate_resting",      label: "FC en reposo" },
  { key: "hrv",                     label: "HRV" },
  { key: "spo2",                    label: "SpO2" },
  { key: "steps",                   label: "Pasos" },
  { key: "calories",                label: "Calorias" },
  { key: "sleep_duration_min",      label: "Duracion sueno" },
  { key: "sleep_score",             label: "Score de sueno" },
  { key: "recovery_score",          label: "Recuperacion" },
  { key: "strain",                  label: "Strain" },
  { key: "blood_pressure_systolic", label: "Presion sistolica" },
  { key: "blood_pressure_diastolic",label: "Presion diastolica" },
  { key: "temperature",             label: "Temperatura" },
];

interface Props {
  userId: string;
  provider: string;
  initial: string[];
  onSaved?: () => void;
}

export function SharingControls({ userId, provider, initial, onSaved }: Props) {
  const [selected, setSelected] = useState<Set<string>>(new Set(initial));
  const [saving, setSaving] = useState(false);

  const toggle = (k: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      await fetch(`${API_URL}/api/salud/wearables/sharing`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: userId,
          provider,
          metrics: Array.from(selected),
        }),
      });
      onSaved?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-[#0f1729] border border-[#1e3054] rounded-3xl p-6">
      <h4 className="text-sm font-bold text-white mb-1">Compartir metricas — {provider}</h4>
      <p className="text-[11px] text-slate-500 mb-4">
        Solo las metricas seleccionadas seran visibles para los grupos en los que participas.
      </p>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
        {ALL_METRICS.map((m) => (
          <label
            key={m.key}
            className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer"
          >
            <input
              type="checkbox"
              checked={selected.has(m.key)}
              onChange={() => toggle(m.key)}
              className="accent-emerald-500"
            />
            {m.label}
          </label>
        ))}
      </div>
      <button
        onClick={save}
        disabled={saving}
        className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-sm font-bold hover:bg-emerald-500/25 disabled:opacity-50"
      >
        <Save size={14} /> {saving ? "Guardando..." : "Guardar"}
      </button>
    </div>
  );
}
