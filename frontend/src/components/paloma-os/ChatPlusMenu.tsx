"use client";

import { useState, useRef, useEffect } from "react";
import {
  Plus,
  Paperclip,
  X,
  ChevronDown,
  ChevronUp,
  Brain,
  BookOpen,
  Check,
  Filter,
} from "lucide-react";

// ─── Types ───

export interface ChatFilters {
  agentDivisions: string[];
  knowledgeBases: string[];
}

// ─── Division & KB Definitions ───

export interface DivisionInfo {
  id: string;
  name: string;
  emoji: string;
  color: string;
  agents: string[];
}

export const DIVISIONS: DivisionInfo[] = [
  {
    id: "producto_estrategia",
    name: "Investigación y Estrategia",
    emoji: "📊",
    color: "#3B82F6",
    agents: ["trend_researcher", "feedback_synthesizer", "behavioral_nudge_engine"],
  },
  {
    id: "contexto_relaciones",
    name: "Comunicación Política",
    emoji: "📢",
    color: "#8B5CF6",
    agents: [
      "content_writer",
      "cultural_intelligence_strategist",
      "report_distribution_agent",
      "whatsapp_chatbot",
      "video_director",
      "social_media_responder",
      "youtube_interview_analyst",
      "political_profiler",
    ],
  },
  {
    id: "paid_media",
    name: "Pauta Digital",
    emoji: "🎨",
    color: "#EC4899",
    agents: ["ad_creative_strategist", "search_query_analyst"],
  },
  {
    id: "soporte_war_room",
    name: "War Room y Soporte",
    emoji: "🧠",
    color: "#06B6D4",
    agents: [
      "cerebro_central",
      "analyst_reporter",
      "calendar_manager",
      "executive_summary_generator",
      "deep_researcher",
      "platform_guide",
      "legal_compliance_checker",
      "social_media_radar",
      "fiscal_control",
      "message_manager",
    ],
  },
  {
    id: "crisis_testing",
    name: "Crisis y Verificación",
    emoji: "🛡️",
    color: "#EF4444",
    agents: [
      "crisis_predictor",
      "incident_response_commander",
      "social_media_crisis",
      "reality_checker",
    ],
  },
  {
    id: "juridico_legal",
    name: "Jurídico y Legal",
    emoji: "⚖️",
    color: "#F59E0B",
    agents: ["legal_agent"],
  },
];

export interface KnowledgeBaseInfo {
  id: string;
  name: string;
  emoji: string;
}

export const KNOWLEDGE_BASES: KnowledgeBaseInfo[] = [
  { id: "perfil_paloma.txt", name: "Perfil del Candidato", emoji: "👤" },
  { id: "voz_paloma.txt", name: "Voz y Tono", emoji: "🎙️" },
  { id: "contexto_colombia_2026.txt", name: "Contexto Colombia 2026", emoji: "🇨🇴" },
  { id: "marco_juridico_electoral.txt", name: "Marco Jurídico Electoral", emoji: "📜" },
  { id: "faq_ciudadano.txt", name: "FAQ Ciudadano", emoji: "❓" },
  { id: "objeciones_y_defensas.txt", name: "Objeciones y Defensas", emoji: "🛡️" },
  { id: "info_practica.txt", name: "Info Práctica", emoji: "📌" },
  { id: "guia_plataforma.txt", name: "Guía de Plataforma", emoji: "📖" },
];

export const ALL_DIVISION_IDS = DIVISIONS.map((d) => d.id);
export const ALL_KB_IDS = KNOWLEDGE_BASES.map((kb) => kb.id);

export function getDefaultFilters(): ChatFilters {
  return {
    agentDivisions: [...ALL_DIVISION_IDS],
    knowledgeBases: [...ALL_KB_IDS],
  };
}

export function isAllSelected(filters: ChatFilters): boolean {
  return (
    filters.agentDivisions.length === ALL_DIVISION_IDS.length &&
    filters.knowledgeBases.length === ALL_KB_IDS.length
  );
}

export function hasActiveFilters(filters: ChatFilters): boolean {
  return !isAllSelected(filters);
}

// ─── Component ───

interface ChatPlusMenuProps {
  onFilesSelected: (files: FileList) => void;
  disabled?: boolean;
  canAttachMore?: boolean;
  filters: ChatFilters;
  onFiltersChange: (filters: ChatFilters) => void;
}

export function ChatPlusMenu({
  onFilesSelected,
  disabled = false,
  canAttachMore = true,
  filters,
  onFiltersChange,
}: ChatPlusMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [showAgents, setShowAgents] = useState(false);
  const [showKB, setShowKB] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [isOpen]);

  const toggleDivision = (divId: string) => {
    const current = filters.agentDivisions;
    const next = current.includes(divId)
      ? current.filter((id) => id !== divId)
      : [...current, divId];
    // Don't allow deselecting everything
    if (next.length === 0) return;
    onFiltersChange({ ...filters, agentDivisions: next });
  };

  const toggleKB = (kbId: string) => {
    const current = filters.knowledgeBases;
    const next = current.includes(kbId)
      ? current.filter((id) => id !== kbId)
      : [...current, kbId];
    if (next.length === 0) return;
    onFiltersChange({ ...filters, knowledgeBases: next });
  };

  const toggleAllDivisions = () => {
    const allSelected = filters.agentDivisions.length === ALL_DIVISION_IDS.length;
    onFiltersChange({
      ...filters,
      agentDivisions: allSelected ? [ALL_DIVISION_IDS[0]] : [...ALL_DIVISION_IDS],
    });
  };

  const toggleAllKB = () => {
    const allSelected = filters.knowledgeBases.length === ALL_KB_IDS.length;
    onFiltersChange({
      ...filters,
      knowledgeBases: allSelected ? [ALL_KB_IDS[0]] : [...ALL_KB_IDS],
    });
  };

  const handleFileClick = () => {
    fileInputRef.current?.click();
    setIsOpen(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onFilesSelected(e.target.files);
      e.target.value = "";
    }
  };

  const activeFilters = hasActiveFilters(filters);
  const activeAgentCount = filters.agentDivisions.length;
  const activeKBCount = filters.knowledgeBases.length;

  return (
    <div className="relative" ref={menuRef}>
      {/* + Button */}
      <button
        type="button"
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        className={`shrink-0 w-10 h-10 rounded-xl flex items-center justify-center transition-all duration-200 ${
          isOpen
            ? "bg-cyan-500/20 text-cyan-400 border border-cyan-500/40 rotate-45"
            : activeFilters
            ? "bg-violet-500/15 text-violet-400 border border-violet-500/30 hover:bg-violet-500/25"
            : "text-slate-400 hover:text-cyan-400 hover:bg-cyan-500/10 border border-transparent"
        } disabled:opacity-30 disabled:cursor-not-allowed`}
        title="Opciones y filtros"
      >
        <Plus size={18} className={`transition-transform duration-200 ${isOpen ? "" : ""}`} />
      </button>

      {/* Filter indicator badge */}
      {activeFilters && !isOpen && (
        <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-violet-500 text-[9px] text-white flex items-center justify-center font-bold border border-[#0B1120]">
          <Filter size={8} />
        </span>
      )}

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,.docx,.doc,.txt,.csv,.md,.png,.jpg,.jpeg,.webp,.gif,.xlsx,.xls,.pptx,.ppt"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Popup Menu */}
      {isOpen && (
        <div className="absolute bottom-12 left-0 w-[300px] bg-[#0d1526] border border-[#1e3054] rounded-2xl shadow-2xl shadow-black/40 overflow-hidden z-50 animate-in fade-in slide-in-from-bottom-2 duration-200">
          {/* Upload file option */}
          <button
            onClick={handleFileClick}
            disabled={!canAttachMore}
            className="w-full flex items-center gap-3 px-4 py-3 text-sm text-slate-300 hover:bg-white/5 hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed border-b border-[#1e3054]"
          >
            <div className="w-8 h-8 rounded-lg bg-cyan-500/10 flex items-center justify-center">
              <Paperclip size={14} className="text-cyan-400" />
            </div>
            <div className="text-left">
              <p className="font-medium">Subir archivo</p>
              <p className="text-[10px] text-slate-500">PDF, DOC, imágenes, CSV</p>
            </div>
          </button>

          {/* Agents filter section */}
          <div className="border-b border-[#1e3054]">
            <button
              onClick={() => setShowAgents(!showAgents)}
              className="w-full flex items-center gap-3 px-4 py-3 text-sm hover:bg-white/5 transition-colors"
            >
              <div className="w-8 h-8 rounded-lg bg-violet-500/10 flex items-center justify-center">
                <Brain size={14} className="text-violet-400" />
              </div>
              <div className="flex-1 text-left">
                <p className="font-medium text-slate-300">Agentes IA</p>
                <p className="text-[10px] text-slate-500">
                  {activeAgentCount === ALL_DIVISION_IDS.length
                    ? "Todos activos"
                    : `${activeAgentCount} de ${ALL_DIVISION_IDS.length} divisiones`}
                </p>
              </div>
              {showAgents ? (
                <ChevronUp size={14} className="text-slate-500" />
              ) : (
                <ChevronDown size={14} className="text-slate-500" />
              )}
            </button>

            {showAgents && (
              <div className="px-3 pb-3 space-y-1">
                {/* Select all toggle */}
                <button
                  onClick={toggleAllDivisions}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[11px] text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
                >
                  <div
                    className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                      activeAgentCount === ALL_DIVISION_IDS.length
                        ? "bg-violet-500 border-violet-500"
                        : "border-slate-600"
                    }`}
                  >
                    {activeAgentCount === ALL_DIVISION_IDS.length && (
                      <Check size={10} className="text-white" />
                    )}
                  </div>
                  <span className="font-medium">
                    {activeAgentCount === ALL_DIVISION_IDS.length
                      ? "Deseleccionar todos"
                      : "Seleccionar todos"}
                  </span>
                </button>

                {DIVISIONS.map((div) => {
                  const isActive = filters.agentDivisions.includes(div.id);
                  return (
                    <button
                      key={div.id}
                      onClick={() => toggleDivision(div.id)}
                      className={`w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-xs transition-all ${
                        isActive
                          ? "bg-white/5 text-white"
                          : "text-slate-500 hover:text-slate-300 hover:bg-white/[0.02]"
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                          isActive
                            ? "border-transparent"
                            : "border-slate-600"
                        }`}
                        style={isActive ? { backgroundColor: div.color } : {}}
                      >
                        {isActive && <Check size={10} className="text-white" />}
                      </div>
                      <span className="text-sm">{div.emoji}</span>
                      <span className="font-medium truncate">{div.name}</span>
                      <span className="text-[10px] text-slate-600 ml-auto">
                        {div.agents.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Knowledge Bases filter section */}
          <div>
            <button
              onClick={() => setShowKB(!showKB)}
              className="w-full flex items-center gap-3 px-4 py-3 text-sm hover:bg-white/5 transition-colors"
            >
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center">
                <BookOpen size={14} className="text-emerald-400" />
              </div>
              <div className="flex-1 text-left">
                <p className="font-medium text-slate-300">Base de Conocimiento</p>
                <p className="text-[10px] text-slate-500">
                  {activeKBCount === ALL_KB_IDS.length
                    ? "Todas activas"
                    : `${activeKBCount} de ${ALL_KB_IDS.length} fuentes`}
                </p>
              </div>
              {showKB ? (
                <ChevronUp size={14} className="text-slate-500" />
              ) : (
                <ChevronDown size={14} className="text-slate-500" />
              )}
            </button>

            {showKB && (
              <div className="px-3 pb-3 space-y-1">
                {/* Select all toggle */}
                <button
                  onClick={toggleAllKB}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[11px] text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
                >
                  <div
                    className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                      activeKBCount === ALL_KB_IDS.length
                        ? "bg-emerald-500 border-emerald-500"
                        : "border-slate-600"
                    }`}
                  >
                    {activeKBCount === ALL_KB_IDS.length && (
                      <Check size={10} className="text-white" />
                    )}
                  </div>
                  <span className="font-medium">
                    {activeKBCount === ALL_KB_IDS.length
                      ? "Deseleccionar todas"
                      : "Seleccionar todas"}
                  </span>
                </button>

                {KNOWLEDGE_BASES.map((kb) => {
                  const isActive = filters.knowledgeBases.includes(kb.id);
                  return (
                    <button
                      key={kb.id}
                      onClick={() => toggleKB(kb.id)}
                      className={`w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-xs transition-all ${
                        isActive
                          ? "bg-white/5 text-white"
                          : "text-slate-500 hover:text-slate-300 hover:bg-white/[0.02]"
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                          isActive
                            ? "bg-emerald-500 border-emerald-500"
                            : "border-slate-600"
                        }`}
                      >
                        {isActive && <Check size={10} className="text-white" />}
                      </div>
                      <span className="text-sm">{kb.emoji}</span>
                      <span className="font-medium truncate">{kb.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Active filters summary & reset */}
          {activeFilters && (
            <div className="px-4 py-2.5 border-t border-[#1e3054] bg-violet-500/5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-violet-400 font-medium">
                  Filtros activos
                </span>
                <button
                  onClick={() => onFiltersChange(getDefaultFilters())}
                  className="text-[10px] text-slate-500 hover:text-white transition-colors flex items-center gap-1"
                >
                  <X size={10} />
                  Restablecer
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
