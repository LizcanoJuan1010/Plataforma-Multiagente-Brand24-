"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import {
  Home,
  LayoutDashboard,
  Users,
  Settings,
  LogOut,
  Map,
  MessageSquare,
  ShieldAlert,
  Link2,
  Bot,
  Brain,
  MessageCircle,
  FileText,
  Calendar,
  X,
  Siren,
  ChevronDown,
  Search,
  Send,
  Eye,
  BarChart3,
  Shield,
  Landmark,
  PieChart,
  Scale,
  CalendarDays,
  Video,
  CalendarCheck,
  Radar,
  Cpu,
  Sparkles,
  Database,
  Globe,
  HeartPulse,
  Activity,
  Pill,
  MessageSquareText,
  BookOpen,
  Bug,
  DollarSign,
  TrendingUp,
  TrendingDown,
  Receipt,
  Mic,
  type LucideIcon,
} from "lucide-react";
import { CondorIcon } from "@/components/icons/CondorIcon";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface NavItem {
  href: string;
  icon: LucideIcon;
  label: string;
}

interface SubSection {
  subHeader?: string;
  items: NavItem[];
}

interface NavSection {
  id: string;
  title: string;
  /** If true the section is always expanded (no toggle) */
  alwaysOpen?: boolean;
  /** If true only visible for Jefe_Campana */
  adminOnly?: boolean;
  /** Flat items (no sub-headers) */
  items?: NavItem[];
  /** Items grouped under sub-headers */
  groups?: SubSection[];
}

/* ------------------------------------------------------------------ */
/*  Nav configuration                                                  */
/* ------------------------------------------------------------------ */

const NAV_CONFIG: NavSection[] = [
  {
    id: "vision",
    title: "VISION GENERAL",
    alwaysOpen: true,
    items: [
      { href: "/inicio", icon: Home, label: "Inicio" },
      { href: "/dashboard", icon: LayoutDashboard, label: "Dashboard Principal" },
      { href: "/paloma-os", icon: Bot, label: "Chat con Agentes" },
      { href: "/alertas", icon: Siren, label: "Centro de Alertas" },
      { href: "/briefs", icon: FileText, label: "Briefing Diario" },
    ],
  },
  {
    id: "politico",
    title: "POLITICO",
    items: [
      { href: "/politico", icon: Database, label: "Dashboard Politico" },
      { href: "/actores", icon: Users, label: "Directorio Politico" },
      { href: "/territorio", icon: Map, label: "Analisis Territorial" },
    ],
  },
  {
    id: "comunicacion",
    title: "COMUNICACION",
    groups: [
      {
        subHeader: "Redes Sociales",
        items: [
          { href: "/redes-sociales", icon: BarChart3, label: "Dashboard Redes" },
          { href: "/redes-sociales/menciones", icon: Search, label: "Menciones" },
          { href: "/redes-sociales/respuestas", icon: MessageSquare, label: "Respuestas" },
          { href: "/redes-sociales/entrevistas", icon: Mic, label: "Entrevistas" },
          { href: "/redes-sociales/configuracion", icon: Settings, label: "Configuracion" },
        ],
      },
      {
        subHeader: "Contenido",
        items: [
          { href: "/contenido", icon: CalendarDays, label: "Calendario Contenido" },
          { href: "/video-strategy", icon: Video, label: "Estrategia Video" },
        ],
      },
      {
        subHeader: "Mensajeria",
        items: [
          { href: "/whatsapp", icon: MessageCircle, label: "WhatsApp" },
          { href: "/whatsapp/canal-directo", icon: Send, label: "Canal Directo" },
          { href: "/whatsapp/chatbot", icon: Bot, label: "Chatbot" },
          { href: "/whatsapp/monitoreo", icon: Eye, label: "Monitoreo Grupos" },
          { href: "/whatsapp/compliance", icon: Shield, label: "Compliance" },
          { href: "/telegram", icon: Send, label: "Telegram Bot" },
        ],
      },
    ],
  },
  {
    id: "inteligencia",
    title: "INTELIGENCIA",
    items: [
      { href: "/paloma-os/neural-center", icon: Brain, label: "Centro Neural" },
      { href: "/inteligencia/base-conocimiento", icon: BookOpen, label: "Base de Conocimiento" },
      { href: "/mapa-politico", icon: Globe, label: "Mapa Politico" },
      { href: "/predictor-crisis", icon: Radar, label: "Predictor de Crisis" },
      { href: "/agentes-control", icon: Landmark, label: "Control Fiscal" },
      { href: "/agentes-control/presupuesto", icon: PieChart, label: "Presupuesto Nación" },
      { href: "/agentes-juridicos", icon: Scale, label: "Agentes Juridicos" },
      { href: "/calendario", icon: CalendarCheck, label: "Calendario Electoral" },
    ],
  },
  {
    id: "astrologia",
    title: "ASTROLOGIA",
    items: [
      { href: "/astrologia", icon: Sparkles, label: "Consulta Astrologica" },
    ],
  },
  {
    id: "salud",
    title: "SALUD 360",
    items: [
      { href: "/salud", icon: HeartPulse, label: "Dashboard de Salud" },
      { href: "/salud/pacientes", icon: Users, label: "Pacientes" },
      { href: "/salud/examenes", icon: Activity, label: "Exámenes" },
      { href: "/salud/medicamentos", icon: Pill, label: "Medicamentos" },
      { href: "/salud/citas", icon: CalendarDays, label: "Citas Médicas" },
      { href: "/salud/asistente", icon: MessageSquareText, label: "Asistente Médico IA" },
    ],
  },
  {
    id: "financiero",
    title: "FINANCIERO",
    items: [
      { href: "/financiero", icon: DollarSign, label: "Control Financiero" },
      { href: "/financiero/plan-compras", icon: Receipt, label: "Plan de Compras" },
    ],
  },
  {
    id: "vigilancia",
    title: "VIGILANCIA",
    items: [
      { href: "/video-wall", icon: Eye, label: "Video Wall" },
      { href: "/video-wall/camaras", icon: Video, label: "Cámaras" },
      { href: "/video-wall/eventos", icon: Radar, label: "Eventos" },
      { href: "/video-wall/modelos", icon: Cpu, label: "Modelos IA" },
    ],
  },
  {
    id: "admin",
    title: "ADMIN",
    adminOnly: true,
    items: [
      { href: "/seguridad", icon: ShieldAlert, label: "Seguridad y Accesos" },
      { href: "/seguridad/cuentas", icon: Link2, label: "Conexion de Cuentas" },
      { href: "/seguridad/ajustes", icon: Settings, label: "Ajustes de Plataforma" },
      { href: "/seguridad/tickets", icon: Bug, label: "Tickets de Soporte" },
    ],
  },
];

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

/** Collect every href inside a section so we can detect if any is active */
function sectionHrefs(section: NavSection): string[] {
  const hrefs: string[] = [];
  section.items?.forEach((i) => hrefs.push(i.href));
  section.groups?.forEach((g) => g.items.forEach((i) => hrefs.push(i.href)));
  return hrefs;
}

function isRouteActive(href: string, pathname: string): boolean {
  // Exact matches for root-level pages that have sub-routes we don't want to highlight
  const exactMatchRoutes = ["/redes-sociales", "/whatsapp", "/agentes-control", "/agentes-juridicos", "/predictor-crisis", "/paloma-os", "/astrologia", "/salud", "/politico", "/seguridad", "/financiero", "/video-wall"];
  if (exactMatchRoutes.includes(href)) {
    return pathname === href;
  }
  return pathname.startsWith(href);
}

function isSectionActive(section: NavSection, pathname: string): boolean {
  return sectionHrefs(section).some((h) => isRouteActive(h, pathname));
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

interface SidebarProps {
  isOpen: boolean;
  setIsOpen: (val: boolean) => void;
  collapsed?: boolean;
}

export function Sidebar({ isOpen, setIsOpen, collapsed = false }: SidebarProps) {
  const pathname = usePathname();
  const { user, signOut } = useAuth();

  // Build initial open state: always-open sections + any section whose route is active
  const buildInitialOpen = () => {
    const open: Record<string, boolean> = {};
    for (const sec of NAV_CONFIG) {
      if (sec.alwaysOpen || isSectionActive(sec, pathname)) {
        open[sec.id] = true;
      }
    }
    return open;
  };

  const [openSections, setOpenSections] = useState<Record<string, boolean>>(buildInitialOpen);

  const toggleSection = (id: string) => {
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  /* ---- Render helpers ---- */

  const renderLink = (item: NavItem, sub = false) => {
    const active = isRouteActive(item.href, pathname);
    const Icon = item.icon;

    if (sub) {
      return (
        <Link
          key={item.href}
          href={item.href}
          onClick={() => setIsOpen(false)}
          className={`flex items-center space-x-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold transition-all duration-200 ${
            active
              ? "bg-campaign-primary/10 text-campaign-primary dark:bg-white/10 dark:text-white"
              : "text-slate-600 dark:text-slate-500 hover:text-slate-900 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
          }`}
        >
          <Icon size={14} className={active ? "text-campaign-primary dark:text-campaign-yellow" : "text-slate-400 dark:text-slate-600"} />
          <span>{item.label}</span>
        </Link>
      );
    }

    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => setIsOpen(false)}
        className={`flex items-center space-x-3 px-4 py-3.5 rounded-xl text-sm font-bold transition-all duration-300 ${
          active
            ? "bg-gradient-to-r from-campaign-primary to-campaign-medium text-white shadow-md border-l-[3px] border-l-campaign-yellow border-y border-y-white/10"
            : "text-slate-600 dark:text-slate-400 hover:text-campaign-primary dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 border border-transparent"
        }`}
      >
        <Icon size={18} className={active ? "text-campaign-yellow" : "text-slate-500"} />
        <span className="tracking-wide">{item.label}</span>
      </Link>
    );
  };

  const renderSection = (section: NavSection) => {
    // Admin-only guard
    if (section.adminOnly && user?.role !== "Jefe_Campana") return null;

    const isOpen_ = !!openSections[section.id];
    const active = isSectionActive(section, pathname);

    return (
      <div key={section.id} className="space-y-1">
        {/* Section header */}
        {section.alwaysOpen ? (
          <p className="px-4 pt-4 pb-1 text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 dark:text-slate-500">
            {section.title}
          </p>
        ) : (
          <button
            onClick={() => toggleSection(section.id)}
            className={`flex items-center justify-between w-full px-4 py-2 mt-3 rounded-lg text-[10px] font-black uppercase tracking-[0.2em] transition-all duration-200 ${
              active ? "text-campaign-primary dark:text-campaign-yellow" : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-400"
            }`}
          >
            <span>{section.title}</span>
            <ChevronDown
              size={12}
              className={`transition-transform duration-300 ${isOpen_ ? "rotate-180" : ""}`}
            />
          </button>
        )}

        {/* Section content */}
        {(section.alwaysOpen || isOpen_) && (
          <div className="space-y-0.5">
            {/* Flat items */}
            {section.items?.map((item) => renderLink(item, !section.alwaysOpen))}

            {/* Grouped items with sub-headers */}
            {section.groups?.map((group) => (
              <div key={group.subHeader} className="ml-3 pl-4 border-l border-slate-200 dark:border-[#1e3054]">
                {group.subHeader && (
                  <p className="px-3 pt-3 pb-1 text-[9px] font-bold uppercase tracking-[0.15em] text-slate-500 dark:text-slate-600">
                    {group.subHeader}
                  </p>
                )}
                <div className="space-y-0.5">
                  {group.items.map((item) => renderLink(item, true))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Backdrop for mobile */}
      <div
        className={`fixed inset-0 bg-black/60 backdrop-blur-sm z-40 transition-opacity duration-300 lg:hidden ${isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          }`}
        onClick={() => setIsOpen(false)}
      ></div>

      <aside className={`
        fixed inset-y-0 left-0 w-64 bg-gradient-to-b from-white to-slate-50 dark:from-[#0a1228] dark:to-[#0f1729] text-slate-900 dark:text-white flex flex-col h-screen z-50 shadow-2xl overflow-hidden font-sans border-r border-slate-200 dark:border-[#1e3054] transition-all duration-300 ease-in-out
        ${collapsed ? "lg:-translate-x-full" : "lg:translate-x-0"} ${isOpen ? "translate-x-0" : "-translate-x-full"}
      `}>

        {/* Decorative Gradients */}
        <div className="absolute top-0 right-0 w-48 h-48 bg-campaign-primary/8 rounded-full blur-3xl -z-10 pointer-events-none"></div>
        <div className="absolute bottom-0 left-0 w-48 h-48 bg-campaign-red/8 rounded-full blur-3xl -z-10 pointer-events-none"></div>

        <div className="p-8 pb-6 flex flex-col items-center justify-center space-y-5 relative z-10 border-b border-slate-200 dark:border-white/5">
          {/* Mobile Close Button */}
          <button
            onClick={() => setIsOpen(false)}
            className="lg:hidden absolute top-4 right-4 p-2 text-slate-400 dark:text-white/40 hover:text-slate-900 dark:hover:text-white"
          >
            <X size={20} />
          </button>

          <div className="group cursor-pointer hover:scale-105 transition-transform">
            <CondorIcon size={72} />
          </div>
          <div className="text-center">
            <h1 className="font-black tracking-widest text-xs uppercase text-campaign-primary dark:text-white drop-shadow-sm">
              Condor AI
            </h1>
            <p className="text-[9px] text-campaign-yellow mt-1.5 uppercase tracking-widest font-black bg-campaign-yellow/10 inline-block px-3 py-1 rounded-full border border-campaign-yellow/20">Admin / Analytics Room</p>
          </div>
        </div>

        <nav className="flex-1 py-4 px-4 space-y-0.5 overflow-y-auto relative z-10 scrollbar-hide">
          {NAV_CONFIG.map(renderSection)}
        </nav>

        <div className="p-4 relative z-10 border-t border-slate-200 dark:border-[#1e3054]">
          <button
            onClick={() => signOut()}
            className="flex items-center justify-center space-x-3 w-full px-4 py-3 border border-slate-300 dark:border-white/10 rounded-xl text-slate-700 dark:text-slate-300 hover:text-campaign-red dark:hover:text-white transition-all hover:bg-campaign-red/10 dark:hover:bg-campaign-red/20 hover:border-campaign-red/40 dark:hover:border-campaign-red/30"
          >
            <LogOut size={16} />
            <span className="font-bold text-xs tracking-wide">Cerrar Sesion</span>
          </button>
        </div>
      </aside>
    </>
  );
}
