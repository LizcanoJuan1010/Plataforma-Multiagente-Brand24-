"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { MarkdownRenderer } from "./paloma-os/MarkdownRenderer";
import { apiUrl } from "@/lib/apiBase";
import {
  LifeBuoy,
  Bug,
  HelpCircle,
  X,
  Send,
  Camera,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  ImagePlus,
  Loader2,
  CheckCircle2,
  LayoutDashboard,
  Map,
  Users,
  Bot,
  MessageCircle,
  ShieldAlert,
  Sparkles,
  BarChart3,
  Brain,
  HeartPulse,
  Database,
  Landmark,
  Scale,
  type LucideIcon,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/*  Ticket constants                                                    */
/* ------------------------------------------------------------------ */

const SEVERITY_OPTIONS = [
  { value: "baja", label: "Baja", color: "text-green-400", bg: "bg-green-400/10 border-green-400/20" },
  { value: "media", label: "Media", color: "text-yellow-400", bg: "bg-yellow-400/10 border-yellow-400/20" },
  { value: "alta", label: "Alta", color: "text-orange-400", bg: "bg-orange-400/10 border-orange-400/20" },
  { value: "critica", label: "Critica", color: "text-red-400", bg: "bg-red-400/10 border-red-400/20" },
];

const URGENCY_OPTIONS = [
  { value: "baja", label: "Baja", color: "text-emerald-400", bg: "bg-emerald-400/10 border-emerald-400/20" },
  { value: "media", label: "Media", color: "text-amber-400", bg: "bg-amber-400/10 border-amber-400/20" },
  { value: "alta", label: "Alta", color: "text-red-400", bg: "bg-red-400/10 border-red-400/20" },
];

/* ------------------------------------------------------------------ */
/*  Tutorial guide steps                                                */
/* ------------------------------------------------------------------ */

interface GuideStep {
  icon: LucideIcon;
  title: string;
  color: string;
  steps: string[];
}

const guideSteps: GuideStep[] = [
  {
    icon: LayoutDashboard,
    title: "Dashboard Principal",
    color: "from-blue-500 to-blue-600",
    steps: [
      "Accede desde el menu lateral en 'Dashboard Principal' o desde la pestana 'Inicio' en movil",
      "Visualiza metricas clave de la campana en tiempo real: sentimiento, menciones y tendencias",
      "Revisa graficos comparativos y KPIs de rendimiento general",
      "Desde aqui tambien puedes acceder al Centro de Alertas y al Briefing Diario",
    ],
  },
  {
    icon: Bot,
    title: "Chat con Agentes IA",
    color: "from-cyan-500 to-cyan-600",
    steps: [
      "Accede desde 'Chat con Agentes' en la seccion Vision General del menu lateral",
      "Selecciona un agente especializado segun la division que necesites: politico, juridico, fiscal, comunicaciones, etc.",
      "Chatea con agentes que tienen herramientas avanzadas para generar reportes, analisis y estrategias",
      "Las conversaciones y memorias se guardan automaticamente para referencia futura",
    ],
  },
  {
    icon: Database,
    title: "Modulo Politico",
    color: "from-purple-500 to-purple-600",
    steps: [
      "Accede a la seccion 'POLITICO' desde el menu lateral para ver el Dashboard Politico",
      "Consulta el Directorio Politico con actores clave, filtrando por nombre, partido o region",
      "Explora el Analisis Territorial con mapas interactivos por departamento y municipio",
      "Identifica zonas de oportunidad, riesgo y alianzas politicas",
    ],
  },
  {
    icon: BarChart3,
    title: "Comunicacion y Redes",
    color: "from-amber-500 to-amber-600",
    steps: [
      "En la seccion 'COMUNICACION' encuentras Redes Sociales, Contenido y Mensajeria",
      "Monitorea menciones, respuestas y sentimiento en redes sociales en tiempo real",
      "Gestiona el Calendario de Contenido y la Estrategia de Video",
      "Administra WhatsApp (canal directo, chatbot, monitoreo de grupos, compliance) y Telegram",
    ],
  },
  {
    icon: Brain,
    title: "Inteligencia y Analisis",
    color: "from-indigo-500 to-indigo-600",
    steps: [
      "El Centro Neural integra toda la inteligencia de la plataforma en un solo lugar",
      "Usa el Mapa Politico para visualizar relaciones y estructuras de poder",
      "El Predictor de Crisis anticipa situaciones de riesgo con IA",
      "Control Fiscal y Agentes Juridicos analizan informacion legal y financiera automaticamente",
    ],
  },
  {
    icon: Sparkles,
    title: "Astrologia",
    color: "from-violet-500 to-violet-600",
    steps: [
      "Accede desde la seccion 'ASTROLOGIA' en el menu lateral",
      "Realiza consultas astrologicas personalizadas con asistencia de IA",
      "Obtiene analisis de compatibilidad y predicciones relevantes",
      "Los resultados se presentan de forma clara y detallada",
    ],
  },
  {
    icon: HeartPulse,
    title: "Salud 360",
    color: "from-emerald-500 to-emerald-600",
    steps: [
      "Modulo completo de salud con Dashboard, Pacientes, Examenes y Medicamentos",
      "Gestiona Citas Medicas y consulta la Base de Conocimiento medico",
      "Usa el Asistente Medico IA para consultas y analisis inteligentes con RAG",
      "Accede desde la seccion 'SALUD 360' en el menu lateral o 'Salud' en movil",
    ],
  },
  {
    icon: ShieldAlert,
    title: "Administracion",
    color: "from-red-500 to-red-600",
    steps: [
      "Solo visible para usuarios con rol Jefe de Campana",
      "Administra usuarios, roles y permisos desde Seguridad y Accesos",
      "Conecta cuentas externas (redes sociales, APIs) desde Conexion de Cuentas",
      "Revisa Tickets de Soporte enviados por los usuarios y gestiona Ajustes de Plataforma",
    ],
  },
];

/* ------------------------------------------------------------------ */
/*  Environment detection helpers                                       */
/* ------------------------------------------------------------------ */

function detectOS(): string {
  // Try modern API first
  const uaData = (navigator as unknown as { userAgentData?: { platform?: string } }).userAgentData;
  if (uaData?.platform) return uaData.platform;

  const ua = navigator.userAgent;
  if (/Windows/i.test(ua)) return "Windows";
  if (/Macintosh|Mac OS X/i.test(ua)) return "macOS";
  if (/Android/i.test(ua)) return "Android";
  if (/iPhone|iPad|iPod/i.test(ua)) return "iOS";
  if (/Linux/i.test(ua)) return "Linux";
  if (/CrOS/i.test(ua)) return "ChromeOS";
  return "Desconocido";
}

function detectBrowser(): string {
  const ua = navigator.userAgent;
  // Order matters: check more specific first
  if (/Edg\//i.test(ua)) return "Edge";
  if (/OPR\/|Opera/i.test(ua)) return "Opera";
  if (/SamsungBrowser/i.test(ua)) return "Samsung Browser";
  if (/Firefox/i.test(ua)) return "Firefox";
  if (/Chrome/i.test(ua) && !/Edg/i.test(ua)) return "Chrome";
  if (/Safari/i.test(ua) && !/Chrome/i.test(ua)) return "Safari";
  return "Desconocido";
}

function detectDeviceType(): string {
  const ua = navigator.userAgent;
  if (/iPad|tablet/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua))) return "Tablet";
  if (/Mobile|Android.*Mobile|iPhone|iPod|Opera Mini|IEMobile/i.test(ua)) return "Movil";
  return "Escritorio";
}

/* ------------------------------------------------------------------ */
/*  AI Chat types                                                       */
/* ------------------------------------------------------------------ */

interface AiMessage {
  role: "user" | "assistant";
  content: string;
}

/* ------------------------------------------------------------------ */
/*  Main Component                                                      */
/* ------------------------------------------------------------------ */

export function FloatingActionMenu() {
  const pathname = usePathname();
  const { user, status: sessionStatus } = useAuth();

  // Don't render on login page or when not authenticated
  if (pathname === "/login" || pathname === "/" || sessionStatus !== "authenticated") {
    return null;
  }

  return <FloatingActionMenuInner user={user} pathname={pathname} />;
}

function FloatingActionMenuInner({
  user,
  pathname,
}: {
  user: ReturnType<typeof useAuth>["user"];
  pathname: string;
}) {
  /* ---- FAB state ---- */
  const [isExpanded, setIsExpanded] = useState(false);

  /* ---- Ticket modal state ---- */
  const [showTicket, setShowTicket] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [screenshot, setScreenshot] = useState("");
  const [extraImage, setExtraImage] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState("media");
  const [urgency, setUrgency] = useState("media");
  const fileInputRef = useRef<HTMLInputElement>(null);

  /* ---- Guide state ---- */
  const [showGuide, setShowGuide] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);

  /* ---- AI chat state ---- */
  const [showAiChat, setShowAiChat] = useState(false);
  const [aiMessages, setAiMessages] = useState<AiMessage[]>([]);
  const [aiInput, setAiInput] = useState("");
  const [aiStreaming, setAiStreaming] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  const step = guideSteps[currentStep];
  const StepIcon = step.icon;

  /* ---- Listen for external triggers (from Topbar help dropdown) ---- */
  useEffect(() => {
    const toggle = () => setIsExpanded((prev) => !prev);
    const openGuide = () => {
      setIsExpanded(false);
      setShowGuide(true);
      setCurrentStep(0);
    };
    window.addEventListener("fab:toggle", toggle);
    window.addEventListener("fab:open-guide", openGuide);
    return () => {
      window.removeEventListener("fab:toggle", toggle);
      window.removeEventListener("fab:open-guide", openGuide);
    };
  }, []);

  /* ---- Effects ---- */

  // Scroll to bottom of AI chat
  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [aiMessages]);

  // Cleanup EventSource on unmount
  useEffect(() => {
    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, []);

  // Close FAB on Escape
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showTicket) setShowTicket(false);
        else if (showGuide) setShowGuide(false);
        else if (isExpanded) setIsExpanded(false);
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [showTicket, showGuide, isExpanded]);

  // Close FAB when clicking outside
  useEffect(() => {
    if (!isExpanded) return;
    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest("#fab-menu-container")) {
        setIsExpanded(false);
      }
    };
    // Use timeout so the opening click doesn't close immediately
    const timeout = setTimeout(() => {
      document.addEventListener("click", handleClick);
    }, 0);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener("click", handleClick);
    };
  }, [isExpanded]);

  /* ---- Ticket handlers ---- */

  const resetTicketForm = useCallback(() => {
    setTitle("");
    setDescription("");
    setSeverity("media");
    setUrgency("media");
    setScreenshot("");
    setExtraImage("");
  }, []);

  const createFallbackScreenshot = useCallback(() => {
    try {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const w = Math.min(window.innerWidth, 1200);
      const h = Math.min(window.innerHeight, 800);
      canvas.width = w;
      canvas.height = h;

      // Background
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, w, h);

      // Header bar
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(0, 0, w, 56);
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "bold 14px sans-serif";
      ctx.fillText(`Ruta: ${pathname}`, 20, 35);

      // Timestamp
      ctx.fillStyle = "#94a3b8";
      ctx.font = "12px sans-serif";
      ctx.fillText(
        `Captura: ${new Date().toLocaleString("es-CO")} | ${window.innerWidth}x${window.innerHeight}`,
        20,
        80,
      );

      // Capture visible text from the main content area
      const mainEl = document.querySelector("main");
      if (mainEl) {
        const text = mainEl.innerText || "";
        const lines = text
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(0, 20);
        ctx.fillStyle = "#cbd5e1";
        ctx.font = "13px sans-serif";
        lines.forEach((line, i) => {
          ctx.fillText(line.substring(0, 100), 20, 110 + i * 22);
        });
      }

      const dataUrl = canvas.toDataURL("image/jpeg", 0.7);
      if (dataUrl && dataUrl.length > 100) {
        setScreenshot(dataUrl);
      }
    } catch (e) {
      console.error("Fallback screenshot also failed:", e);
    }
  }, [pathname]);

  const captureScreenshot = useCallback(async () => {
    setIsCapturing(true);
    try {
      const html2canvas = (await import("html2canvas")).default;

      // Target the main content area — much more reliable than document.body
      const target =
        document.querySelector("main") || document.body;

      const isMobile = window.innerWidth < 768;
      const captureScale = isMobile ? 0.4 : 0.6;
      const isDark = document.documentElement.classList.contains("dark");

      const canvas = await html2canvas(target as HTMLElement, {
        scale: captureScale,
        useCORS: true,
        allowTaint: true,
        backgroundColor: isDark ? "#080d1a" : "#f5f7fb",
        logging: false,
        imageTimeout: 8000,
        removeContainer: true,
        ignoreElements: (el: Element) => {
          const id = el.id;
          return (
            id === "fab-menu-container" ||
            id === "ticket-modal-overlay" ||
            id === "ticket-modal"
          );
        },
        onclone: (clonedDoc) => {
          // html2canvas 1.4 no entiende oklch() — inyectamos un override
          // que reemplaza cualquier color moderno por equivalentes hex seguros.
          const style = clonedDoc.createElement("style");
          style.textContent = `
            * {
              color-scheme: light dark;
            }
            *[style*="oklch"], *[style*="color-mix"] {
              color: ${isDark ? "#f1f5f9" : "#1D2433"} !important;
              background-color: transparent !important;
              border-color: ${isDark ? "#1e3054" : "#e2e8f0"} !important;
            }
          `;
          clonedDoc.head.appendChild(style);
        },
      });

      const dataUrl = canvas.toDataURL("image/jpeg", 0.6);
      if (dataUrl && dataUrl.length > 2000) {
        setScreenshot(dataUrl);
      } else {
        console.warn("html2canvas returned blank, using fallback");
        createFallbackScreenshot();
      }
    } catch (err) {
      console.error("html2canvas failed, using fallback:", err);
      // Fallback: render a canvas with route info + visible text
      createFallbackScreenshot();
    } finally {
      setIsCapturing(false);
    }
  }, [createFallbackScreenshot]);

  const handleOpenTicket = useCallback(async () => {
    setIsExpanded(false);
    // Capture screenshot BEFORE opening modal
    await captureScreenshot();
    setShowTicket(true);
  }, [captureScreenshot]);

  // External trigger for ticket (from Topbar help dropdown)
  useEffect(() => {
    const openTicket = () => { void handleOpenTicket(); };
    window.addEventListener("fab:open-ticket", openTicket);
    return () => window.removeEventListener("fab:open-ticket", openTicket);
  }, [handleOpenTicket]);

  const handleCloseTicket = useCallback(() => {
    setShowTicket(false);
    setShowSuccess(false);
    resetTicketForm();
  }, [resetTicketForm]);

  const handleExtraImage = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("La imagen no debe superar 5MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setExtraImage(reader.result as string);
    reader.readAsDataURL(file);
  }, []);

  const handleSubmitTicket = useCallback(async () => {
    if (!title.trim() || !description.trim()) {
      toast.error("Titulo y descripcion son requeridos");
      return;
    }

    setIsSubmitting(true);
    try {
      const userName = user?.name || user?.email || "usuario";
      const env = {
        browser: detectBrowser(),
        screen_size: `${window.screen.width}x${window.screen.height}`,
        viewport_size: `${window.innerWidth}x${window.innerHeight}`,
        os: detectOS(),
        device_type: detectDeviceType(),
        user_agent: navigator.userAgent,
        language: navigator.language || "Desconocido",
        pixel_ratio: `${window.devicePixelRatio || 1}`,
      };

      const body = {
        title: title.trim(),
        description: description.trim(),
        severity,
        urgency,
        current_route: pathname,
        screenshot_base64: screenshot,
        extra_image_base64: extraImage,
        environment: env,
      };

      const res = await fetch(apiUrl(`/api/tickets/report?user=${encodeURIComponent(userName)}`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) throw new Error(`Error ${res.status}`);

      setShowSuccess(true);
      setTimeout(() => {
        setShowSuccess(false);
        handleCloseTicket();
      }, 2500);
    } catch (err) {
      console.error("Error submitting ticket:", err);
      toast.error("Error al enviar el reporte. Intenta de nuevo.");
    } finally {
      setIsSubmitting(false);
    }
  }, [title, description, severity, urgency, pathname, screenshot, extraImage, user, handleCloseTicket]);

  /* ---- Guide handlers ---- */

  const handleOpenGuide = useCallback(() => {
    setIsExpanded(false);
    setShowGuide(true);
    setCurrentStep(0);
    setShowAiChat(false);
  }, []);

  /* ---- AI chat handler ---- */

  const sendAiMessage = useCallback(async () => {
    const text = aiInput.trim();
    if (!text || aiStreaming) return;

    const userMsg: AiMessage = { role: "user", content: text };
    const newMessages = [...aiMessages, userMsg];
    setAiMessages(newMessages);
    setAiInput("");
    setAiStreaming(true);

    const assistantMsg: AiMessage = { role: "assistant", content: "" };
    setAiMessages([...newMessages, assistantMsg]);

    const history = newMessages
      .slice(0, -1)
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content }));

    const params = new URLSearchParams({
      agent_id: "platform_guide",
      message: text,
      history: JSON.stringify(history),
    });

    try {
      const es = new EventSource(`/api/chat/stream?${params}`);
      eventSourceRef.current = es;

      es.addEventListener("token", (e) => {
        setAiMessages((prev) => {
          const updated = [...prev];
          const last = updated[updated.length - 1];
          if (last && last.role === "assistant") {
            updated[updated.length - 1] = { ...last, content: last.content + e.data };
          }
          return updated;
        });
      });

      es.addEventListener("done", () => {
        es.close();
        eventSourceRef.current = null;
        setAiStreaming(false);
      });

      es.onerror = () => {
        es.close();
        eventSourceRef.current = null;
        setAiMessages((prev) => {
          const updated = [...prev];
          const last = updated[updated.length - 1];
          if (last && last.role === "assistant" && !last.content) {
            updated[updated.length - 1] = {
              ...last,
              content: "No pude conectarme al asistente. Intenta de nuevo.",
            };
          }
          return updated;
        });
        setAiStreaming(false);
      };
    } catch {
      setAiStreaming(false);
    }
  }, [aiInput, aiStreaming, aiMessages]);

  const handleAiKeydown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendAiMessage();
    }
  };

  /* ---- Computed ---- */
  const anyModalOpen = showTicket || showGuide;

  /* ================================================================== */
  /*  RENDER                                                             */
  /* ================================================================== */

  return (
    <>
      {/* ============================================================ */}
      {/*  FAB Container                                                */}
      {/* ============================================================ */}
      <div id="fab-menu-container" className="fixed top-14 lg:top-20 right-4 sm:right-6 z-40 flex flex-col items-end gap-2">
        {/* Sub-buttons (animate up from main button) */}
        <AnimatePresence>
          {isExpanded && !anyModalOpen && (
            <>
              {/* Tutorial button */}
              <motion.button
                initial={{ opacity: 0, scale: 0.3, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.3, y: 20 }}
                transition={{ duration: 0.25, ease: "easeOut", delay: 0.06 }}
                onClick={handleOpenGuide}
                className="group relative w-14 h-14 rounded-full bg-gradient-to-br from-cyan-500 to-blue-600 text-white shadow-lg shadow-cyan-500/25 hover:shadow-cyan-500/50 hover:scale-110 transition-all duration-200 flex items-center justify-center border border-white/10"
                title="Tutorial de la plataforma"
              >
                <HelpCircle size={22} strokeWidth={2.2} />
                <span className="absolute right-full mr-3 px-2.5 py-1.5 bg-[#111B2E] border border-[#1C2B45] text-[10px] text-[#E1E7EF] rounded-lg whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none font-medium shadow-lg">
                  Tutorial
                </span>
              </motion.button>

              {/* Ticket button */}
              <motion.button
                initial={{ opacity: 0, scale: 0.3, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.3, y: 20 }}
                transition={{ duration: 0.25, ease: "easeOut" }}
                onClick={handleOpenTicket}
                disabled={isCapturing}
                className="group relative w-14 h-14 rounded-full bg-gradient-to-br from-rose-500 to-orange-500 text-white shadow-lg shadow-rose-500/25 hover:shadow-rose-500/50 hover:scale-110 transition-all duration-200 flex items-center justify-center border border-white/10"
                title="Reportar un fallo"
              >
                {isCapturing ? (
                  <Loader2 size={22} className="animate-spin" />
                ) : (
                  <Bug size={22} strokeWidth={2.2} />
                )}
                <span className="absolute right-full mr-3 px-2.5 py-1.5 bg-[#111B2E] border border-[#1C2B45] text-[10px] text-[#E1E7EF] rounded-lg whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none font-medium shadow-lg">
                  Reportar fallo
                </span>
              </motion.button>
            </>
          )}
        </AnimatePresence>

        {/* Main FAB button — hidden, triggered from Topbar help icon */}
        {false && (
          <motion.button
            onClick={() => setIsExpanded((prev) => !prev)}
            className="w-14 h-14 rounded-full bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 text-white shadow-xl shadow-purple-500/30 hover:shadow-purple-500/50 hover:scale-105 transition-all duration-200 flex items-center justify-center border border-white/15"
            whileTap={{ scale: 0.93 }}
            title="Menu de ayuda"
          >
            <AnimatePresence mode="wait" initial={false}>
              {isExpanded ? (
                <motion.div
                  key="close"
                  initial={{ opacity: 0, rotate: -90, scale: 0.5 }}
                  animate={{ opacity: 1, rotate: 0, scale: 1 }}
                  exit={{ opacity: 0, rotate: 90, scale: 0.5 }}
                  transition={{ duration: 0.2, ease: "easeInOut" }}
                >
                  <X size={24} strokeWidth={2.5} />
                </motion.div>
              ) : (
                <motion.div
                  key="open"
                  initial={{ opacity: 0, rotate: 90, scale: 0.5 }}
                  animate={{ opacity: 1, rotate: 0, scale: 1 }}
                  exit={{ opacity: 0, rotate: -90, scale: 0.5 }}
                  transition={{ duration: 0.2, ease: "easeInOut" }}
                >
                  <LifeBuoy size={26} strokeWidth={2.2} />
                </motion.div>
              )}
            </AnimatePresence>
          </motion.button>
        )}
      </div>

      {/* ============================================================ */}
      {/*  TICKET MODAL                                                  */}
      {/* ============================================================ */}
      <AnimatePresence>
        {showTicket && (
          <>
            {/* Backdrop */}
            <motion.div
              id="ticket-modal-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60]"
              onClick={handleCloseTicket}
            />

            {/* Modal */}
            <motion.div
              id="ticket-modal"
              initial={{ opacity: 0, y: 40, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 40, scale: 0.97 }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="fixed inset-x-3 bottom-3 top-auto sm:inset-auto sm:right-4 sm:bottom-4 sm:w-[460px] max-h-[85vh] z-[61] bg-[#0D1526] border border-[#1C2B45] rounded-2xl shadow-2xl shadow-black/50 flex flex-col overflow-hidden"
            >
              {/* Success State */}
              <AnimatePresence>
                {showSuccess && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    className="absolute inset-0 z-10 bg-[#0D1526] flex flex-col items-center justify-center gap-4 rounded-2xl"
                  >
                    <motion.div
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ delay: 0.1, type: "spring", damping: 12 }}
                    >
                      <CheckCircle2 size={56} className="text-emerald-400" />
                    </motion.div>
                    <p className="text-lg font-bold text-white">Reporte enviado</p>
                    <p className="text-sm text-[#7B8CA6] text-center px-8">
                      Gracias, el equipo revisara este caso.
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Header */}
              <div className="flex items-center justify-between px-4 sm:px-5 py-4 border-b border-[#1C2B45] flex-shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-rose-500 to-orange-500 flex items-center justify-center">
                    <Bug size={16} className="text-white" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Reportar Fallo</h3>
                    <p className="text-[10px] text-[#7B8CA6] truncate max-w-[180px] sm:max-w-none">{pathname}</p>
                  </div>
                </div>
                <button
                  onClick={handleCloseTicket}
                  className="p-1.5 rounded-lg hover:bg-white/5 transition text-[#7B8CA6] hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Form */}
              <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
                {/* Screenshot Preview */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#7B8CA6] flex items-center gap-1.5">
                      <Camera size={11} /> Captura automática
                    </label>
                    <button
                      type="button"
                      onClick={() => { void captureScreenshot(); }}
                      disabled={isCapturing}
                      className="text-[10px] font-bold text-cyan-400 hover:text-cyan-300 transition disabled:opacity-50 flex items-center gap-1"
                    >
                      {isCapturing ? <Loader2 size={10} className="animate-spin" /> : <Camera size={10} />}
                      {isCapturing ? "Capturando..." : "Recapturar"}
                    </button>
                  </div>
                  <div className="relative rounded-xl overflow-hidden border border-[#1C2B45] bg-black/30">
                    {isCapturing ? (
                      <div className="h-40 flex flex-col items-center justify-center gap-2 text-[#7B8CA6]">
                        <Loader2 size={20} className="animate-spin text-cyan-400" />
                        <span className="text-[10px] font-bold uppercase tracking-wider">Generando captura...</span>
                      </div>
                    ) : screenshot ? (
                      <>
                        <img
                          src={screenshot}
                          alt="Captura de pantalla actual"
                          className="w-full h-40 object-cover object-top"
                        />
                        <span className="absolute bottom-2 left-3 text-[9px] text-emerald-400 font-bold flex items-center gap-1 bg-[#0D1526]/85 px-2 py-1 rounded-md backdrop-blur-sm">
                          <CheckCircle2 size={10} /> Captura adjuntada ({Math.round(screenshot.length / 1024)}KB)
                        </span>
                      </>
                    ) : (
                      <div className="h-40 flex items-center justify-center text-[10px] text-[#7B8CA6] font-semibold">
                        No se pudo generar captura
                      </div>
                    )}
                  </div>
                </div>

                {/* Title */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-[#7B8CA6]">
                    Titulo del problema *
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ej: El grafico no carga en el dashboard"
                    maxLength={200}
                    className="w-full bg-[#111B2E] border border-[#1C2B45] rounded-xl px-3.5 py-2.5 text-sm text-[#E1E7EF] placeholder-[#7B8CA6]/40 outline-none focus:border-rose-500/40 transition"
                  />
                </div>

                {/* Description */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-[#7B8CA6]">
                    Descripcion detallada *
                  </label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe lo que viste, que estabas haciendo y que esperabas que pasara..."
                    rows={3}
                    className="w-full bg-[#111B2E] border border-[#1C2B45] rounded-xl px-3.5 py-2.5 text-sm text-[#E1E7EF] placeholder-[#7B8CA6]/40 outline-none focus:border-rose-500/40 transition resize-none"
                  />
                </div>

                {/* Severity & Urgency */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#7B8CA6] flex items-center gap-1">
                      <AlertTriangle size={10} /> Severidad
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {SEVERITY_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setSeverity(opt.value)}
                          className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border transition-all ${
                            severity === opt.value
                              ? `${opt.bg} ${opt.color}`
                              : "border-[#1C2B45] text-[#7B8CA6] hover:border-[#2C3B55]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#7B8CA6] flex items-center gap-1">
                      <ChevronDown size={10} /> Urgencia
                    </label>
                    <div className="grid grid-cols-1 gap-1.5">
                      {URGENCY_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setUrgency(opt.value)}
                          className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border transition-all ${
                            urgency === opt.value
                              ? `${opt.bg} ${opt.color}`
                              : "border-[#1C2B45] text-[#7B8CA6] hover:border-[#2C3B55]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Extra Image */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-[#7B8CA6]">
                    Imagen adicional (opcional)
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleExtraImage}
                    className="hidden"
                  />
                  {extraImage ? (
                    <div className="relative rounded-xl overflow-hidden border border-[#1C2B45]">
                      <img src={extraImage} alt="Imagen adicional" className="w-full h-20 object-cover opacity-80" />
                      <button
                        onClick={() => setExtraImage("")}
                        className="absolute top-1 right-1 p-1 rounded-md bg-black/60 text-white hover:bg-red-500/80 transition"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-[#1C2B45] text-[11px] text-[#7B8CA6] hover:border-[#2C3B55] hover:text-[#B0BDD0] transition"
                    >
                      <ImagePlus size={14} />
                      Adjuntar imagen
                    </button>
                  )}
                </div>
              </div>

              {/* Footer */}
              <div className="px-4 sm:px-5 py-3 border-t border-[#1C2B45] bg-[#080E1A]/50 flex-shrink-0">
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleCloseTicket}
                    className="flex-1 px-4 py-2.5 rounded-xl text-xs font-bold text-[#7B8CA6] hover:text-white hover:bg-white/5 transition border border-[#1C2B45]"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={handleSubmitTicket}
                    disabled={isSubmitting || !title.trim() || !description.trim()}
                    className="flex-[2] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-rose-500 to-orange-500 text-white hover:shadow-lg hover:shadow-rose-500/20 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        Enviando...
                      </>
                    ) : (
                      <>
                        <Send size={14} />
                        Enviar reporte
                      </>
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ============================================================ */}
      {/*  GUIDE POPUP                                                   */}
      {/* ============================================================ */}
      <AnimatePresence>
        {showGuide && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[60]"
              onClick={() => setShowGuide(false)}
            />

            {/* Popup */}
            <motion.div
              initial={{ opacity: 0, y: 30, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 30, scale: 0.97 }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="fixed inset-x-3 bottom-3 top-auto sm:inset-auto sm:bottom-4 sm:right-4 sm:w-[400px] max-h-[80vh] z-[61] bg-[#0D1526] border border-[#1C2B45] rounded-2xl shadow-2xl shadow-black/40 flex flex-col overflow-hidden"
            >
              {/* Header */}
              <div className="flex items-center justify-between px-4 sm:px-5 py-4 border-b border-[#1C2B45] flex-shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center">
                    <HelpCircle size={18} className="text-white" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Guia de la Plataforma</h3>
                    <p className="text-[10px] text-[#7B8CA6]">
                      {showAiChat ? "Preguntale a la IA" : `Paso ${currentStep + 1} de ${guideSteps.length}`}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowGuide(false)}
                  className="p-1.5 rounded-lg hover:bg-white/5 transition text-[#7B8CA6] hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Guide Steps View */}
              {!showAiChat && (
                <>
                  {/* Progress bar */}
                  <div className="px-4 sm:px-5 pt-3">
                    <div className="flex gap-1">
                      {guideSteps.map((_, i) => (
                        <button
                          key={i}
                          onClick={() => setCurrentStep(i)}
                          className={`h-1 rounded-full flex-1 transition-all duration-300 ${
                            i === currentStep
                              ? "bg-cyan-400"
                              : i < currentStep
                              ? "bg-cyan-400/40"
                              : "bg-[#1C2B45]"
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Content */}
                  <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4">
                    <div className="flex items-center gap-3 mb-4">
                      <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${step.color} flex items-center justify-center shadow-lg`}>
                        <StepIcon size={20} className="text-white" />
                      </div>
                      <h4 className="text-base font-bold text-white">{step.title}</h4>
                    </div>

                    <div className="space-y-2.5">
                      {step.steps.map((text, i) => (
                        <div key={i} className="flex items-start gap-3 group">
                          <div className={`w-6 h-6 rounded-full bg-gradient-to-br ${step.color} flex items-center justify-center flex-shrink-0 mt-0.5`}>
                            <span className="text-[10px] font-bold text-white">{i + 1}</span>
                          </div>
                          <p className="text-[13px] text-[#B0BDD0] leading-relaxed">{text}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Navigation */}
                  <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-t border-[#1C2B45] bg-[#080E1A]/50">
                    <button
                      onClick={() => setCurrentStep(Math.max(0, currentStep - 1))}
                      disabled={currentStep === 0}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#7B8CA6] hover:text-white hover:bg-white/5 transition disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <ChevronLeft size={14} />
                      Anterior
                    </button>

                    <span className="text-[10px] text-[#7B8CA6] font-medium">
                      {currentStep + 1} / {guideSteps.length}
                    </span>

                    {currentStep < guideSteps.length - 1 ? (
                      <button
                        onClick={() => setCurrentStep(currentStep + 1)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-cyan-400 hover:bg-cyan-400/10 transition"
                      >
                        Siguiente
                        <ChevronRight size={14} />
                      </button>
                    ) : (
                      <button
                        onClick={() => setShowGuide(false)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-400 hover:bg-emerald-400/10 transition"
                      >
                        Entendido!
                      </button>
                    )}
                  </div>

                  {/* Ask AI Button */}
                  <div className="px-4 sm:px-5 py-3 border-t border-[#1C2B45]">
                    <button
                      onClick={() => setShowAiChat(true)}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500/10 to-blue-600/10 border border-cyan-500/20 text-cyan-400 hover:from-cyan-500/20 hover:to-blue-600/20 hover:border-cyan-500/30 transition-all text-xs font-semibold"
                    >
                      <Sparkles size={14} />
                      Tienes una pregunta mas especifica? Preguntale a la IA
                    </button>
                  </div>
                </>
              )}

              {/* AI Chat View */}
              {showAiChat && (
                <>
                  {/* Back button */}
                  <div className="px-4 pt-3">
                    <button
                      onClick={() => setShowAiChat(false)}
                      className="flex items-center gap-1.5 text-[11px] text-[#7B8CA6] hover:text-white transition font-medium"
                    >
                      <ChevronLeft size={12} />
                      Volver a la guia
                    </button>
                  </div>

                  {/* Chat messages */}
                  <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-[200px] max-h-[350px]">
                    {aiMessages.length === 0 && (
                      <div className="flex flex-col items-center justify-center h-full py-8 text-center">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500/20 to-blue-600/20 border border-cyan-500/20 flex items-center justify-center mb-3">
                          <Sparkles size={18} className="text-cyan-400" />
                        </div>
                        <p className="text-xs text-[#7B8CA6] max-w-[240px]">
                          Preguntame cualquier cosa sobre la plataforma. Te ayudo paso a paso.
                        </p>
                      </div>
                    )}

                    {aiMessages.map((msg, i) => (
                      <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-[12px] leading-relaxed ${
                            msg.role === "user"
                              ? "bg-[#1F3F78]/30 border border-[#1F3F78]/30 text-[#E1E7EF] rounded-br-sm"
                              : "bg-[#111B2E] border border-[#1C2B45] text-[#B0BDD0] rounded-bl-sm"
                          }`}
                        >
                          {msg.content ? (
                            msg.role === "assistant" ? (
                              <div className="chat-prose chat-message-content">
                                <MarkdownRenderer>{msg.content}</MarkdownRenderer>
                              </div>
                            ) : (
                              msg.content
                            )
                          ) : (
                            <span className="flex items-center gap-1.5 text-[#7B8CA6]">
                              <span className="inline-block w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                              <span className="inline-block w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse [animation-delay:0.2s]" />
                              <span className="inline-block w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse [animation-delay:0.4s]" />
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                    <div ref={chatEndRef} />
                  </div>

                  {/* Chat input */}
                  <div className="px-4 py-3 border-t border-[#1C2B45] bg-[#080E1A]/50">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={aiInput}
                        onChange={(e) => setAiInput(e.target.value)}
                        onKeyDown={handleAiKeydown}
                        disabled={aiStreaming}
                        placeholder="Escribe tu pregunta..."
                        className="flex-1 bg-[#111B2E] border border-[#1C2B45] rounded-xl px-3.5 py-2.5 text-xs text-[#E1E7EF] placeholder-[#7B8CA6]/50 outline-none focus:border-cyan-500/40 transition disabled:opacity-40"
                      />
                      <button
                        onClick={sendAiMessage}
                        disabled={aiStreaming || !aiInput.trim()}
                        className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center text-white disabled:opacity-30 hover:shadow-lg hover:shadow-cyan-500/20 transition-all flex-shrink-0"
                      >
                        <Send size={14} />
                      </button>
                    </div>
                    <p className="text-[9px] text-[#7B8CA6]/40 text-center mt-1.5">
                      Respuestas generadas por IA
                    </p>
                  </div>
                </>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
