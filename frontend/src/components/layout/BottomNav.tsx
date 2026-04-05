"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useEffect } from "react";
import {
  LayoutDashboard,
  Landmark,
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
    href: "/paloma-os",
    icon: Brain,
    label: "Intel",
    activePrefixes: ["/paloma-os", "/mapa-politico", "/predictor-crisis", "/agentes-control", "/agentes-juridicos", "/calendario", "/inteligencia"],
    subs: [
      { href: "/paloma-os", icon: Bot, label: "Chat IA" },
      { href: "/paloma-os/neural-center", icon: Brain, label: "Neural" },
      { href: "/inteligencia/base-conocimiento", icon: BookOpen, label: "Base C." },
      { href: "/mapa-politico", icon: Globe, label: "Mapa" },
      { href: "/predictor-crisis", icon: Radar, label: "Crisis" },
      { href: "/agentes-control", icon: Landmark, label: "Fiscal" },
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

  return (
    <div className="fixed bottom-0 inset-x-0 z-50 lg:hidden">
      {/* ---- Top row: submodules of active tab (horizontal scroll) ---- */}
      {activeTab.subs.length > 1 && (
        <div className="bg-[#0c1527]/98 backdrop-blur-2xl border-t border-[#1e3054]">
          <div
            ref={subsRef}
            className="overflow-x-auto no-scrollbar py-1.5 px-2"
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
                        ? "bg-cyan-500/20 text-cyan-400"
                        : "text-slate-500 active:bg-white/5 active:text-slate-300"
                    }`}
                  >
                    <SubIcon size={14} strokeWidth={active ? 2.5 : 1.8} />
                    <span>{sub.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ---- Bottom row: all modules (horizontal scroll) ---- */}
      <nav className="bg-[#0a1228]/95 backdrop-blur-xl border-t border-[#1e3054]/60 safe-area-bottom">
        <div
          ref={tabsRef}
          className="overflow-x-auto no-scrollbar h-14 px-1"
        >
          <div className="flex items-center justify-center gap-0.5 h-full w-max min-w-full">
            {TABS.map((tab) => {
              const active = isTabActive(tab, pathname);
              const Icon = tab.icon;
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  data-tab-active={active}
                  className={`flex flex-col items-center justify-center gap-0.5 min-w-[3.5rem] shrink-0 py-1 px-2 rounded-xl transition-all duration-200 relative ${
                    active
                      ? "text-cyan-400"
                      : "text-slate-500 active:text-slate-300"
                  }`}
                >
                  <div
                    className={`flex items-center justify-center w-8 h-6 rounded-md transition-all duration-200 ${
                      active ? "bg-cyan-400/15" : ""
                    }`}
                  >
                    <Icon size={17} strokeWidth={active ? 2.5 : 1.8} />
                  </div>
                  <span
                    className={`text-[9px] font-semibold tracking-wide ${
                      active ? "text-cyan-400" : "text-slate-500"
                    }`}
                  >
                    {tab.label}
                  </span>
                  {active && (
                    <div className="absolute bottom-0 w-1 h-1 rounded-full bg-cyan-400" />
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      </nav>
    </div>
  );
}
