"use client";

import { useEffect, useState } from "react";
import { Save, ToggleLeft, ToggleRight, AlertTriangle } from "lucide-react";
import type { SocialSettings } from "@/types/social-media";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

export default function ConfiguracionPage() {
  const [settings, setSettings] = useState<SocialSettings | null>(null);
  const [keywordsText, setKeywordsText] = useState("");
  const [interval, setInterval_] = useState(900);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  useEffect(() => {
    fetch(`${PALOMA_OS_URL}/api/social/settings`)
      .then((r) => r.json())
      .then((data: SocialSettings) => {
        setSettings(data);
        setKeywordsText(data.keywords?.join(", ") || "");
        setInterval_(data.poll_interval_seconds || 900);
      })
      .catch(() => {});
  }, []);

  const handleSave = async () => {
    setSaving(true);
    const keywords = keywordsText.split(",").map((k) => k.trim()).filter(Boolean);
    try {
      const res = await fetch(`${PALOMA_OS_URL}/api/social/settings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keywords, poll_interval_seconds: interval }),
      });
      const data = await res.json();
      setSettings(data);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {}
    setSaving(false);
  };

  const toggleApproval = async () => {
    if (settings?.human_approval_enabled) {
      setShowConfirmModal(true);
    } else {
      const res = await fetch(`${PALOMA_OS_URL}/api/social/settings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ human_approval_enabled: true }),
      });
      const data = await res.json();
      setSettings(data);
    }
  };

  const confirmDisable = async () => {
    const res = await fetch(`${PALOMA_OS_URL}/api/social/settings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ human_approval_enabled: false }),
    });
    const data = await res.json();
    setSettings(data);
    setShowConfirmModal(false);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-black text-campaign-text dark:text-white tracking-tight">
          Configuracion
        </h1>
        <p className="text-sm text-campaign-text-sec dark:text-slate-400 mt-1">
          Ajustes del sistema de monitoreo de redes sociales
        </p>
      </div>

      {/* Human Approval Toggle */}
      <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
        <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500 mb-4">
          Aprobacion de Respuestas
        </h3>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {settings?.human_approval_enabled ? (
              <ToggleRight size={32} className="text-emerald-400" />
            ) : (
              <ToggleLeft size={32} className="text-red-400" />
            )}
            <div>
              <span className="text-sm font-bold text-campaign-text dark:text-white">
                Aprobacion Humana {settings?.human_approval_enabled ? "Activada" : "Desactivada"}
              </span>
              <p className="text-xs text-campaign-text-sec dark:text-slate-500 mt-0.5">
                {settings?.human_approval_enabled
                  ? "Las respuestas generadas por agentes esperan aprobacion manual antes de publicarse"
                  : "Las respuestas se publican automaticamente si pasan compliance legal"}
              </p>
            </div>
          </div>
          <button
            onClick={toggleApproval}
            className={`px-4 py-2 rounded-xl text-sm font-bold transition-colors ${
              settings?.human_approval_enabled
                ? "bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
                : "bg-red-500/10 text-red-400 hover:bg-red-500/20"
            }`}
          >
            {settings?.human_approval_enabled ? "Desactivar" : "Activar"}
          </button>
        </div>
      </div>

      {/* Keywords */}
      <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
        <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500 mb-4">
          Keywords Monitoreadas
        </h3>
        <textarea
          value={keywordsText}
          onChange={(e) => setKeywordsText(e.target.value)}
          rows={3}
          placeholder="Paloma Valencia, PalomaValencia, ConFirmezaYCorazon"
          className="w-full text-sm px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#0d1829] border border-gray-200 dark:border-[#1e3054] text-campaign-text dark:text-slate-300 resize-none"
        />
        <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 mt-1">
          Separar con comas. Estas keywords se usan para buscar menciones en todas las plataformas.
        </p>
      </div>

      {/* Poll interval */}
      <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
        <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500 mb-4">
          Intervalo de Recoleccion
        </h3>
        <div className="flex items-center gap-4">
          <select
            value={interval}
            onChange={(e) => setInterval_(Number(e.target.value))}
            className="text-sm px-4 py-2 rounded-xl bg-gray-50 dark:bg-[#0d1829] border border-gray-200 dark:border-[#1e3054] text-campaign-text dark:text-slate-300"
          >
            <option value={300}>Cada 5 minutos</option>
            <option value={600}>Cada 10 minutos</option>
            <option value={900}>Cada 15 minutos</option>
            <option value={1800}>Cada 30 minutos</option>
            <option value={3600}>Cada hora</option>
          </select>
          <span className="text-xs text-campaign-text-sec dark:text-slate-500">
            Frecuencia de busqueda automatica en redes sociales
          </span>
        </div>
      </div>

      {/* Save button */}
      <div className="flex justify-end">
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold bg-campaign-primary text-white hover:bg-campaign-primary/90 transition-colors disabled:opacity-50"
        >
          <Save size={16} />
          {saving ? "Guardando..." : saved ? "Guardado!" : "Guardar Cambios"}
        </button>
      </div>

      {/* Confirmation modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white dark:bg-[#162036] rounded-3xl p-6 max-w-md mx-4 shadow-2xl">
            <div className="flex items-center gap-2 mb-4">
              <AlertTriangle size={20} className="text-yellow-500" />
              <h3 className="text-lg font-black text-campaign-text dark:text-white">
                Desactivar aprobacion humana
              </h3>
            </div>
            <p className="text-sm text-campaign-text-sec dark:text-slate-400 mb-6">
              Las respuestas se publicaran automaticamente si pasan la verificacion de compliance legal.
              Los agentes podran responder sin revision humana previa.
              <br /><br />
              <strong className="text-campaign-text dark:text-white">Estas seguro?</strong>
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-campaign-text-sec dark:text-slate-400"
              >
                Cancelar
              </button>
              <button
                onClick={confirmDisable}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-red-500/10 text-red-400 hover:bg-red-500/20"
              >
                Si, desactivar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
