"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Search, ArrowRight, X, type LucideIcon, LayoutDashboard, Bot, Siren, FileText, Database, Users, Map, BarChart3, MessageSquare, Settings, CalendarDays, Video, MessageCircle, Send, Eye, Shield, Brain, Globe, Radar, Landmark, Scale, CalendarCheck, Sparkles, HeartPulse, Activity, Pill, BookOpen, MessageSquareText, ShieldAlert, Link2, DollarSign, Receipt, Bug } from "lucide-react";

/* ------------------------------------------------------------------ */
/*  Search index — all navigable pages in the platform                  */
/* ------------------------------------------------------------------ */

interface SearchItem {
  href: string;
  label: string;
  section: string;
  icon: LucideIcon;
  keywords: string; // extra terms for matching
}

const SEARCH_INDEX: SearchItem[] = [
  // Vision General
  { href: "/dashboard", label: "Dashboard Principal", section: "Inicio", icon: LayoutDashboard, keywords: "centro comando home inicio panel" },
  { href: "/paloma-os", label: "Chat con Agentes IA", section: "Inicio", icon: Bot, keywords: "chat ia agentes paloma condor inteligencia artificial" },
  { href: "/alertas", label: "Centro de Alertas", section: "Inicio", icon: Siren, keywords: "alertas notificaciones avisos critico" },
  { href: "/briefs", label: "Briefing Diario", section: "Inicio", icon: FileText, keywords: "brief resumen diario informe reporte" },
  // Politico
  { href: "/politico", label: "Dashboard Politico", section: "Politico", icon: Database, keywords: "politico politica encuestas" },
  { href: "/actores", label: "Directorio Politico", section: "Politico", icon: Users, keywords: "actores politicos directorio personas candidatos partidos" },
  { href: "/territorio", label: "Analisis Territorial", section: "Politico", icon: Map, keywords: "territorio mapa departamentos municipios regiones" },
  // Comunicacion - Redes
  { href: "/redes-sociales", label: "Dashboard Redes Sociales", section: "Comunicacion", icon: BarChart3, keywords: "redes sociales social media twitter facebook instagram" },
  { href: "/redes-sociales/menciones", label: "Menciones", section: "Comunicacion", icon: Search, keywords: "menciones monitoreo social tracking" },
  { href: "/redes-sociales/respuestas", label: "Respuestas", section: "Comunicacion", icon: MessageSquare, keywords: "respuestas comentarios replies" },
  { href: "/redes-sociales/configuracion", label: "Configuracion Redes", section: "Comunicacion", icon: Settings, keywords: "configuracion redes sociales ajustes" },
  // Comunicacion - Contenido
  { href: "/contenido", label: "Calendario Contenido", section: "Comunicacion", icon: CalendarDays, keywords: "contenido calendario publicaciones posts programar" },
  { href: "/video-strategy", label: "Estrategia Video", section: "Comunicacion", icon: Video, keywords: "video estrategia youtube tiktok reels" },
  // Comunicacion - Mensajeria
  { href: "/whatsapp", label: "WhatsApp", section: "Comunicacion", icon: MessageCircle, keywords: "whatsapp mensajes chat mensajeria" },
  { href: "/whatsapp/canal-directo", label: "Canal Directo", section: "Comunicacion", icon: Send, keywords: "canal directo whatsapp enviar" },
  { href: "/whatsapp/chatbot", label: "Chatbot WhatsApp", section: "Comunicacion", icon: Bot, keywords: "chatbot bot automatico whatsapp" },
  { href: "/whatsapp/monitoreo", label: "Monitoreo Grupos", section: "Comunicacion", icon: Eye, keywords: "monitoreo grupos whatsapp vigilancia" },
  { href: "/whatsapp/compliance", label: "Compliance", section: "Comunicacion", icon: Shield, keywords: "compliance cumplimiento legal whatsapp" },
  { href: "/telegram", label: "Telegram Bot", section: "Comunicacion", icon: Send, keywords: "telegram bot mensajeria" },
  // Inteligencia
  { href: "/paloma-os/neural-center", label: "Centro Neural", section: "Inteligencia", icon: Brain, keywords: "neural centro inteligencia cerebro analisis" },
  { href: "/mapa-politico", label: "Mapa Politico", section: "Inteligencia", icon: Globe, keywords: "mapa politico relaciones poder" },
  { href: "/predictor-crisis", label: "Predictor de Crisis", section: "Inteligencia", icon: Radar, keywords: "crisis prediccion riesgo alerta temprana" },
  { href: "/agentes-control", label: "Control Fiscal", section: "Inteligencia", icon: Landmark, keywords: "fiscal control contratos auditoria anomalias" },
  { href: "/agentes-juridicos", label: "Agentes Juridicos", section: "Inteligencia", icon: Scale, keywords: "juridico legal leyes normas casos" },
  { href: "/calendario", label: "Calendario Electoral", section: "Inteligencia", icon: CalendarCheck, keywords: "calendario electoral elecciones fechas" },
  // Astrologia
  { href: "/astrologia", label: "Consulta Astrologica", section: "Astrologia", icon: Sparkles, keywords: "astrologia astro horoscopo consulta" },
  // Salud
  { href: "/salud", label: "Dashboard Salud", section: "Salud 360", icon: HeartPulse, keywords: "salud dashboard medico clinico" },
  { href: "/salud/pacientes", label: "Pacientes", section: "Salud 360", icon: Users, keywords: "pacientes registro personas historial clinico" },
  { href: "/salud/examenes", label: "Examenes", section: "Salud 360", icon: Activity, keywords: "examenes laboratorio resultados diagnostico" },
  { href: "/salud/medicamentos", label: "Medicamentos", section: "Salud 360", icon: Pill, keywords: "medicamentos farmacos recetas prescripcion" },
  { href: "/salud/citas", label: "Citas Medicas", section: "Salud 360", icon: CalendarDays, keywords: "citas medicas agenda consulta turno" },
  { href: "/salud/base-conocimiento", label: "Base de Conocimiento", section: "Salud 360", icon: BookOpen, keywords: "base conocimiento documentos guias protocolos" },
  { href: "/salud/asistente", label: "Asistente Medico IA", section: "Salud 360", icon: MessageSquareText, keywords: "asistente medico ia chat inteligencia" },
  // Financiero
  { href: "/financiero", label: "Control Financiero", section: "Financiero", icon: DollarSign, keywords: "finanzas financiero ingresos gastos balance dinero" },
  { href: "/financiero/plan-compras", label: "Plan de Compras", section: "Financiero", icon: Receipt, keywords: "compras plan presupuesto adquisiciones" },
  { href: "/financiero/presupuesto-nacion", label: "Presupuesto Nación", section: "Financiero", icon: Landmark, keywords: "pgn presupuesto nacion gobierno ejecucion fiscal sectores entidades minhacienda anomalias" },
  // Admin
  { href: "/seguridad", label: "Seguridad y Accesos", section: "Admin", icon: ShieldAlert, keywords: "seguridad accesos usuarios roles permisos" },
  { href: "/seguridad/cuentas", label: "Conexion de Cuentas", section: "Admin", icon: Link2, keywords: "cuentas conexion api tokens plataformas" },
  { href: "/seguridad/ajustes", label: "Ajustes de Plataforma", section: "Admin", icon: Settings, keywords: "ajustes configuracion tema fuente preferencias" },
  { href: "/seguridad/tickets", label: "Tickets de Soporte", section: "Admin", icon: Bug, keywords: "tickets soporte bugs errores ayuda" },
];

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function SmartSearch() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Filter results
  const results = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return SEARCH_INDEX.filter((item) => {
      const haystack = `${item.label} ${item.section} ${item.keywords}`
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      return q.split(/\s+/).every((word) => haystack.includes(word));
    }).slice(0, 8);
  }, [query]);

  // Open/close
  useEffect(() => {
    setOpen(results.length > 0 && query.trim().length > 0);
    setSelectedIdx(0);
  }, [results, query]);

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && results[selectedIdx]) {
      e.preventDefault();
      navigate(results[selectedIdx]);
    } else if (e.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  const navigate = (item: SearchItem) => {
    setQuery("");
    setOpen(false);
    router.push(item.href);
  };

  return (
    <div className="flex-2 flex mx-8 w-full max-w-lg relative" ref={panelRef}>
      <div className="relative w-full group">
        <span className="absolute inset-y-0 left-0 flex items-center pl-4">
          <Search size={18} strokeWidth={2.5} className="text-gray-400 group-focus-within:text-campaign-primary dark:group-focus-within:text-cyan-400 transition-colors" />
        </span>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => { if (results.length > 0) setOpen(true); }}
          placeholder="Buscar modulos, paginas, herramientas..."
          className="w-full bg-gray-50/50 dark:bg-[#162036] hover:bg-white dark:hover:bg-[#1c2a47] border border-gray-200 dark:border-[#1e3054] text-sm font-semibold rounded-2xl pl-11 pr-4 py-3 outline-none focus:ring-4 focus:ring-campaign-primary/10 dark:focus:ring-cyan-500/20 focus:border-campaign-primary dark:focus:border-cyan-500/40 transition-all text-campaign-text dark:text-foreground placeholder:text-gray-400 dark:placeholder:text-slate-500"
        />
        {query && (
          <button
            onClick={() => { setQuery(""); inputRef.current?.focus(); }}
            className="absolute inset-y-0 right-0 flex items-center pr-4 text-gray-400 hover:text-gray-600 dark:hover:text-slate-300"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* Results dropdown */}
      {open && (
        <div className="absolute left-0 right-0 top-full mt-2 bg-white dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] rounded-2xl shadow-2xl dark:shadow-black/50 overflow-hidden z-50">
          {results.map((item, i) => {
            const Icon = item.icon;
            return (
              <button
                key={item.href}
                onClick={() => navigate(item)}
                onMouseEnter={() => setSelectedIdx(i)}
                className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors ${
                  i === selectedIdx
                    ? "bg-campaign-primary/5 dark:bg-cyan-500/10"
                    : "hover:bg-gray-50 dark:hover:bg-[#162036]"
                }`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  i === selectedIdx
                    ? "bg-campaign-primary/10 dark:bg-cyan-500/20 text-campaign-primary dark:text-cyan-400"
                    : "bg-gray-100 dark:bg-[#162036] text-gray-400 dark:text-slate-500"
                }`}>
                  <Icon size={16} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className={`text-sm font-semibold truncate ${
                    i === selectedIdx
                      ? "text-campaign-primary dark:text-cyan-400"
                      : "text-campaign-text dark:text-slate-200"
                  }`}>
                    {item.label}
                  </p>
                  <p className="text-[10px] text-gray-400 dark:text-slate-500 uppercase tracking-wider font-bold">
                    {item.section}
                  </p>
                </div>
                {i === selectedIdx && (
                  <ArrowRight size={14} className="text-campaign-primary dark:text-cyan-400 shrink-0" />
                )}
              </button>
            );
          })}
          {results.length === 0 && query.trim() && (
            <div className="px-4 py-6 text-center text-sm text-gray-400 dark:text-slate-500">
              No se encontraron resultados
            </div>
          )}
        </div>
      )}
    </div>
  );
}
