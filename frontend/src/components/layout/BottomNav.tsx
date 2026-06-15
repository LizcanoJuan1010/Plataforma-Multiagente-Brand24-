"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useEffect, useState } from "react";
import {
  LayoutDashboard,
  Landmark,
  PieChart,
  BarChart3,
  Brain,
  HeartPulse,
  Users,
  Map,
  Search,
  MessageSquare,
  Settings,
  MessageCircle,
  Send,
  Eye,
  Shield,
  Bot,
  CalendarDays,
  Video,
  Globe,
  Radar,
  Scale,
  CalendarCheck,
  Activity,
  Pill,
  BookOpen,
  MessageSquareText,
  Siren,
  FileText,
  Sparkles,
  ShieldAlert,
  Link2,
  Database,
  DollarSign,
  ShoppingCart,
  ChevronDown,
  ChevronUp,
  type LucideIcon,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface SubItem {
  href: string;
  icon: LucideIcon;
  label: string;
}

interface NavTab {
  href: string;
  icon: LucideIcon;
  label: string;
  activePrefixes: string[];
  subs: SubItem[];
}

/* ------------------------------------------------------------------ */
/*  All modules — mirrors sidebar NAV_CONFIG                           */
/* ------------------------------------------------------------------ */

const TABS: NavTab[] = [
  {
    href: "/dashboard",
    icon: LayoutDashboard,
    label: "Inicio",
    activePrefixes: ["/dashboard", "/alertas", "/briefs"],
    subs: [
      { href: "/dashboard", icon: LayoutDashboard, label: "Dashboard" },
      { href: "/paloma-os", icon: Bot, label: "Chat IA" },
      { href: "/alertas", icon: Siren, label: "Alertas" },
      { href: "/briefs", icon: FileText, label: "Briefing" },
    ],
  },
  {
    href: "/politico",
    icon: Database,
    label: "Politico",
    activePrefixes: ["/politico", "/actores", "/territorio"],
    subs: [
      { href: "/politico", icon: Database, label: "Dashboard" },
      { href: "/actores", icon: Users, label: "Directorio" },
      { href: "/territorio", icon: Map, label: "Territorial" },
    ],
  },
  {
    href: "/redes-sociales",
    icon: BarChart3,
    label: "Redes",
    activePrefixes: ["/redes-sociales", "/whatsapp", "/telegram", "/contenido", "/video-strategy"],
    subs: [
      { href: "/redes-sociales", icon: BarChart3, label: "Dashboard" },
      { href: "/redes-sociales/menciones", icon: Search, label: "Menciones" },
      { href: "/redes-sociales/respuestas", icon: MessageSquare, label: "Respuestas" },
      { href: "/redes-sociales/configuracion", icon: Settings, label: "Config" },
      { href: "/contenido", icon: CalendarDays, label: "Contenido" },
      { href: "/video-strategy", icon: Video, label: "Video" },
      { href: "/whatsapp", icon: MessageCircle, label: "WhatsApp" },
      { href: "/whatsapp/canal-directo", icon: Send, label: "Canal Dir." },
      { href: "/whatsapp/monitoreo", icon: Eye, label: "Monitoreo" },
      { href: "/whatsapp/compliance", icon: Shield, label: "Compliance" },
      { href: "/telegram", icon: Send, label: "Telegram" },
    ],
  },
  {
    href: "/inteligencia/chat",
    icon: Brain,
    label: "Intel",
    activePrefixes: ["/inteligencia", "/paloma-os", "/mapa-politico", "/predictor-crisis", "/agentes-control", "/agentes-juridicos", "/calendario"],
    subs: [
      { href: "/inteligencia/chat", icon: MessageSquareText, label: "Chat" },
      { href: "/paloma-os", icon: Bot, label: "Agentes" },
      { href: "/paloma-os/neural-center", icon: Brain, label: "Neural" },
      { href: "/inteligencia/base-conocimiento", icon: BookOpen, label: "Base C." },
      { href: "/mapa-politico", icon: Globe, label: "Mapa" },
      { href: "/predictor-crisis", icon: Radar, label: "Crisis" },
      { href: "/agentes-control", icon: Landmark, label: "Fiscal" },
      { href: "/agentes-control/presupuesto", icon: PieChart, label: "PGN" },
      { href: "/agentes-juridicos", icon: Scale, label: "Juridico" },
      { href: "/calendario", icon: CalendarCheck, label: "Calendario" },
    ],
  },
  {
    href: "/astrologia",
    icon: Sparkles,
    label: "Astro",
    activePrefixes: ["/astrologia"],
    subs: [
      { href: "/astrologia", icon: Sparkles, label: "Consulta" },
    ],
  },
  {
    href: "/salud",
    icon: HeartPulse,
    label: "Salud",
    activePrefixes: ["/salud"],
    subs: [
      { href: "/salud", icon: HeartPulse, label: "Dashboard" },
      { href: "/salud/pacientes", icon: Users, label: "Pacientes" },
      { href: "/salud/examenes", icon: Activity, label: "Examenes" },
      { href: "/salud/medicamentos", icon: Pill, label: "Medicinas" },
      { href: "/salud/citas", icon: CalendarDays, label: "Citas" },
      { href: "/salud/asistente", icon: MessageSquareText, label: "IA Med." },
    ],
  },
  {
    href: "/financiero",
    icon: DollarSign,
    label: "Finanzas",
    activePrefixes: ["/financiero"],
    subs: [
      { href: "/financiero", icon: DollarSign, label: "Control" },
      { href: "/financiero/plan-compras", icon: ShoppingCart, label: "Compras" },
      { href: "/agentes-control/presupuesto", icon: Landmark, label: "PGN" },
    ],
  },
  {
    href: "/seguridad",
    icon: ShieldAlert,
    label: "Admin",
    activePrefixes: ["/seguridad"],
    subs: [
      { href: "/seguridad", icon: ShieldAlert, label: "Seguridad" },
      { href: "/seguridad/cuentas", icon: Link2, label: "Cuentas" },
      { href: "/seguridad/ajustes", icon: Settings, label: "Ajustes" },
    ],
  },
];

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function isTabActive(tab: NavTab, pathname: string): boolean {
  return tab.activePrefixes.some((p) => pathname.startsWith(p));
}

function isSubActive(sub: SubItem, pathname: string): boolean {
  return pathname === sub.href;
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function BottomNav() {
  const pathname = usePathname();
  const subsRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const [subsVisible, setSubsVisible] = useState(true);

  const activeTab = TABS.find((t) => isTabActive(t, pathname)) || TABS[0];

  // Auto-scroll to active sub-item
  useEffect(() => {
    if (!subsRef.current) return;
    const el = subsRef.current.querySelector("[data-active='true']");
    if (el) el.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [pathname]);

  // Auto-scroll to active tab in bottom row
  useEffect(() => {
    if (!tabsRef.current) return;
    const el = tabsRef.current.querySelector("[data-tab-active='true']");
    if (el) el.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [pathname]);

  // Show subs when active tab changes
  useEffect(() => {
    setSubsVisible(true);
  }, [activeTab.href]);

  // Update CSS variable + main element padding in real time
  useEffect(() => {
    const updateHeight = () => {
      if (!navRef.current) return;
      const h = navRef.current.offsetHeight;
      document.documentElement.style.setProperty("--bottom-nav-h", `${h}px`);
      // Also directly update all main elements (for chat pages with fixed inputs)
      document.querySelectorAll("main").forEach((el) => {
        (el as HTMLElement).style.paddingBottom = `${h + 8}px`;
      });
    };
    updateHeight();
    // Re-measure multiple times during transition
    const t1 = setTimeout(updateHeight, 100);
    const t2 = setTimeout(updateHeight, 200);
    const t3 = setTimeout(updateHeight, 350);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [subsVisible, activeTab.href]);

  return (
    <div ref={navRef} className="fixed bottom-0 inset-x-0 z-50 lg:hidden">
      {/* ---- Top row: submodules of active tab (slide-animated) ---- */}
      {activeTab.subs.length > 1 && (
        <div
          className="bg-white/98 dark:bg-[#0c1527]/98 backdrop-blur-2xl border-t border-slate-200 dark:border-[#1e3054] overflow-hidden transition-all duration-300 ease-in-out"
          style={{
            maxHeight: subsVisible ? "3rem" : "0",
            opacity: subsVisible ? 1 : 0,
            borderTopWidth: subsVisible ? "1px" : "0",
          }}
        >
          <div className="flex items-center">
            <div
              ref={subsRef}
              className="flex-1 overflow-x-auto no-scrollbar py-1.5 px-2"
            >
              <div className="flex items-center justify-center gap-1 w-max min-w-full">
                {activeTab.subs.map((sub) => {
                  const SubIcon = sub.icon;
                  const active = isSubActive(sub, pathname);
                  return (
                    <Link
                      key={sub.href}
                      href={sub.href}
                      data-active={active}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0 transition-all text-[11px] font-semibold ${
                        active
                          ? "bg-cyan-100 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-400"
                          : "text-slate-600 dark:text-slate-500 active:bg-slate-100 dark:active:bg-white/5 active:text-slate-900 dark:active:text-slate-300"
                      }`}
                    >
                      <SubIcon size={14} strokeWidth={active ? 2.5 : 1.8} />
                      <span>{sub.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
            {/* Collapse button on right edge */}
            <button
              type="button"
              onClick={() => setSubsVisible(false)}
              className="shrink-0 flex items-center justify-center w-7 h-7 mr-1 rounded-full bg-slate-200 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 active:bg-slate-300 dark:active:bg-slate-700 active:text-slate-900 dark:active:text-white transition-colors"
              aria-label="Ocultar submenu"
            >
              <ChevronDown size={14} />
            </button>
          </div>
        </div>
      )}

      {/* ---- Show subs button when hidden ---- */}
      {activeTab.subs.length > 1 && !subsVisible && (
        <div className="flex justify-end pr-2 pb-0.5 bg-white/95 dark:bg-[#0a1228]/95 border-t border-slate-200 dark:border-[#1e3054]/30">
          <button
            type="button"
            onClick={() => setSubsVisible(true)}
            className="flex items-center gap-1 px-2 py-0.5 text-[9px] text-slate-600 dark:text-slate-500 active:text-cyan-600 dark:active:text-cyan-400 transition-colors"
            aria-label="Mostrar submenu"
          >
            <span>{activeTab.label}</span>
            <ChevronUp size={10} />
          </button>
        </div>
      )}

      {/* ---- Bottom row: all modules (horizontal scroll) ---- */}
      <nav className="bg-white/95 dark:bg-[#0a1228]/95 backdrop-blur-xl border-t border-slate-200 dark:border-[#1e3054]/60 safe-area-bottom shadow-[0_-4px_20px_rgba(0,0,0,0.04)] dark:shadow-none">
        <div
          ref={tabsRef}
          className="overflow-x-auto no-scrollbar h-14 px-1"
        >
          <div className="flex items-center justify-center gap-0.5 h-full w-max min-w-full">
            {TABS.map((tab) => {
              const active = isTabActive(tab, pathname);
              const Icon = tab.icon;
              return active ? (
                <button
                  key={tab.href}
                  type="button"
                  data-tab-active="true"
                  onClick={() => setSubsVisible((v) => !v)}
                  className="flex flex-col items-center justify-center gap-0.5 min-w-[3.5rem] shrink-0 py-1 px-2 rounded-xl transition-all duration-200 relative text-cyan-600 dark:text-cyan-400"
                >
                  <div className="flex items-center justify-center w-8 h-6 rounded-md bg-cyan-100 dark:bg-cyan-400/15">
                    <Icon size={17} strokeWidth={2.5} />
                  </div>
                  <span className="text-[9px] font-semibold tracking-wide text-cyan-600 dark:text-cyan-400">{tab.label}</span>
                  <div className="absolute bottom-0 w-1 h-1 rounded-full bg-cyan-500 dark:bg-cyan-400" />
                </button>
              ) : (
                <Link
                  key={tab.href}
                  href={tab.href}
                  data-tab-active="false"
                  className="flex flex-col items-center justify-center gap-0.5 min-w-[3.5rem] shrink-0 py-1 px-2 rounded-xl transition-all duration-200 relative text-slate-600 dark:text-slate-500 active:text-slate-900 dark:active:text-slate-300"
                >
                  <div className="flex items-center justify-center w-8 h-6 rounded-md">
                    <Icon size={17} strokeWidth={1.8} />
                  </div>
                  <span className="text-[9px] font-semibold tracking-wide text-slate-600 dark:text-slate-500">{tab.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      </nav>
    </div>
  );
}
