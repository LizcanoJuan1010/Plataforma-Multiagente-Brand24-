"use client";

import { useState } from "react";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { BottomNav } from "./BottomNav";

export function MainLayout({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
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
      <Sidebar isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} collapsed={sidebarCollapsed} />
      <div className={`flex flex-col flex-1 min-h-screen relative w-full overflow-hidden transition-all duration-300 ${sidebarCollapsed ? "lg:ml-0" : "lg:ml-64"}`}>
        <Topbar onMenuToggle={() => setIsSidebarOpen(true)} sidebarCollapsed={sidebarCollapsed} onSidebarToggle={() => setSidebarCollapsed(!sidebarCollapsed)} />
        <main className="flex-1 p-4 md:p-8 overflow-y-auto pb-28 lg:pb-8">
          <div className="max-w-7xl mx-auto">
            {children}
          </div>
        </main>
      </div>

      {/* Bottom Navigation - Mobile only */}
      <BottomNav />
    </div>
  );
}
