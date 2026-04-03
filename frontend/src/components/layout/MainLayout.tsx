"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { MarkdownRenderer } from "../paloma-os/MarkdownRenderer";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import {
  Menu,
  HelpCircle,
  X,
  LayoutDashboard,
  Map,
  Users,
  MessageSquare,
  Bot,
  MessageCircle,
  ShieldAlert,
  ChevronRight,
  ChevronLeft,
  Send,
  Sparkles,
} from "lucide-react";

const guideSteps = [
  {
    icon: LayoutDashboard,
    title: "Dashboard Principal",
    color: "from-blue-500 to-blue-600",
    steps: [
      "Visualiza metricas clave de la campana en tiempo real",
      "Monitorea el sentimiento en redes sociales y medios",
      "Revisa graficos de tendencia y comparativos",
      "Accede a alertas y notificaciones importantes",
    ],
  },
  {
    icon: Map,
    title: "Analisis Territorial",
    color: "from-emerald-500 to-emerald-600",
    steps: [
      "Explora el mapa interactivo con datos por region",
      "Filtra por departamento, municipio o zona",
      "Analiza indicadores demograficos y electorales",
      "Identifica zonas de oportunidad y riesgo",
    ],
  },
  {
    icon: Users,
    title: "Directorio Politico",
    color: "from-purple-500 to-purple-600",
    steps: [
      "Consulta el directorio de actores politicos clave",
      "Busca por nombre, partido o region",
      "Revisa perfiles detallados con historial",
      "Analiza relaciones y alianzas politicas",
    ],
  },
  {
    icon: MessageSquare,
    title: "Comentarios",
    color: "from-amber-500 to-amber-600",
    steps: [
      "Monitorea comentarios de redes sociales en tiempo real",
      "Filtra por plataforma, sentimiento o tema",
      "Identifica tendencias en la conversacion publica",
      "Usa IA para analizar el tono y contexto",
    ],
  },
  {
    icon: Bot,
    title: "Agentes IA",
    color: "from-cyan-500 to-cyan-600",
    steps: [
      "Selecciona un agente especializado por division",
      "Chatea con agentes que tienen herramientas avanzadas",
      "Genera reportes, analisis y estrategias con IA",
      "Guarda memorias y conversaciones para referencia",
    ],
  },
  {
    icon: MessageCircle,
    title: "WhatsApp",
    color: "from-green-500 to-green-600",
    steps: [
      "Gestiona la comunicacion via WhatsApp",
      "Configura alertas y notificaciones automaticas",
      "Monitorea mensajes entrantes y salientes",
      "Administra el chatbot y respuestas automaticas",
    ],
  },
  {
    icon: ShieldAlert,
    title: "Seguridad y Accesos",
    color: "from-red-500 to-red-600",
    steps: [
      "Administra usuarios y roles de la plataforma",
      "Configura permisos de acceso por seccion",
      "Revisa el registro de actividad del sistema",
      "Solo disponible para Jefe de Campana",
    ],
  },
];

interface AiMessage {
  role: "user" | "assistant";
  content: string;
}

export function MainLayout({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [showTooltip, setShowTooltip] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);

  // AI chat state
  const [showAiChat, setShowAiChat] = useState(false);
  const [aiMessages, setAiMessages] = useState<AiMessage[]>([]);
  const [aiInput, setAiInput] = useState("");
  const [aiStreaming, setAiStreaming] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  const step = guideSteps[currentStep];
  const StepIcon = step.icon;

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

  const sendAiMessage = useCallback(async () => {
    const text = aiInput.trim();
    if (!text || aiStreaming) return;

    const userMsg: AiMessage = { role: "user", content: text };
    const newMessages = [...aiMessages, userMsg];
    setAiMessages(newMessages);
    setAiInput("");
    setAiStreaming(true);

    // Add empty assistant message for streaming
    const assistantMsg: AiMessage = { role: "assistant", content: "" };
    setAiMessages([...newMessages, assistantMsg]);

    const history = newMessages.slice(0, -1).slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    }));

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
            updated[updated.length - 1] = {
              ...last,
              content: last.content + e.data,
            };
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

  return (
    <div className="min-h-screen bg-campaign-bg dark:bg-background flex font-sans relative">
      <Sidebar isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} />
      <div className="flex flex-col flex-1 min-h-screen relative w-full overflow-hidden transition-all duration-300 lg:ml-64">
        <header className="lg:hidden p-4 bg-[#0a1228] text-white flex items-center justify-between sticky top-0 z-30 shadow-md">
          <button onClick={() => setIsSidebarOpen(true)} className="p-2 hover:bg-white/10 rounded-lg">
            <Menu size={24} />
          </button>
          <h2 className="font-black text-sm tracking-tighter uppercase">Admin / Analytics Room <span className="text-campaign-yellow">PV</span></h2>
          <div className="w-10"></div>
        </header>
        <Topbar />
        <main className="flex-1 p-4 md:p-8 overflow-y-auto">
          <div className="max-w-7xl mx-auto">
            {children}
          </div>
        </main>
      </div>

      {/* Floating Help Button */}
      <button
        onClick={() => { setShowGuide(true); setCurrentStep(0); }}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        className="fixed bottom-6 right-6 z-40 w-14 h-14 rounded-full bg-gradient-to-br from-cyan-500 to-blue-600 text-white shadow-lg shadow-cyan-500/30 hover:shadow-cyan-500/50 hover:scale-110 transition-all duration-200 flex items-center justify-center"
        title="Necesitas ayuda?"
      >
        <HelpCircle size={28} strokeWidth={2} />
        {showTooltip && !showGuide && (
          <span className="absolute bottom-full right-0 mb-2 px-3 py-1.5 bg-[#111B2E] border border-[#1C2B45] text-xs text-[#E1E7EF] rounded-lg whitespace-nowrap pointer-events-none">
            Necesitas ayuda? Haz clic aqui
          </span>
        )}
      </button>

      {/* Guide Popup */}
      {showGuide && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 transition-opacity"
            onClick={() => setShowGuide(false)}
          />

          {/* Popup */}
          <div className="fixed bottom-24 right-6 z-50 w-[380px] max-h-[600px] bg-[#0D1526] border border-[#1C2B45] rounded-2xl shadow-2xl shadow-black/40 flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#1C2B45]">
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
                <div className="px-5 pt-3">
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
                <div className="flex-1 overflow-y-auto px-5 py-4">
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
                <div className="flex items-center justify-between px-5 py-3 border-t border-[#1C2B45] bg-[#080E1A]/50">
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
                <div className="px-5 py-3 border-t border-[#1C2B45]">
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
          </div>
        </>
      )}
    </div>
  );
}
