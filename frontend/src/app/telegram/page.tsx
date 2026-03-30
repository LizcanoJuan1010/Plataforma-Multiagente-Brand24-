"use client";

import { useEffect, useState, useCallback } from "react";
import { PageTransition } from "@/components/motion/PageTransition";
import { AnimatedCard } from "@/components/motion/AnimatedCard";
import {
  Send, Bot, Users, Settings, RefreshCw, Trash2,
  CheckCircle, XCircle, MessageSquare, Shield,
  Wifi, WifiOff, Bell, BellOff, ChevronDown,
} from "lucide-react";

interface TelegramSubscriber {
  id: string;
  chat_id: number;
  chat_type: string;
  username: string;
  first_name: string;
  active: boolean;
  severity_threshold: number;
  categories: string[];
  receive_briefs: boolean;
  created_at: string;
  updated_at: string;
}

interface BotInfo {
  ok?: boolean;
  id?: number;
  username?: string;
  first_name?: string;
  status?: string;
  reason?: string;
}

interface WebhookInfo {
  ok?: boolean;
  url?: string;
  has_custom_certificate?: boolean;
  pending_update_count?: number;
  status?: string;
}

const BACKEND = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const SEVERITY_LABELS: Record<number, string> = {
  1: "Todo",
  2: "Bajo+",
  3: "Medio+",
  4: "Alto+",
  5: "Solo critico",
};

const SEVERITY_COLORS: Record<number, string> = {
  1: "bg-green-500/20 text-green-400",
  2: "bg-blue-500/20 text-blue-400",
  3: "bg-yellow-500/20 text-yellow-400",
  4: "bg-orange-500/20 text-orange-400",
  5: "bg-red-500/20 text-red-400",
};

const CATEGORIES = ["crisis", "legal", "fiscal", "monitor", "briefing", "general"];

export default function TelegramPage() {
  const [botInfo, setBotInfo] = useState<BotInfo | null>(null);
  const [webhookInfo, setWebhookInfo] = useState<WebhookInfo | null>(null);
  const [subscribers, setSubscribers] = useState<TelegramSubscriber[]>([]);
  const [loading, setLoading] = useState(true);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [testChatId, setTestChatId] = useState("");
  const [testMessage, setTestMessage] = useState("");
  const [testResult, setTestResult] = useState<string | null>(null);
  const [editingSub, setEditingSub] = useState<string | null>(null);
  const [addChatId, setAddChatId] = useState("");
  const [addName, setAddName] = useState("");

  const fetchData = useCallback(async () => {
    try {
      const [botRes, subsRes] = await Promise.all([
        fetch(`${BACKEND}/api/telegram/bot-info`),
        fetch(`${BACKEND}/api/telegram/subscribers`),
      ]);
      if (botRes.ok) {
        const data = await botRes.json();
        setBotInfo(data.bot);
        setWebhookInfo(data.webhook);
        if (data.webhook?.url) setWebhookUrl(data.webhook.url);
      }
      if (subsRes.ok) {
        setSubscribers(await subsRes.json());
      }
    } catch (e) {
      console.error("Error fetching telegram data:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const setupWebhook = async () => {
    if (!webhookUrl) return;
    const res = await fetch(`${BACKEND}/api/telegram/setup-webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: webhookUrl }),
    });
    const data = await res.json();
    if (data.ok) {
      setTestResult("Webhook configurado correctamente");
      fetchData();
    } else {
      setTestResult(`Error: ${data.reason || "desconocido"}`);
    }
  };

  const removeWebhook = async () => {
    const res = await fetch(`${BACKEND}/api/telegram/webhook`, { method: "DELETE" });
    const data = await res.json();
    if (data.ok) {
      setTestResult("Webhook eliminado");
      setWebhookUrl("");
      fetchData();
    }
  };

  const sendTest = async () => {
    if (!testChatId) return;
    setTestResult(null);
    const res = await fetch(`${BACKEND}/api/telegram/test`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: testChatId, message: testMessage || "Prueba Condor AI" }),
    });
    const data = await res.json();
    setTestResult(data.ok ? "Mensaje enviado" : `Error: ${data.reason || data.status}`);
  };

  const addSubscriber = async () => {
    if (!addChatId) return;
    const res = await fetch(`${BACKEND}/api/telegram/subscribers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: addChatId, first_name: addName }),
    });
    if (res.ok) {
      setAddChatId("");
      setAddName("");
      fetchData();
    }
  };

  const toggleSub = async (sub: TelegramSubscriber) => {
    await fetch(`${BACKEND}/api/telegram/subscribers/${sub.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !sub.active }),
    });
    fetchData();
  };

  const deleteSub = async (id: string) => {
    await fetch(`${BACKEND}/api/telegram/subscribers/${id}`, { method: "DELETE" });
    fetchData();
  };

  const updateSubPrefs = async (sub: TelegramSubscriber, updates: Record<string, unknown>) => {
    await fetch(`${BACKEND}/api/telegram/subscribers/${sub.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    setEditingSub(null);
    fetchData();
  };

  const botConnected = botInfo?.ok === true;
  const webhookActive = webhookInfo?.ok === true && !!webhookInfo?.url;

  if (loading) {
    return (
      <PageTransition>
        <div className="p-6 flex items-center justify-center min-h-[60vh]">
          <RefreshCw className="w-8 h-8 animate-spin text-cyan-400" />
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition>
      <div className="p-6 max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-[var(--campaign-text)]">
              Telegram Bot
            </h1>
            <p className="text-sm text-[var(--campaign-text-sec)] mt-1">
              Gestion del bot de Telegram para alertas y briefings
            </p>
          </div>
          <button
            onClick={fetchData}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500/10 text-cyan-400 hover:bg-cyan-500/20 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            Actualizar
          </button>
        </div>

        {/* Status Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <AnimatedCard index={0}>
            <div className="rounded-2xl border border-white/10 dark:bg-[#162036] bg-white p-5">
              <div className="flex items-center gap-3 mb-3">
                {botConnected ? (
                  <Wifi className="w-5 h-5 text-green-400" />
                ) : (
                  <WifiOff className="w-5 h-5 text-red-400" />
                )}
                <span className="text-sm font-medium text-[var(--campaign-text-sec)]">
                  Bot
                </span>
              </div>
              <p className="text-lg font-bold text-[var(--campaign-text)]">
                {botConnected ? `@${botInfo?.username}` : "Desconectado"}
              </p>
              <p className="text-xs text-[var(--campaign-text-sec)] mt-1">
                {botConnected ? botInfo?.first_name : "Token no configurado"}
              </p>
            </div>
          </AnimatedCard>

          <AnimatedCard index={1}>
            <div className="rounded-2xl border border-white/10 dark:bg-[#162036] bg-white p-5">
              <div className="flex items-center gap-3 mb-3">
                {webhookActive ? (
                  <CheckCircle className="w-5 h-5 text-green-400" />
                ) : (
                  <XCircle className="w-5 h-5 text-yellow-400" />
                )}
                <span className="text-sm font-medium text-[var(--campaign-text-sec)]">
                  Webhook
                </span>
              </div>
              <p className="text-lg font-bold text-[var(--campaign-text)]">
                {webhookActive ? "Activo" : "Inactivo"}
              </p>
              <p className="text-xs text-[var(--campaign-text-sec)] mt-1">
                {webhookInfo?.pending_update_count ?? 0} updates pendientes
              </p>
            </div>
          </AnimatedCard>

          <AnimatedCard index={2}>
            <div className="rounded-2xl border border-white/10 dark:bg-[#162036] bg-white p-5">
              <div className="flex items-center gap-3 mb-3">
                <Users className="w-5 h-5 text-cyan-400" />
                <span className="text-sm font-medium text-[var(--campaign-text-sec)]">
                  Suscriptores
                </span>
              </div>
              <p className="text-lg font-bold text-[var(--campaign-text)]">
                {subscribers.filter((s) => s.active).length}
              </p>
              <p className="text-xs text-[var(--campaign-text-sec)] mt-1">
                {subscribers.length} totales
              </p>
            </div>
          </AnimatedCard>

          <AnimatedCard index={3}>
            <div className="rounded-2xl border border-white/10 dark:bg-[#162036] bg-white p-5">
              <div className="flex items-center gap-3 mb-3">
                <Bell className="w-5 h-5 text-purple-400" />
                <span className="text-sm font-medium text-[var(--campaign-text-sec)]">
                  Reciben Briefs
                </span>
              </div>
              <p className="text-lg font-bold text-[var(--campaign-text)]">
                {subscribers.filter((s) => s.active && s.receive_briefs).length}
              </p>
              <p className="text-xs text-[var(--campaign-text-sec)] mt-1">
                suscriptores de briefings
              </p>
            </div>
          </AnimatedCard>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: Webhook + Test */}
          <div className="space-y-6">
            {/* Webhook Config */}
            <AnimatedCard index={4}>
              <div className="rounded-2xl border border-white/10 dark:bg-[#162036] bg-white p-5">
                <h3 className="text-sm font-semibold text-[var(--campaign-text)] mb-4 flex items-center gap-2">
                  <Settings className="w-4 h-4 text-cyan-400" />
                  Configuracion Webhook
                </h3>
                <div className="space-y-3">
                  <input
                    type="text"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://tu-dominio.com/api/telegram/webhook"
                    className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-[var(--campaign-text)] placeholder:text-[var(--campaign-text-sec)]/50 focus:outline-none focus:border-cyan-500/50"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={setupWebhook}
                      className="flex-1 px-3 py-2 rounded-lg bg-cyan-500/20 text-cyan-400 text-sm hover:bg-cyan-500/30 transition-colors"
                    >
                      Configurar
                    </button>
                    <button
                      onClick={removeWebhook}
                      className="px-3 py-2 rounded-lg bg-red-500/10 text-red-400 text-sm hover:bg-red-500/20 transition-colors"
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
              </div>
            </AnimatedCard>

            {/* Test Message */}
            <AnimatedCard index={5}>
              <div className="rounded-2xl border border-white/10 dark:bg-[#162036] bg-white p-5">
                <h3 className="text-sm font-semibold text-[var(--campaign-text)] mb-4 flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-purple-400" />
                  Enviar Prueba
                </h3>
                <div className="space-y-3">
                  <input
                    type="text"
                    value={testChatId}
                    onChange={(e) => setTestChatId(e.target.value)}
                    placeholder="Chat ID"
                    className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-[var(--campaign-text)] placeholder:text-[var(--campaign-text-sec)]/50 focus:outline-none focus:border-cyan-500/50"
                  />
                  <input
                    type="text"
                    value={testMessage}
                    onChange={(e) => setTestMessage(e.target.value)}
                    placeholder="Mensaje (opcional)"
                    className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-[var(--campaign-text)] placeholder:text-[var(--campaign-text-sec)]/50 focus:outline-none focus:border-cyan-500/50"
                  />
                  <button
                    onClick={sendTest}
                    className="w-full px-3 py-2 rounded-lg bg-purple-500/20 text-purple-400 text-sm hover:bg-purple-500/30 transition-colors flex items-center justify-center gap-2"
                  >
                    <Send className="w-4 h-4" />
                    Enviar
                  </button>
                  {testResult && (
                    <p className={`text-xs px-3 py-2 rounded-lg ${testResult.startsWith("Error") ? "bg-red-500/10 text-red-400" : "bg-green-500/10 text-green-400"}`}>
                      {testResult}
                    </p>
                  )}
                </div>
              </div>
            </AnimatedCard>

            {/* Add Subscriber */}
            <AnimatedCard index={6}>
              <div className="rounded-2xl border border-white/10 dark:bg-[#162036] bg-white p-5">
                <h3 className="text-sm font-semibold text-[var(--campaign-text)] mb-4 flex items-center gap-2">
                  <Users className="w-4 h-4 text-green-400" />
                  Agregar Suscriptor
                </h3>
                <div className="space-y-3">
                  <input
                    type="text"
                    value={addChatId}
                    onChange={(e) => setAddChatId(e.target.value)}
                    placeholder="Chat ID"
                    className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-[var(--campaign-text)] placeholder:text-[var(--campaign-text-sec)]/50 focus:outline-none focus:border-cyan-500/50"
                  />
                  <input
                    type="text"
                    value={addName}
                    onChange={(e) => setAddName(e.target.value)}
                    placeholder="Nombre (opcional)"
                    className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-[var(--campaign-text)] placeholder:text-[var(--campaign-text-sec)]/50 focus:outline-none focus:border-cyan-500/50"
                  />
                  <button
                    onClick={addSubscriber}
                    className="w-full px-3 py-2 rounded-lg bg-green-500/20 text-green-400 text-sm hover:bg-green-500/30 transition-colors"
                  >
                    Agregar
                  </button>
                </div>
              </div>
            </AnimatedCard>
          </div>

          {/* Right: Subscribers Table */}
          <div className="lg:col-span-2">
            <AnimatedCard index={7}>
              <div className="rounded-2xl border border-white/10 dark:bg-[#162036] bg-white p-5">
                <h3 className="text-sm font-semibold text-[var(--campaign-text)] mb-4 flex items-center gap-2">
                  <Users className="w-4 h-4 text-cyan-400" />
                  Suscriptores ({subscribers.length})
                </h3>

                {subscribers.length === 0 ? (
                  <div className="text-center py-12 text-[var(--campaign-text-sec)]">
                    <Bot className="w-12 h-12 mx-auto mb-3 opacity-30" />
                    <p className="text-sm">No hay suscriptores aun</p>
                    <p className="text-xs mt-1 opacity-70">
                      Los usuarios pueden suscribirse enviando /start al bot
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {subscribers.map((sub) => (
                      <div
                        key={sub.id}
                        className={`rounded-xl border p-4 transition-all ${
                          sub.active
                            ? "border-white/10 bg-white/5"
                            : "border-white/5 bg-white/2 opacity-60"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className={`w-2 h-2 rounded-full ${sub.active ? "bg-green-400" : "bg-gray-500"}`} />
                            <div>
                              <p className="text-sm font-medium text-[var(--campaign-text)]">
                                {sub.first_name || "Sin nombre"}
                                {sub.username && (
                                  <span className="text-[var(--campaign-text-sec)] ml-2">
                                    @{sub.username}
                                  </span>
                                )}
                              </p>
                              <p className="text-xs text-[var(--campaign-text-sec)]">
                                {sub.chat_type} | ID: {sub.chat_id}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className={`px-2 py-0.5 rounded-full text-xs ${SEVERITY_COLORS[sub.severity_threshold] || "bg-gray-500/20 text-gray-400"}`}>
                              {SEVERITY_LABELS[sub.severity_threshold] || `${sub.severity_threshold}/5`}
                            </span>
                            {sub.receive_briefs ? (
                              <span title="Recibe briefs"><Bell className="w-4 h-4 text-purple-400" /></span>
                            ) : (
                              <span title="No recibe briefs"><BellOff className="w-4 h-4 text-gray-500" /></span>
                            )}
                            <button
                              onClick={() => setEditingSub(editingSub === sub.id ? null : sub.id)}
                              className="p-1.5 rounded-lg hover:bg-white/10 transition-colors"
                              title="Configurar"
                            >
                              <ChevronDown className={`w-4 h-4 text-[var(--campaign-text-sec)] transition-transform ${editingSub === sub.id ? "rotate-180" : ""}`} />
                            </button>
                            <button
                              onClick={() => toggleSub(sub)}
                              className="p-1.5 rounded-lg hover:bg-white/10 transition-colors"
                              title={sub.active ? "Desactivar" : "Activar"}
                            >
                              {sub.active ? (
                                <CheckCircle className="w-4 h-4 text-green-400" />
                              ) : (
                                <XCircle className="w-4 h-4 text-gray-500" />
                              )}
                            </button>
                            <button
                              onClick={() => deleteSub(sub.id)}
                              className="p-1.5 rounded-lg hover:bg-red-500/10 transition-colors"
                              title="Eliminar"
                            >
                              <Trash2 className="w-4 h-4 text-red-400" />
                            </button>
                          </div>
                        </div>

                        {/* Expandable preferences */}
                        {editingSub === sub.id && (
                          <div className="mt-4 pt-4 border-t border-white/10 space-y-4">
                            {/* Severity */}
                            <div>
                              <label className="text-xs text-[var(--campaign-text-sec)] block mb-2">
                                Umbral de severidad
                              </label>
                              <div className="flex gap-2">
                                {[1, 2, 3, 4, 5].map((level) => (
                                  <button
                                    key={level}
                                    onClick={() => updateSubPrefs(sub, { severity_threshold: level })}
                                    className={`flex-1 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                      sub.severity_threshold === level
                                        ? SEVERITY_COLORS[level]
                                        : "bg-white/5 text-[var(--campaign-text-sec)] hover:bg-white/10"
                                    }`}
                                  >
                                    {level}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Categories */}
                            <div>
                              <label className="text-xs text-[var(--campaign-text-sec)] block mb-2">
                                Categorias (vacio = todas)
                              </label>
                              <div className="flex flex-wrap gap-2">
                                {CATEGORIES.map((cat) => (
                                  <button
                                    key={cat}
                                    onClick={() => {
                                      const cats = sub.categories || [];
                                      const newCats = cats.includes(cat)
                                        ? cats.filter((c) => c !== cat)
                                        : [...cats, cat];
                                      updateSubPrefs(sub, { categories: newCats });
                                    }}
                                    className={`px-2.5 py-1 rounded-lg text-xs transition-colors ${
                                      (sub.categories || []).includes(cat)
                                        ? "bg-cyan-500/20 text-cyan-400"
                                        : "bg-white/5 text-[var(--campaign-text-sec)] hover:bg-white/10"
                                    }`}
                                  >
                                    {cat}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Briefs toggle */}
                            <div className="flex items-center justify-between">
                              <span className="text-xs text-[var(--campaign-text-sec)]">
                                Recibir briefings diarios
                              </span>
                              <button
                                onClick={() => updateSubPrefs(sub, { receive_briefs: !sub.receive_briefs })}
                                className={`px-3 py-1 rounded-lg text-xs transition-colors ${
                                  sub.receive_briefs
                                    ? "bg-purple-500/20 text-purple-400"
                                    : "bg-white/5 text-[var(--campaign-text-sec)]"
                                }`}
                              >
                                {sub.receive_briefs ? "Activado" : "Desactivado"}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </AnimatedCard>
          </div>
        </div>
      </div>
    </PageTransition>
  );
}
