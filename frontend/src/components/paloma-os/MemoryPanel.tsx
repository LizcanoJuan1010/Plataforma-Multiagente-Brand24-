"use client";

import { useState } from "react";
import { X, Brain, Trash2, Plus } from "lucide-react";
import { useMemory } from "@/hooks/useMemory";

const CATEGORIES = [
  { value: "decision", label: "Decision" },
  { value: "estrategia", label: "Estrategia" },
  { value: "talking_point", label: "Talking Point" },
  { value: "dato_clave", label: "Dato Clave" },
  { value: "alerta", label: "Alerta" },
  { value: "general", label: "General" },
];

interface MemoryPanelProps {
  agentId: string;
  /** ID del usuario autenticado — particiona las memorias (fix 2026-05).
   *  Sin esto el panel muestra vacío por seguridad. */
  userId?: string;
  onClose: () => void;
}

export function MemoryPanel({ agentId, userId, onClose }: MemoryPanelProps) {
  const { memories, isLoading, saveMemory, clearMemories } = useMemory(agentId, userId);
  const [text, setText] = useState("");
  const [category, setCategory] = useState("decision");
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!text.trim()) return;
    setSaving(true);
    await saveMemory(text, category);
    setText("");
    setSaving(false);
  };

  const handleClear = async () => {
    if (!confirm("Eliminar todas las memorias de este agente?")) return;
    await clearMemories();
  };

  return (
    <div className="absolute inset-y-0 right-0 w-80 bg-[#0B1120] border-l border-[#1e3054] flex flex-col z-10">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-[#1e3054]">
        <div className="flex items-center gap-2">
          <Brain size={16} className="text-cyan-400" />
          <span className="text-sm font-bold text-white">Memoria</span>
          <span className="text-xs text-slate-500">({memories.length})</span>
        </div>
        <button onClick={onClose} className="text-slate-500 hover:text-white transition-colors">
          <X size={16} />
        </button>
      </div>

      {/* Add memory */}
      <div className="p-4 border-b border-[#1e3054] space-y-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Nuevo recuerdo..."
          rows={2}
          className="w-full bg-[#080E1A] border border-[#1e3054] rounded-xl px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500/50 resize-none"
        />
        <div className="flex gap-2">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="flex-1 bg-[#080E1A] border border-[#1e3054] rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-500/50"
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
          <button
            onClick={handleSave}
            disabled={saving || !text.trim()}
            className="px-3 py-1.5 bg-cyan-500/20 text-cyan-400 rounded-lg text-xs font-bold hover:bg-cyan-500/30 disabled:opacity-50 transition-colors flex items-center gap-1"
          >
            <Plus size={12} />
            {saving ? "..." : "Guardar"}
          </button>
        </div>
      </div>

      {/* Memory list */}
      <div className="flex-1 overflow-y-auto p-4 space-y-2">
        {isLoading ? (
          <p className="text-xs text-slate-500 text-center">Cargando...</p>
        ) : memories.length === 0 ? (
          <p className="text-xs text-slate-500 text-center">Sin memorias guardadas</p>
        ) : (
          memories.map((m, i) => (
            <div key={i} className="bg-[#080E1A] border border-[#1e3054] rounded-xl p-3">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] px-1.5 py-0.5 bg-cyan-500/10 text-cyan-400 rounded-full font-bold">
                  {m.category}
                </span>
                {m.score !== undefined && m.score > 1 && (
                  <span className="text-[10px] text-slate-500">usado {m.score}x</span>
                )}
              </div>
              <p className="text-xs text-slate-300">{m.content}</p>
            </div>
          ))
        )}
      </div>

      {/* Clear all */}
      {memories.length > 0 && (
        <div className="p-4 border-t border-[#1e3054]">
          <button
            onClick={handleClear}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-red-400 bg-red-500/10 hover:bg-red-500/20 transition-colors"
          >
            <Trash2 size={12} />
            Limpiar todas
          </button>
        </div>
      )}
    </div>
  );
}
