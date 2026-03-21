"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import Image from "next/image";
import {
  LayoutDashboard,
  Users,
  Settings,
  LogOut,
  Map,
  MessageSquare,
  ShieldAlert,
  Bot,
  Brain,
  MessageCircle,
  FileText,
  Calendar,
  X,
  Siren
} from "lucide-react";
interface SidebarProps {
  isOpen: boolean;
  setIsOpen: (val: boolean) => void;
}

export function Sidebar({ isOpen, setIsOpen }: SidebarProps) {
  const pathname = usePathname();
  const { data: session } = useSession();

  const navLinks = [
    { href: "/dashboard", icon: LayoutDashboard, label: "Dashboard Principal" },
    { href: "/territorio", icon: Map, label: "Análisis Territorial" },
    { href: "/actores", icon: Users, label: "Directorio Político" },
    { href: "/comentarios", icon: MessageSquare, label: "Comentarios" },
    { href: "/briefs", icon: FileText, label: "Briefing Diario" },
    { href: "/calendario", icon: Calendar, label: "Calendario Electoral" },
    { href: "/paloma-os", icon: Bot, label: "Agentes IA" },
    { href: "/paloma-os/neural-center", icon: Brain, label: "Centro Neural" },
    { href: "/alertas", icon: Siren, label: "Centro de Alertas" },
    { href: "/whatsapp", icon: MessageCircle, label: "WhatsApp" },
    ...(session?.user?.role === 'Jefe_Campana' ? [
      { href: "/seguridad", icon: ShieldAlert, label: "Seguridad y Accesos" }
    ] : []),
  ];

  return (
    <>
      {/* Backdrop for mobile */}
      <div
        className={`fixed inset-0 bg-black/60 backdrop-blur-sm z-40 transition-opacity duration-300 lg:hidden ${isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          }`}
        onClick={() => setIsOpen(false)}
      ></div>

      <aside className={`
        fixed inset-y-0 left-0 w-64 bg-gradient-to-b from-[#0a1228] to-[#0f1729] text-white flex flex-col h-screen z-50 shadow-2xl overflow-hidden font-sans border-r border-[#1e3054] transition-transform duration-300 ease-in-out
        lg:translate-x-0 ${isOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}
      `}>

        {/* Decorative Gradients */}
        <div className="absolute top-0 right-0 w-48 h-48 bg-campaign-primary/8 rounded-full blur-3xl -z-10 pointer-events-none"></div>
        <div className="absolute bottom-0 left-0 w-48 h-48 bg-campaign-red/8 rounded-full blur-3xl -z-10 pointer-events-none"></div>

        <div className="p-8 pb-6 flex flex-col items-center justify-center space-y-5 relative z-10 border-b border-white/5">
          {/* Mobile Close Button */}
          <button
            onClick={() => setIsOpen(false)}
            className="lg:hidden absolute top-4 right-4 p-2 text-white/40 hover:text-white"
          >
            <X size={20} />
          </button>

          <div className="w-20 h-20 bg-[#162036] rounded-[24px] border border-[#1e3054] flex items-center justify-center p-1.5 shadow-[0_8px_32px_rgba(0,0,0,0.3)] ring-1 ring-white/20 group cursor-pointer hover:scale-105 transition-transform">
            <div className="w-full h-full bg-gradient-to-br from-campaign-primary to-campaign-dark rounded-xl flex items-center justify-center font-black text-2xl tracking-tighter shadow-inner relative overflow-hidden">
              <Image src="/logo.jpg" alt="Logo Paloma Valencia" fill className="object-cover" />
              <span className="text-transparent bg-clip-text bg-gradient-to-br from-white to-white/70">PV</span>
            </div>
          </div>
          <div className="text-center">
            <h1 className="font-black tracking-widest text-xs uppercase text-white drop-shadow-sm">
              Paloma Valencia
            </h1>
            <p className="text-[9px] text-campaign-yellow mt-1.5 uppercase tracking-widest font-black bg-campaign-yellow/10 inline-block px-3 py-1 rounded-full border border-campaign-yellow/20">Admin / Analytics Room</p>
          </div>
        </div>

        <nav className="flex-1 py-6 px-4 space-y-1.5 overflow-y-auto relative z-10 scrollbar-hide">
          {navLinks.map((link) => {
            const isActive = link.href === '/dashboard'
              ? pathname.startsWith('/dashboard')
              : pathname.startsWith(link.href);
            const Icon = link.icon;
            return (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setIsOpen(false)}
                className={`flex items-center space-x-3 px-4 py-3.5 rounded-xl text-sm font-bold transition-all duration-300 ${isActive
                    ? "bg-gradient-to-r from-campaign-primary to-campaign-medium text-white shadow-md border-l-[3px] border-l-campaign-yellow border-y border-y-white/10"
                    : "text-slate-400 hover:text-white hover:bg-white/5 border border-transparent"
                  }`}
              >
                <Icon size={18} className={isActive ? "text-campaign-yellow" : "text-slate-500"} />
                <span className="tracking-wide">{link.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 relative z-10 bg-[#080d1a]/50 border-t border-[#1e3054]">
          <button
            onClick={() => signOut({ callbackUrl: "/login" })}
            className="flex items-center justify-center space-x-3 w-full px-4 py-3 border border-white/10 rounded-xl text-campaign-bg/70 hover:text-white transition-all hover:bg-campaign-red/20 hover:border-campaign-red/30"
          >
            <LogOut size={16} />
            <span className="font-bold text-xs tracking-wide">Cerrar Sesión</span>
          </button>
        </div>
      </aside>
    </>
  );
}
