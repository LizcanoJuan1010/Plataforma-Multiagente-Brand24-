"use client";

import { useState } from "react";
import {
  Brain,
  BookOpen,
  Zap,
  Users,
  Shield,
  Info,
  ChevronDown,
  ChevronUp,
  Check,
  Wrench,
  Sparkles,
  Database,
  Globe,
  Layers,
  HeartPulse,
  DollarSign,
  Scale,
  Vote,
  Radio,
  Target,
  Megaphone,
} from "lucide-react";

// ═══════════════════════════════════════════════════════════
//  PERFILES — Dominios que el chat puede atender
// ═══════════════════════════════════════════════════════════

interface ProfileDef {
  id: string;
  name: string;
  emoji: string;
  color: string;
  module: string;
  description: string;
  capabilities: string[];
  agents: string[];
  knowledgeBase: string[];
  status: "activo" | "parcial" | "pendiente";
}

const PROFILES: ProfileDef[] = [
  {
    id: "campana_politica",
    name: "Campana Politica",
    emoji: "🏛️",
    color: "#8B5CF6",
    module: "Intel / Politico / Redes",
    description: "Inteligencia politica, estrategia de campana, contenido, monitoreo social, crisis y comunicacion para Paloma Valencia 2026",
    capabilities: [
      "Investigacion de tendencias y opinion publica",
      "Creacion de contenido para redes sociales",
      "Analisis de actores politicos (OSINT)",
      "Planificacion de video y pauta digital",
      "Monitoreo de redes y alertas en tiempo real",
      "Prediccion y manejo de crisis reputacional",
      "Compliance electoral (Ley 996, CNE)",
      "Estrategia diaria de comunicacion",
      "Gestion de WhatsApp y Telegram",
      "Resumen ejecutivo y briefing diario",
    ],
    agents: ["cerebro_central", "trend_researcher", "content_writer", "video_director", "social_media_radar", "crisis_predictor", "political_profiler", "deep_researcher", "legal_compliance_checker"],
    knowledgeBase: ["perfil_paloma.txt", "voz_paloma.txt", "contexto_colombia_2026.txt", "marco_juridico_electoral.txt", "faq_ciudadano.txt", "objeciones_y_defensas.txt"],
    status: "activo",
  },
  {
    id: "salud_integral",
    name: "Salud 360",
    emoji: "🏥",
    color: "#EF4444",
    module: "Salud",
    description: "Sistema multi-agente de inteligencia medica con 9 especialistas para consultas clinicas, farmacologia, nutricion y navegacion del sistema de salud colombiano",
    capabilities: [
      "Consulta medica con multiples especialidades",
      "Verificacion de interacciones medicamentosas",
      "Protocolos de medicina preventiva y tamizaje",
      "Nutricion clinica y estilo de vida",
      "Medicina integrativa con niveles de evidencia",
      "Navegacion del sistema de salud (EPS, PBS, MIPRES)",
      "Analisis del sector salud colombiano",
      "Gestion de pacientes, citas y examenes",
    ],
    agents: ["salud_360"],
    knowledgeBase: [],
    status: "activo",
  },
  {
    id: "astrologia",
    name: "Astrologia",
    emoji: "✨",
    color: "#F59E0B",
    module: "Astro",
    description: "Sistema de 7 agentes astrologicos especializados: carta natal, transitos, sinastria, astrologia horaria, mundana y consulta diaria",
    capabilities: [
      "Lectura de carta natal completa",
      "Analisis de transitos y progresiones",
      "Compatibilidad y sinastria de parejas",
      "Consejo astrologico diario personalizado",
      "Astrologia mundana y ciclos planetarios",
      "Astrologia horaria (preguntas si/no)",
      "Fechas optimas para eventos (electiva)",
    ],
    agents: ["hermes", "urania", "kronos", "eros", "helios", "gaia", "pythia"],
    knowledgeBase: [],
    status: "activo",
  },
  {
    id: "finanzas",
    name: "Control Financiero",
    emoji: "💰",
    color: "#10B981",
    module: "Finanzas",
    description: "Gestion de presupuesto, registros de ingresos/gastos, plan de compras y monitoreo de contratos publicos SECOP II",
    capabilities: [
      "Registro de ingresos y gastos con categorias",
      "Resumen financiero y tendencias",
      "Gastos por categoria y mes",
      "Solicitudes de compra y aprobacion",
      "Monitoreo de contratos publicos (SECOP II)",
      "Deteccion de anomalias en contratacion",
    ],
    agents: ["fiscal_control", "analyst_reporter"],
    knowledgeBase: [],
    status: "activo",
  },
  {
    id: "juridico",
    name: "Juridico y Legal",
    emoji: "⚖️",
    color: "#3B82F6",
    module: "Intel / Juridico",
    description: "Monitoreo legislativo, compliance electoral, analisis de riesgos legales y verificacion de contenido contra regulaciones",
    capabilities: [
      "Monitoreo de legislacion vigente",
      "Deteccion de riesgos legales",
      "Compliance electoral CNE",
      "Busqueda de fuentes juridicas",
      "Alertas de casos legales activos",
      "Evaluacion de riesgo legal",
    ],
    agents: ["legal_agent", "legal_compliance_checker"],
    knowledgeBase: ["marco_juridico_electoral.txt"],
    status: "activo",
  },
  {
    id: "investigacion",
    name: "Investigacion Profunda",
    emoji: "🔬",
    color: "#06B6D4",
    module: "Intel",
    description: "Investigaciones autonomas multi-paso sobre cualquier tema politico, social o de interes usando multiples fuentes",
    capabilities: [
      "Investigacion autonoma multi-fuente",
      "Web scraping avanzado (Firecrawl)",
      "Analisis de Google Trends historico",
      "Verificacion de hechos (fact-checking)",
      "Analisis de entrevistas y debates",
      "Reportes ejecutivos con datos",
    ],
    agents: ["deep_researcher", "reality_checker", "youtube_interview_analyst"],
    knowledgeBase: ["contexto_colombia_2026.txt"],
    status: "activo",
  },
];

// ═══════════════════════════════════════════════════════════
//  AGENT DEFINITIONS — Full catalog from backend
// ═══════════════════════════════════════════════════════════

interface AgentInfo {
  id: string;
  name: string;
  emoji: string;
  division: string;
  divisionName: string;
  color: string;
  description: string;
  tools: string[];
  type: string;
}

const AGENTS: AgentInfo[] = [
  // Producto y Estrategia
  { id: "trend_researcher", name: "Investigador de Tendencias", emoji: "📊", division: "producto_estrategia", divisionName: "Producto y Estrategia", color: "#3B82F6", description: "Monitorea opinion publica y tendencias en tiempo real", tools: ["web_search", "google_trends", "firecrawl"], type: "analytical" },
  { id: "feedback_synthesizer", name: "Sintetizador de Retroalimentacion", emoji: "📝", division: "producto_estrategia", divisionName: "Producto y Estrategia", color: "#3B82F6", description: "Analiza patrones en feedback ciudadano", tools: ["web_search", "social_search"], type: "analytical" },
  { id: "behavioral_nudge_engine", name: "Motor de Impulso Conductual", emoji: "🧠", division: "producto_estrategia", divisionName: "Producto y Estrategia", color: "#3B82F6", description: "Estrategias de movilizacion con psicologia conductual", tools: ["web_search"], type: "analytical" },
  // Comunicacion Politica
  { id: "content_writer", name: "Escritor Politico", emoji: "✍️", division: "contexto_relaciones", divisionName: "Comunicacion Politica", color: "#8B5CF6", description: "Crea contenido diario para cada plataforma", tools: ["web_search", "create_draft_post", "get_content_calendar"], type: "creative" },
  { id: "video_director", name: "Director de Video", emoji: "🎬", division: "contexto_relaciones", divisionName: "Comunicacion Politica", color: "#8B5CF6", description: "Planifica estrategia semanal de video", tools: ["web_search", "create_video_brief"], type: "creative" },
  { id: "social_media_responder", name: "Estratega de Respuesta Social", emoji: "💬", division: "contexto_relaciones", divisionName: "Comunicacion Politica", color: "#8B5CF6", description: "Analiza actividad en redes y genera respuestas", tools: ["social_search", "social_get_stats"], type: "creative" },
  { id: "political_profiler", name: "Perfilador Politico (OSINT)", emoji: "🔍", division: "contexto_relaciones", divisionName: "Comunicacion Politica", color: "#8B5CF6", description: "Genera perfiles de inteligencia de actores politicos", tools: ["web_search", "firecrawl", "analyze_actor"], type: "analytical" },
  { id: "cultural_intelligence_strategist", name: "Estratega Cultural", emoji: "🌎", division: "contexto_relaciones", divisionName: "Comunicacion Politica", color: "#8B5CF6", description: "Adapta mensajes a particularidades regionales", tools: ["web_search"], type: "creative" },
  { id: "report_distribution_agent", name: "Agente de Informes", emoji: "📧", division: "contexto_relaciones", divisionName: "Comunicacion Politica", color: "#8B5CF6", description: "Redacta comunicados de prensa", tools: ["web_search"], type: "operational" },
  { id: "youtube_interview_analyst", name: "Analista de Entrevistas", emoji: "🎤", division: "contexto_relaciones", divisionName: "Comunicacion Politica", color: "#8B5CF6", description: "Analiza entrevistas y detecta contradicciones", tools: ["web_search", "firecrawl"], type: "analytical" },
  // Paid Media
  { id: "ad_creative_strategist", name: "Estratega Creativo de Pauta", emoji: "🎨", division: "paid_media", divisionName: "Pauta Digital", color: "#EC4899", description: "Disena publicidad digital hipersegmentada", tools: ["web_search", "google_trends"], type: "creative" },
  { id: "search_query_analyst", name: "Analista de Busquedas", emoji: "🔍", division: "paid_media", divisionName: "Pauta Digital", color: "#EC4899", description: "Mapea intencion de busqueda ciudadana", tools: ["web_search", "google_trends"], type: "analytical" },
  // War Room
  { id: "cerebro_central", name: "Cerebro Central", emoji: "🧠", division: "soporte_war_room", divisionName: "War Room y Soporte", color: "#06B6D4", description: "Orquestador maestro que coordina todos los agentes", tools: ["web_search", "firecrawl", "social_search", "save_memory"], type: "operational" },
  { id: "analyst_reporter", name: "Analista Estrategico", emoji: "📊", division: "soporte_war_room", divisionName: "War Room y Soporte", color: "#06B6D4", description: "Consolida metricas en reportes ejecutivos", tools: ["web_search", "generate_chart"], type: "analytical" },
  { id: "deep_researcher", name: "Investigador Profundo", emoji: "🔬", division: "soporte_war_room", divisionName: "War Room y Soporte", color: "#06B6D4", description: "Investigaciones autonomas multi-paso", tools: ["web_search", "firecrawl", "google_trends"], type: "analytical" },
  { id: "social_media_radar", name: "Radar Politico", emoji: "📡", division: "soporte_war_room", divisionName: "War Room y Soporte", color: "#06B6D4", description: "Escanea redes para menciones y tendencias", tools: ["social_search", "web_search"], type: "analytical" },
  { id: "calendar_manager", name: "Gestor de Agenda", emoji: "📅", division: "soporte_war_room", divisionName: "War Room y Soporte", color: "#06B6D4", description: "Administra calendario politico y eventos", tools: ["get_upcoming_events"], type: "operational" },
  { id: "executive_summary_generator", name: "Generador de Resumen Ejecutivo", emoji: "📋", division: "soporte_war_room", divisionName: "War Room y Soporte", color: "#06B6D4", description: "Crea briefing matutino diario", tools: ["web_search"], type: "operational" },
  { id: "fiscal_control", name: "Control Fiscal", emoji: "🏛️", division: "soporte_war_room", divisionName: "War Room y Soporte", color: "#06B6D4", description: "Monitorea contratos publicos SECOP II", tools: ["search_contracts", "detect_anomalies"], type: "analytical" },
  { id: "platform_guide", name: "Asistente de Ayuda", emoji: "❓", division: "soporte_war_room", divisionName: "War Room y Soporte", color: "#06B6D4", description: "Guia a usuarios en la plataforma", tools: [], type: "operational" },
  // Crisis
  { id: "crisis_predictor", name: "Predictor de Crisis", emoji: "🔮", division: "crisis_testing", divisionName: "Crisis y Verificacion", color: "#EF4444", description: "Anticipa ataques reputacionales y crisis", tools: ["web_search", "social_search"], type: "analytical" },
  { id: "incident_response_commander", name: "Comandante de Respuesta", emoji: "🚨", division: "crisis_testing", divisionName: "Crisis y Verificacion", color: "#EF4444", description: "Mitiga fake news y crisis reputacionales", tools: ["web_search", "social_search"], type: "critical" },
  { id: "social_media_crisis", name: "Gestor de Crisis Social", emoji: "🔥", division: "crisis_testing", divisionName: "Crisis y Verificacion", color: "#EF4444", description: "Detecta y responde a ataques virales", tools: ["social_search", "web_search"], type: "critical" },
  { id: "reality_checker", name: "Verificador de Realidad", emoji: "🧠", division: "crisis_testing", divisionName: "Crisis y Verificacion", color: "#EF4444", description: "Filtro final como abogado del diablo", tools: ["web_search", "firecrawl"], type: "critical" },
  // Legal
  { id: "legal_agent", name: "Agente Juridico", emoji: "⚖️", division: "juridico_legal", divisionName: "Juridico y Legal", color: "#F59E0B", description: "Monitorea legislacion y detecta riesgos legales", tools: ["search_legal_sources", "web_search"], type: "analytical" },
  { id: "legal_compliance_checker", name: "Verificador de Compliance", emoji: "⚖️", division: "juridico_legal", divisionName: "Juridico y Legal", color: "#F59E0B", description: "Revisa contenido contra regulaciones CNE", tools: ["search_legal_sources"], type: "critical" },
];

const DIVISIONS = [
  { id: "producto_estrategia", name: "Producto y Estrategia", emoji: "📊", color: "#3B82F6" },
  { id: "contexto_relaciones", name: "Comunicacion Politica", emoji: "📢", color: "#8B5CF6" },
  { id: "paid_media", name: "Pauta Digital", emoji: "🎨", color: "#EC4899" },
  { id: "soporte_war_room", name: "War Room y Soporte", emoji: "🧠", color: "#06B6D4" },
  { id: "crisis_testing", name: "Crisis y Verificacion", emoji: "🛡️", color: "#EF4444" },
  { id: "juridico_legal", name: "Juridico y Legal", emoji: "⚖️", color: "#F59E0B" },
];

const KB_FILES = [
  { id: "perfil_paloma.txt", name: "Perfil del Candidato", emoji: "👤", description: "Biografia, posiciones y trayectoria", size: "25 KB" },
  { id: "voz_paloma.txt", name: "Voz y Tono", emoji: "🎙️", description: "Guias de personalidad y estilo de mensaje", size: "5.7 KB" },
  { id: "contexto_colombia_2026.txt", name: "Contexto Colombia 2026", emoji: "🇨🇴", description: "Contexto electoral y socioeconomico", size: "5.1 KB" },
  { id: "marco_juridico_electoral.txt", name: "Marco Juridico Electoral", emoji: "📜", description: "Ley 996, regulaciones CNE, Constitucion", size: "6.9 KB" },
  { id: "faq_ciudadano.txt", name: "FAQ Ciudadano", emoji: "❓", description: "Preguntas frecuentes y respuestas", size: "15 KB" },
  { id: "objeciones_y_defensas.txt", name: "Objeciones y Defensas", emoji: "🛡️", description: "Manejo de criticas y posiciones", size: "9.4 KB" },
  { id: "info_practica.txt", name: "Info Practica", emoji: "📌", description: "Redes sociales, voluntariado, eventos", size: "2.7 KB" },
  { id: "guia_plataforma.txt", name: "Guia de Plataforma", emoji: "📖", description: "Manual de uso de PalomaOS", size: "22 KB" },
];

const TOOL_LABELS: Record<string, { label: string; icon: string }> = {
  web_search: { label: "Busqueda Web", icon: "search" },
  google_trends: { label: "Google Trends", icon: "trending" },
  firecrawl: { label: "Web Scraping", icon: "globe" },
  social_search: { label: "Redes Sociales", icon: "users" },
  social_get_stats: { label: "Estadisticas Social", icon: "bar-chart" },
  save_memory: { label: "Memoria Persistente", icon: "database" },
  generate_chart: { label: "Graficos", icon: "chart" },
  create_draft_post: { label: "Crear Posts", icon: "pen" },
  get_content_calendar: { label: "Calendario Contenido", icon: "calendar" },
  create_video_brief: { label: "Brief de Video", icon: "video" },
  analyze_actor: { label: "Analizar Actor", icon: "user" },
  search_contracts: { label: "Contratos SECOP", icon: "file" },
  detect_anomalies: { label: "Detectar Anomalias", icon: "alert" },
  search_legal_sources: { label: "Fuentes Legales", icon: "scale" },
  get_upcoming_events: { label: "Eventos", icon: "calendar" },
};

// ═══════════════════════════════════════════════════════════
//  SECTION COMPONENT
// ═══════════════════════════════════════════════════════════

function Section({ title, subtitle, icon: Icon, color, children, defaultOpen = true }: {
  title: string;
  subtitle: string;
  icon: React.ElementType;
  color: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden">
      <button onClick={() => setOpen(!open)} className="w-full flex items-center gap-3 px-5 py-4 hover:bg-white/[0.02] transition-colors">
        <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: color + "20" }}>
          <Icon size={16} style={{ color }} />
        </div>
        <div className="flex-1 text-left min-w-0">
          <p className="text-sm font-semibold text-white">{title}</p>
          <p className="text-[11px] text-slate-500">{subtitle}</p>
        </div>
        {open ? <ChevronUp size={16} className="text-slate-500 shrink-0" /> : <ChevronDown size={16} className="text-slate-500 shrink-0" />}
      </button>
      {open && <div className="px-5 pb-5 border-t border-slate-800">{children}</div>}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
//  MAIN COMPONENT
// ═══════════════════════════════════════════════════════════

export default function ChatConfigPanel() {
  const [expandedDiv, setExpandedDiv] = useState<string | null>(null);
  const [expandedProfile, setExpandedProfile] = useState<string | null>(null);

  return (
    <div className="space-y-4 pt-4">
      {/* Info banner */}
      <div className="flex items-start gap-3 px-4 py-3 rounded-xl bg-cyan-500/5 border border-cyan-500/20">
        <Info size={16} className="text-cyan-400 shrink-0 mt-0.5" />
        <div>
          <p className="text-xs text-cyan-300 font-medium">Configuracion del Chat Principal</p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Aqui puedes ver los agentes, herramientas, bases de conocimiento y configuracion que alimentan al chat de inteligencia.
            Los cambios en las bases de conocimiento se reflejan automaticamente en las respuestas del chat.
          </p>
        </div>
      </div>

      {/* ── Perfiles de Respuesta ── */}
      <Section title="Perfiles de Respuesta" subtitle={`${PROFILES.length} dominios configurados para el chat`} icon={Layers} color="#8B5CF6">
        <div className="space-y-3 pt-4">
          <p className="text-[11px] text-slate-500 mb-2">
            Cada perfil define un dominio de conocimiento con sus agentes, capacidades y base de datos.
            El orquestador identifica automaticamente a que perfil pertenece cada pregunta.
          </p>
          {PROFILES.map((p) => {
            const isOpen = expandedProfile === p.id;
            return (
              <div key={p.id} className="rounded-xl border border-slate-800 overflow-hidden">
                <button onClick={() => setExpandedProfile(isOpen ? null : p.id)} className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-white/[0.02] transition-colors">
                  <span className="text-xl">{p.emoji}</span>
                  <div className="flex-1 text-left min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">{p.name}</span>
                      <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider ${
                        p.status === "activo" ? "bg-emerald-500/10 text-emerald-400" :
                        p.status === "parcial" ? "bg-amber-500/10 text-amber-400" :
                        "bg-slate-500/10 text-slate-500"
                      }`}>
                        {p.status}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-0.5">{p.module}</p>
                  </div>
                  <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                  {isOpen ? <ChevronUp size={14} className="text-slate-500" /> : <ChevronDown size={14} className="text-slate-500" />}
                </button>
                {isOpen && (
                  <div className="border-t border-slate-800 px-4 py-4 space-y-4">
                    {/* Descripcion */}
                    <p className="text-xs text-slate-400">{p.description}</p>

                    {/* Capacidades */}
                    <div>
                      <p className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold mb-2">Que puede responder</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {p.capabilities.map((cap, i) => (
                          <div key={i} className="flex items-start gap-2 text-[11px]">
                            <Check size={12} className="text-emerald-400 shrink-0 mt-0.5" />
                            <span className="text-slate-300">{cap}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Agentes */}
                    <div>
                      <p className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold mb-2">Agentes asignados</p>
                      <div className="flex flex-wrap gap-1.5">
                        {p.agents.map((aid) => {
                          const agent = AGENTS.find((a) => a.id === aid);
                          return (
                            <span key={aid} className="text-[10px] px-2 py-1 rounded-lg border border-slate-700 bg-slate-800/50 text-slate-300 flex items-center gap-1.5">
                              <span>{agent?.emoji || "🤖"}</span>
                              {agent?.name || aid}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    {/* Knowledge Base */}
                    {p.knowledgeBase.length > 0 && (
                      <div>
                        <p className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold mb-2">Base de conocimiento</p>
                        <div className="flex flex-wrap gap-1.5">
                          {p.knowledgeBase.map((kb) => {
                            const kbInfo = KB_FILES.find((k) => k.id === kb);
                            return (
                              <span key={kb} className="text-[10px] px-2 py-1 rounded-lg border border-emerald-500/20 bg-emerald-500/5 text-emerald-300 flex items-center gap-1.5">
                                <span>{kbInfo?.emoji || "📄"}</span>
                                {kbInfo?.name || kb}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Section>

      {/* ── Agentes por Division ── */}
      <Section title="Agentes de IA" subtitle={`${AGENTS.length} agentes en ${DIVISIONS.length} divisiones`} icon={Users} color="#8B5CF6" defaultOpen={false}>
        <div className="space-y-3 pt-4">
          {DIVISIONS.map((div) => {
            const divAgents = AGENTS.filter((a) => a.division === div.id);
            const isOpen = expandedDiv === div.id;
            return (
              <div key={div.id} className="rounded-lg border border-slate-800 overflow-hidden">
                <button onClick={() => setExpandedDiv(isOpen ? null : div.id)} className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/[0.02] transition-colors">
                  <span className="text-base">{div.emoji}</span>
                  <div className="flex-1 text-left min-w-0">
                    <span className="text-xs font-semibold text-white">{div.name}</span>
                    <span className="text-[10px] text-slate-500 ml-2">{divAgents.length} agentes</span>
                  </div>
                  <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: div.color }} />
                  {isOpen ? <ChevronUp size={14} className="text-slate-500" /> : <ChevronDown size={14} className="text-slate-500" />}
                </button>
                {isOpen && (
                  <div className="border-t border-slate-800 divide-y divide-slate-800/50">
                    {divAgents.map((agent) => (
                      <div key={agent.id} className="px-4 py-3 hover:bg-white/[0.01]">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-sm">{agent.emoji}</span>
                          <span className="text-xs font-semibold text-white">{agent.name}</span>
                          <span className={`text-[9px] px-1.5 py-0.5 rounded font-medium ${
                            agent.type === "analytical" ? "bg-blue-500/10 text-blue-400" :
                            agent.type === "creative" ? "bg-purple-500/10 text-purple-400" :
                            agent.type === "critical" ? "bg-red-500/10 text-red-400" :
                            "bg-slate-500/10 text-slate-400"
                          }`}>
                            {agent.type}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mb-2">{agent.description}</p>
                        {agent.tools.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {agent.tools.slice(0, 4).map((t) => (
                              <span key={t} className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                                {TOOL_LABELS[t]?.label || t}
                              </span>
                            ))}
                            {agent.tools.length > 4 && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-500">
                                +{agent.tools.length - 4} mas
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Section>

      {/* ── Knowledge Base ── */}
      <Section title="Base de Conocimiento Interna" subtitle={`${KB_FILES.length} archivos de referencia (~92 KB total)`} icon={BookOpen} color="#10B981">
        <div className="space-y-2 pt-4">
          <p className="text-[11px] text-slate-500 mb-3">
            Estos archivos se inyectan automaticamente en el contexto de los agentes segun su configuracion.
            Se cargan al iniciar el servidor y permanecen en memoria.
          </p>
          {KB_FILES.map((kb) => (
            <div key={kb.id} className="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-slate-800 hover:bg-white/[0.02] transition-colors">
              <span className="text-base shrink-0">{kb.emoji}</span>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-white truncate">{kb.name}</p>
                <p className="text-[10px] text-slate-500 truncate">{kb.description}</p>
              </div>
              <span className="text-[10px] text-slate-600 shrink-0">{kb.size}</span>
            </div>
          ))}
          <div className="mt-3 px-3 py-2 rounded-lg bg-slate-800/50 border border-slate-700/50">
            <p className="text-[10px] text-slate-400">
              <span className="font-semibold text-slate-300">Ubicacion:</span> services/paloma-os/docs/knowledge_base/
            </p>
            <p className="text-[10px] text-slate-400 mt-1">
              <span className="font-semibold text-slate-300">Carga:</span> Automatica al iniciar el servidor. Los agentes acceden segun su campo <code className="text-cyan-400">knowledge_files</code> en el YAML.
            </p>
          </div>
        </div>
      </Section>

      {/* ── Herramientas ── */}
      <Section title="Herramientas Disponibles" subtitle="Capacidades que los agentes pueden usar" icon={Wrench} color="#F59E0B" defaultOpen={false}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-4">
          {Object.entries(TOOL_LABELS).map(([key, { label }]) => (
            <div key={key} className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-slate-800">
              <div className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-white">{label}</p>
                <p className="text-[10px] text-slate-600 font-mono truncate">{key}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>

      {/* ── Modelo y Parametros ── */}
      <Section title="Modelo y Parametros" subtitle="Configuracion del LLM y orquestador" icon={Zap} color="#06B6D4" defaultOpen={false}>
        <div className="space-y-3 pt-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <ConfigCard label="Modelo LLM" value="deepseek-v4-flash" sub="DeepSeek V4 Flash (dual mode)" />
            <ConfigCard label="Proveedor" value="DeepSeek" sub="Compatible OpenAI SDK" />
            <ConfigCard label="Temp. Clasificacion" value="0.1" sub="Precision maxima" />
            <ConfigCard label="Temp. Tool Calling" value="0.3" sub="Precision alta" />
            <ConfigCard label="Temp. Respuesta" value="0.7" sub="Default (override por agente)" />
            <ConfigCard label="Max Agentes/Plan" value="3" sub="Limite por consulta" />
            <ConfigCard label="Rondas de Tools" value="5" sub="Max tool-call rounds" />
            <ConfigCard label="Timeout LLM" value="180s" sub="3 minutos max" />
            <ConfigCard label="Timeout Tool" value="30s" sub="Por herramienta" />
            <ConfigCard label="Contexto Acumulado" value="48 KB" sub="Entre agentes" />
          </div>
        </div>
      </Section>

      {/* ── Flujo de Orquestacion ── */}
      <Section title="Flujo de Orquestacion" subtitle="Como se procesa cada mensaje" icon={Sparkles} color="#EC4899" defaultOpen={false}>
        <div className="pt-4 space-y-3">
          {[
            { step: "1", title: "Clasificacion", desc: "El LLM analiza el mensaje y decide que agentes activar (max 3)", color: "#3B82F6" },
            { step: "2", title: "Plan", desc: "Se crea un plan con tareas especificas para cada agente seleccionado", color: "#8B5CF6" },
            { step: "3", title: "Ejecucion Secuencial", desc: "Cada agente ejecuta su tarea, usando herramientas si necesita (hasta 5 rondas)", color: "#06B6D4" },
            { step: "4", title: "Contexto Acumulado", desc: "La respuesta de cada agente se pasa como contexto al siguiente", color: "#F59E0B" },
            { step: "5", title: "Streaming", desc: "Los tokens se envian en tiempo real al frontend via Server-Sent Events", color: "#10B981" },
          ].map((s) => (
            <div key={s.step} className="flex items-start gap-3">
              <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0" style={{ backgroundColor: s.color }}>
                {s.step}
              </div>
              <div>
                <p className="text-xs font-semibold text-white">{s.title}</p>
                <p className="text-[11px] text-slate-500">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>

      {/* ── Conexion con RAG ── */}
      <Section title="Conexion con RAG" subtitle="Como se conecta con esta base de conocimiento" icon={Database} color="#6366F1" defaultOpen={false}>
        <div className="pt-4 space-y-3">
          <p className="text-[11px] text-slate-400">
            Los documentos subidos en las pestanas <strong className="text-white">Documentos</strong> y <strong className="text-white">Fuentes</strong>
            se procesan, se dividen en chunks, y se indexan para busqueda semantica.
            Los agentes con herramientas <code className="text-cyan-400 text-[10px]">rag_search</code> pueden consultar estos documentos
            durante la ejecucion del chat.
          </p>
          <div className="rounded-lg border border-slate-800 p-3 space-y-2">
            <p className="text-[10px] text-slate-300 font-semibold">Flujo RAG:</p>
            <div className="flex flex-col gap-1 text-[10px] text-slate-400">
              <span>1. Usuario sube documento → Analisis IA → Chunks + Embeddings</span>
              <span>2. Chat recibe pregunta → Agente busca chunks relevantes</span>
              <span>3. Chunks encontrados se inyectan como contexto → Respuesta fundamentada</span>
            </div>
          </div>
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-500/5 border border-emerald-500/20">
            <Check size={14} className="text-emerald-400 shrink-0" />
            <p className="text-[11px] text-emerald-300">Los documentos de esta base se conectan automaticamente al Chat Principal.</p>
          </div>
        </div>
      </Section>
    </div>
  );
}

function ConfigCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="px-3 py-2.5 rounded-lg border border-slate-800 bg-slate-800/30">
      <p className="text-[10px] text-slate-500 uppercase tracking-wider">{label}</p>
      <p className="text-sm font-bold text-white mt-0.5">{value}</p>
      <p className="text-[10px] text-slate-500">{sub}</p>
    </div>
  );
}
