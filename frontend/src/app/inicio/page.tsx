"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, type Variants } from "framer-motion";
import {
  LayoutDashboard, Bot, FileText, Database, BarChart3, Sparkles,
  Siren, Landmark, Scale, CalendarCheck, MessageCircle, HeartPulse,
  LogOut, ArrowRight, Target, Clock,
  Users, Map, Globe, Radar, PieChart, CalendarDays, Video, Send,
  DollarSign, Eye, BookOpen, Brain, ShieldAlert,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

/* ------------------------------------------------------------------ */
/*  Datos                                                             */
/* ------------------------------------------------------------------ */

interface ModuleCard {
  href: string;
  icon: React.ElementType;
  title: string;
  desc: string;
  color: string;   // accent
}

const MODULES: ModuleCard[] = [
  // Visión general
  { href: "/dashboard", icon: LayoutDashboard, title: "Dashboard Principal", desc: "Centro de mando y monitoreo de candidatos", color: "#4A7AE5" },
  { href: "/paloma-os", icon: Bot, title: "Chat con Agentes", desc: "Estrategia, contenido y respuestas con IA", color: "#22D3EE" },
  { href: "/paloma-os/neural-center", icon: Brain, title: "Centro Neural", desc: "Orquestación y memoria de los agentes", color: "#C084FC" },
  { href: "/alertas", icon: Siren, title: "Centro de Alertas", desc: "Crisis y oportunidades, en vivo", color: "#EF4444" },
  { href: "/briefs", icon: FileText, title: "Briefing Diario", desc: "El resumen del día, basado en datos", color: "#F2C94C" },
  // Político
  { href: "/politico", icon: Database, title: "Dashboard Político", desc: "Datos territoriales y actores clave", color: "#10B981" },
  { href: "/actores", icon: Users, title: "Directorio Político", desc: "Perfiles e influencia de actores", color: "#38BDF8" },
  { href: "/territorio", icon: Map, title: "Análisis Territorial", desc: "Cobertura y estructura por región", color: "#34D399" },
  { href: "/mapa-politico", icon: Globe, title: "Mapa Político", desc: "Panorama y alineamientos del país", color: "#818CF8" },
  // Comunicación
  { href: "/redes-sociales", icon: BarChart3, title: "Dashboard de Redes", desc: "Sentimiento y conversación pública", color: "#7C3AED" },
  { href: "/contenido", icon: CalendarDays, title: "Calendario de Contenido", desc: "Planeación y publicación de contenido", color: "#A78BFA" },
  { href: "/video-strategy", icon: Video, title: "Estrategia de Video", desc: "Guion, hooks y producción de video", color: "#F472B6" },
  { href: "/whatsapp", icon: MessageCircle, title: "WhatsApp", desc: "Mensajería y monitoreo de grupos", color: "#25D366" },
  { href: "/telegram", icon: Send, title: "Telegram Bot", desc: "Alertas y briefs por Telegram", color: "#229ED9" },
  // Inteligencia
  { href: "/inteligencia/base-conocimiento", icon: BookOpen, title: "Base de Conocimiento", desc: "Documentos y memoria de la plataforma", color: "#FBBF24" },
  { href: "/predictor-crisis", icon: Radar, title: "Predictor de Crisis", desc: "Señales tempranas de riesgo", color: "#F43F5E" },
  { href: "/agentes-control", icon: Landmark, title: "Control Fiscal", desc: "Contratación pública (SECOP)", color: "#14B8A6" },
  { href: "/agentes-control/presupuesto", icon: PieChart, title: "Presupuesto Nación", desc: "Presupuesto nacional interactivo", color: "#2DD4BF" },
  { href: "/agentes-juridicos", icon: Scale, title: "Agentes Jurídicos", desc: "Asesoría legal y compliance", color: "#6366F1" },
  { href: "/calendario", icon: CalendarCheck, title: "Calendario Electoral", desc: "Hitos y calendario electoral", color: "#F97316" },
  // Astrología
  { href: "/astrologia", icon: Sparkles, title: "Chat Astrológico", desc: "Lectura y consulta astrológica", color: "#E879F9" },
  // Salud
  { href: "/salud", icon: HeartPulse, title: "Salud 360", desc: "Gestión integral de salud", color: "#FB7185" },
  // Financiero
  { href: "/financiero", icon: DollarSign, title: "Control Financiero", desc: "Ingresos, gastos y plan de compras", color: "#84CC16" },
  // Vigilancia
  { href: "/video-wall", icon: Eye, title: "Video Wall", desc: "Cámaras, eventos y modelos IA", color: "#06B6D4" },
  // Admin
  { href: "/seguridad", icon: ShieldAlert, title: "Seguridad y Accesos", desc: "Usuarios, cuentas y ajustes", color: "#94A3B8" },
];

const PHRASES = [
  "El que tiene la información, tiene la ventaja.",
  "Hoy es un gran día para liderar la conversación.",
  "Los datos cuentan historias; nosotros las escuchamos.",
  "Decisiones basadas en datos, en tiempo real.",
  "Cada mención es una oportunidad.",
  "La política se gana en los detalles.",
  "Convertimos el ruido en decisiones.",
  "El pulso del país, en tiempo real.",
  "Información que mueve la aguja.",
];

const RUNOFF = new Date("2026-06-21T08:00:00-05:00");

/* ------------------------------------------------------------------ */
/*  Animaciones                                                       */
/* ------------------------------------------------------------------ */

const container: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05, delayChildren: 0.12 } },
};
const item: Variants = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } },
};

/* ------------------------------------------------------------------ */
/*  Página                                                            */
/* ------------------------------------------------------------------ */

export default function InicioPage() {
  const router = useRouter();
  const { user, status, signOut } = useAuth();

  const [greeting, setGreeting] = useState("Hola");
  const [phrase, setPhrase] = useState("");
  const [countdown, setCountdown] = useState<{ d: number; h: number } | null>(null);

  // Auth guard.
  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
  }, [status, router]);

  // Cómputos solo en cliente (evita mismatch de hidratación).
  useEffect(() => {
    const h = new Date().getHours();
    setGreeting(h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches");
    setPhrase(PHRASES[Math.floor(Math.random() * PHRASES.length)]);
    const tick = () => {
      const ms = RUNOFF.getTime() - Date.now();
      if (ms <= 0) { setCountdown({ d: 0, h: 0 }); return; }
      setCountdown({ d: Math.floor(ms / 86_400_000), h: Math.floor((ms % 86_400_000) / 3_600_000) });
    };
    tick();
    const iv = setInterval(tick, 60_000);
    return () => clearInterval(iv);
  }, []);

  const firstName = useMemo(() => {
    const n = (user?.name || user?.email || "").trim();
    return n ? n.split(" ")[0].split("@")[0] : "Equipo";
  }, [user]);

  if (status !== "authenticated") {
    return (
      <div className="min-h-screen grid place-items-center bg-campaign-bg dark:bg-[#080E1A]">
        <div className="flex items-center gap-2 text-slate-400">
          <span className="h-2.5 w-2.5 rounded-full bg-[#4A7AE5] animate-ping" />
          <span className="text-sm font-bold">Cargando…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-campaign-bg dark:bg-[#080E1A] text-slate-900 dark:text-white">
      {/* Fondo: blobs animados sutiles */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <motion.div
          className="absolute -top-32 -left-24 h-96 w-96 rounded-full blur-3xl"
          style={{ background: "radial-gradient(circle, #4A7AE5 0%, transparent 70%)", opacity: 0.18 }}
          animate={{ x: [0, 40, 0], y: [0, 30, 0] }}
          transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
        />
        <motion.div
          className="absolute top-1/3 -right-24 h-[28rem] w-[28rem] rounded-full blur-3xl"
          style={{ background: "radial-gradient(circle, #7C3AED 0%, transparent 70%)", opacity: 0.15 }}
          animate={{ x: [0, -30, 0], y: [0, 40, 0] }}
          transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
        />
        <motion.div
          className="absolute bottom-0 left-1/3 h-80 w-80 rounded-full blur-3xl"
          style={{ background: "radial-gradient(circle, #F2C94C 0%, transparent 70%)", opacity: 0.12 }}
          animate={{ x: [0, 24, 0], y: [0, -24, 0] }}
          transition={{ duration: 20, repeat: Infinity, ease: "easeInOut" }}
        />
      </div>

      <div className="relative z-10 mx-auto max-w-6xl px-5 py-8 md:py-12">
        {/* Top bar */}
        <div className="flex items-center justify-between mb-10">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-[#4A7AE5] to-[#7C3AED] grid place-items-center text-white font-black">P</div>
            <span className="text-sm font-black tracking-tight">PipeOs</span>
          </div>
          <button
            onClick={signOut}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-500 hover:text-red-500 hover:bg-red-500/10 transition-colors"
          >
            <LogOut size={14} /> Salir
          </button>
        </div>

        {/* Hero */}
        <motion.div initial="hidden" animate="show" variants={container}>
          <motion.p variants={item} className="text-sm font-bold text-[#4A7AE5] tracking-wide">
            {greeting},
          </motion.p>
          <motion.h1 variants={item} className="text-4xl md:text-6xl font-black tracking-tight mt-1">
            <span className="bg-clip-text text-transparent bg-gradient-to-r from-[#4A7AE5] via-[#7C9EF5] to-[#F2C94C]">
              {firstName}
            </span>
          </motion.h1>
          <motion.p variants={item} className="text-base md:text-lg text-slate-500 dark:text-slate-400 mt-3 max-w-xl">
            {phrase || "Bienvenido a tu centro de inteligencia."}
          </motion.p>

          {/* Chip de segunda vuelta */}
          {countdown && (
            <motion.div variants={item} className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-white/70 dark:bg-[#162036]/70 border border-[#F2C94C]/30 backdrop-blur">
              <Target size={15} className="text-[#F2C94C]" />
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">Segunda vuelta presidencial</span>
              <span className="flex items-center gap-1 text-xs font-black text-[#F2C94C]">
                <Clock size={12} /> {countdown.d}d {countdown.h}h
              </span>
            </motion.div>
          )}
        </motion.div>

        {/* Accesos rápidos */}
        <motion.div
          className="mt-10"
          initial="hidden"
          animate="show"
          variants={container}
        >
          <motion.p variants={item} className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-400 mb-3">
            Accesos rápidos
          </motion.p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {MODULES.map((m) => {
              const Icon = m.icon;
              return (
                <motion.div key={m.href} variants={item} whileHover={{ y: -6 }} transition={{ type: "spring", stiffness: 300, damping: 22 }}>
                  <Link
                    href={m.href}
                    className="group block h-full rounded-2xl border border-slate-200 dark:border-[#1e3054] bg-white/80 dark:bg-[#162036]/70 backdrop-blur p-5 transition-shadow hover:shadow-xl"
                    style={{ ["--accent" as any]: m.color }}
                  >
                    <div className="flex items-start justify-between">
                      <div
                        className="h-11 w-11 rounded-xl grid place-items-center transition-transform group-hover:scale-110"
                        style={{ backgroundColor: `${m.color}1A`, color: m.color }}
                      >
                        <Icon size={20} />
                      </div>
                      <ArrowRight size={16} className="text-slate-300 dark:text-slate-600 group-hover:text-[var(--accent)] group-hover:translate-x-0.5 transition-all" />
                    </div>
                    <h3 className="mt-3 text-base font-black tracking-tight text-slate-900 dark:text-white">{m.title}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-snug">{m.desc}</p>
                    <div className="mt-3 h-0.5 w-0 rounded-full transition-all duration-300 group-hover:w-full" style={{ backgroundColor: m.color }} />
                  </Link>
                </motion.div>
              );
            })}
          </div>
        </motion.div>

        <p className="mt-10 text-center text-[11px] text-slate-400 dark:text-slate-600">
          {user?.role ? `${user.role} · ` : ""}PipeOs — plataforma de inteligencia y monitoreo
        </p>
      </div>
    </div>
  );
}
