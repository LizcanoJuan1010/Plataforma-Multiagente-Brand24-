"use client";

import { useEffect, useState, useCallback } from "react";
import { PageTransition } from "@/components/motion/PageTransition";
import { AnimatedCard } from "@/components/motion/AnimatedCard";
import {
  Mail, Plus, Trash2, ToggleLeft, ToggleRight,
  ArrowLeft, UserPlus, CheckCircle, XCircle, Info,
  Shield, Clock, Send, Sparkles, Users, MessageSquare,
} from "lucide-react";
import Link from "next/link";

interface Subscriber {
  id: string;
  email: string;
  name: string;
  active: boolean;
  created_at?: string;
}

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
  created_at?: string;
}

const BACKEND = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

export default function BriefsConfigPage() {
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [tgSubscribers, setTgSubscribers] = useState<TelegramSubscriber[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  // Telegram add form
  const [tgChatId, setTgChatId] = useState("");
  const [tgName, setTgName] = useState("");
  const [tgAdding, setTgAdding] = useState(false);
  const [tgJustAdded, setTgJustAdded] = useState<string | null>(null);
  const [tgRemovingId, setTgRemovingId] = useState<string | null>(null);

  const fetchSubscribers = useCallback(async () => {
    try {
      const [emailRes, tgRes] = await Promise.all([
        fetch(`${BACKEND}/api/brief-subscribers`),
        fetch(`${BACKEND}/api/telegram/subscribers`),
      ]);
      if (emailRes.ok) setSubscribers(await emailRes.json());
      if (tgRes.ok) {
        const allTg: TelegramSubscriber[] = await tgRes.json();
        setTgSubscribers(allTg.filter((s) => s.receive_briefs));
      }
    } catch (e) {
      console.error("Error fetching subscribers:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSubscribers();
  }, [fetchSubscribers]);

  // ── Email handlers ──

  const addSubscriber = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setAdding(true);
    try {
      const res = await fetch(`${BACKEND}/api/brief-subscribers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), name: name.trim() }),
      });
      if (res.ok) {
        const data = await res.json();
        setEmail("");
        setName("");
        await fetchSubscribers();
        if (data.id) {
          setJustAdded(data.id);
          setTimeout(() => setJustAdded(null), 2000);
        }
      }
    } catch (e) {
      console.error("Error adding subscriber:", e);
    } finally {
      setAdding(false);
    }
  };

  const toggleSubscriber = async (id: string) => {
    try {
      const res = await fetch(`${BACKEND}/api/brief-subscribers/${id}`, { method: "PATCH" });
      if (res.ok) await fetchSubscribers();
    } catch (e) {
      console.error("Error toggling subscriber:", e);
    }
  };

  const removeSubscriber = async (id: string) => {
    if (!confirm("Eliminar este suscriptor?")) return;
    setRemovingId(id);
    try {
      const res = await fetch(`${BACKEND}/api/brief-subscribers/${id}`, { method: "DELETE" });
      if (res.ok) {
        setTimeout(() => {
          fetchSubscribers();
          setRemovingId(null);
        }, 300);
      }
    } catch (e) {
      console.error("Error removing subscriber:", e);
      setRemovingId(null);
    }
  };

  // ── Telegram handlers ──

  const addTgSubscriber = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tgChatId.trim()) return;
    setTgAdding(true);
    try {
      // First add as subscriber
      const res = await fetch(`${BACKEND}/api/telegram/subscribers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: tgChatId.trim(),
          first_name: tgName.trim(),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        // Make sure receive_briefs is enabled
        if (data.id) {
          await fetch(`${BACKEND}/api/telegram/subscribers/${data.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ receive_briefs: true }),
          });
        }
        setTgChatId("");
        setTgName("");
        await fetchSubscribers();
        if (data.id) {
          setTgJustAdded(data.id);
          setTimeout(() => setTgJustAdded(null), 2000);
        }
      }
    } catch (e) {
      console.error("Error adding telegram subscriber:", e);
    } finally {
      setTgAdding(false);
    }
  };

  const toggleTgBriefs = async (sub: TelegramSubscriber) => {
    try {
      await fetch(`${BACKEND}/api/telegram/subscribers/${sub.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ receive_briefs: !sub.receive_briefs }),
      });
      await fetchSubscribers();
    } catch (e) {
      console.error("Error toggling telegram subscriber:", e);
    }
  };

  const removeTgSubscriber = async (sub: TelegramSubscriber) => {
    if (!confirm("Desactivar briefings para este suscriptor de Telegram?")) return;
    setTgRemovingId(sub.id);
    try {
      await fetch(`${BACKEND}/api/telegram/subscribers/${sub.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ receive_briefs: false }),
      });
      setTimeout(() => {
        fetchSubscribers();
        setTgRemovingId(null);
      }, 300);
    } catch (e) {
      console.error("Error removing telegram subscriber:", e);
      setTgRemovingId(null);
    }
  };

  const activeCount = subscribers.filter((s) => s.active).length;
  const tgActiveCount = tgSubscribers.filter((s) => s.active && s.receive_briefs).length;

  return (
    <PageTransition>
      <div className="max-w-4xl mx-auto space-y-6 pb-12 font-sans px-2">
        {/* ─── Header ─── */}
        <div>
          <Link
            href="/briefs"
            className="inline-flex items-center text-sm text-campaign-primary dark:text-cyan-400 hover:underline font-bold mb-4 group"
          >
            <ArrowLeft size={16} className="mr-1 group-hover:-translate-x-1 transition-transform" /> Volver a Briefings
          </Link>
          <div className="flex items-start justify-between">
            <div>
              <h1 className="text-3xl font-black text-campaign-text dark:text-foreground tracking-tight">
                Suscriptores del Briefing
              </h1>
              <p className="text-sm text-campaign-text-sec mt-2 font-medium">
                Configura quien recibe el briefing diario por email y Telegram.
              </p>
            </div>
          </div>
        </div>

        {/* ─── Stats Cards ─── */}
        <div className="grid grid-cols-4 gap-4">
          <AnimatedCard index={0}>
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4 shadow-sm text-center">
              <Mail size={18} className="mx-auto text-campaign-primary dark:text-cyan-400 mb-2" />
              <div className="text-2xl font-black text-campaign-text dark:text-foreground">{activeCount}</div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-campaign-text-sec/50">Email</div>
            </div>
          </AnimatedCard>
          <AnimatedCard index={1}>
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4 shadow-sm text-center">
              <Send size={18} className="mx-auto text-blue-500 dark:text-blue-400 mb-2" />
              <div className="text-2xl font-black text-blue-600 dark:text-blue-400">{tgActiveCount}</div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-campaign-text-sec/50">Telegram</div>
            </div>
          </AnimatedCard>
          <AnimatedCard index={2}>
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4 shadow-sm text-center">
              <Users size={18} className="mx-auto text-emerald-500 mb-2" />
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">{activeCount + tgActiveCount}</div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-campaign-text-sec/50">Total</div>
            </div>
          </AnimatedCard>
          <AnimatedCard index={3}>
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4 shadow-sm text-center">
              <XCircle size={18} className="mx-auto text-slate-400 mb-2" />
              <div className="text-2xl font-black text-slate-500 dark:text-slate-400">{subscribers.length - activeCount}</div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-campaign-text-sec/50">Inactivos</div>
            </div>
          </AnimatedCard>
        </div>

        {/* ─── Info Banner ─── */}
        <div className="relative overflow-hidden bg-gradient-to-r from-campaign-primary/5 to-cyan-500/5 dark:from-cyan-900/20 dark:to-campaign-primary/10 border border-campaign-primary/10 dark:border-cyan-800/30 rounded-2xl p-5">
          <div className="absolute -top-8 -right-8 w-24 h-24 bg-campaign-primary/5 rounded-full blur-2xl pointer-events-none" />
          <div className="flex items-start gap-3 relative z-10">
            <div className="w-10 h-10 bg-campaign-primary/10 dark:bg-cyan-900/30 rounded-xl flex items-center justify-center flex-shrink-0">
              <Sparkles size={18} className="text-campaign-primary dark:text-cyan-400" />
            </div>
            <div className="text-sm">
              <p className="font-bold text-campaign-text dark:text-foreground mb-1 flex items-center gap-2">
                Envio automatico
                <span className="text-[10px] font-black uppercase tracking-wider bg-campaign-primary/10 dark:bg-cyan-900/30 text-campaign-primary dark:text-cyan-400 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <Clock size={10} /> 6:00 AM COT
                </span>
              </p>
              <p className="text-campaign-text-sec dark:text-slate-400 leading-relaxed">
                El briefing se genera automaticamente con noticias, alertas y tendencias de las ultimas 24h.
                Se envia como email HTML con PDF adjunto y como resumen + PDF por Telegram.
              </p>
              <div className="mt-2 flex items-center gap-3 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <Mail size={12} className="text-campaign-text-sec/40" />
                  <code className="text-[10px] bg-white/80 dark:bg-[#0f1729] px-2 py-0.5 rounded-md text-campaign-text-sec font-mono border border-gray-100 dark:border-[#1e3054]">
                    RESEND_API_KEY
                  </code>
                </div>
                <div className="flex items-center gap-1.5">
                  <Send size={12} className="text-campaign-text-sec/40" />
                  <code className="text-[10px] bg-white/80 dark:bg-[#0f1729] px-2 py-0.5 rounded-md text-campaign-text-sec font-mono border border-gray-100 dark:border-[#1e3054]">
                    TELEGRAM_BOT_TOKEN
                  </code>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ─── Two column: Email + Telegram ─── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* ═══ EMAIL SECTION ═══ */}
          <div className="space-y-4">
            {/* Add Email Form */}
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-5 shadow-sm">
              <h2 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 mb-4 flex items-center gap-2">
                <Mail size={14} /> Agregar Email
              </h2>
              <form onSubmit={addSubscriber} className="space-y-3">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nombre (opcional)"
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-gray-50 dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground focus:outline-none focus:ring-2 focus:ring-campaign-primary/20 dark:focus:ring-cyan-500/30 focus:border-campaign-primary dark:focus:border-cyan-500 transition-all placeholder:text-campaign-text-sec/30"
                />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="correo@ejemplo.com"
                  required
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-gray-50 dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground focus:outline-none focus:ring-2 focus:ring-campaign-primary/20 dark:focus:ring-cyan-500/30 focus:border-campaign-primary dark:focus:border-cyan-500 transition-all placeholder:text-campaign-text-sec/30"
                />
                <button
                  type="submit"
                  disabled={adding || !email.trim()}
                  className="w-full px-4 py-2.5 bg-gradient-to-r from-campaign-primary to-campaign-dark dark:from-cyan-600 dark:to-blue-700 text-white font-black text-sm rounded-xl hover:shadow-lg hover:shadow-campaign-primary/20 transition-all disabled:opacity-50 flex items-center justify-center gap-2 active:scale-95"
                >
                  {adding ? (
                    <RefreshIcon className="animate-spin" />
                  ) : (
                    <Plus size={16} />
                  )}
                  {adding ? "Agregando..." : "Agregar"}
                </button>
              </form>
            </div>

            {/* Email Subscribers List */}
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] overflow-hidden shadow-sm">
              <div className="px-5 py-3 border-b border-gray-100 dark:border-[#1e3054] flex items-center justify-between bg-gray-50/50 dark:bg-[#0f1729]/50">
                <h2 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 flex items-center gap-2">
                  <Mail size={14} /> Email ({subscribers.length})
                </h2>
                {activeCount > 0 && (
                  <div className="flex items-center gap-1.5">
                    <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      {activeCount} activos
                    </span>
                  </div>
                )}
              </div>

              {loading ? (
                <div className="p-5 space-y-3">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="flex items-center gap-3 animate-pulse">
                      <div className="w-9 h-9 rounded-xl bg-gray-100 dark:bg-[#0f1729]" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3 bg-gray-100 dark:bg-[#0f1729] rounded-full w-1/3" />
                        <div className="h-2.5 bg-gray-50 dark:bg-[#0f1729] rounded-full w-1/2" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : subscribers.length === 0 ? (
                <div className="p-10 text-center">
                  <Send size={24} className="mx-auto text-campaign-text-sec/15 mb-2" />
                  <p className="text-xs text-campaign-text-sec/40 dark:text-slate-600">
                    No hay suscriptores de email
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-gray-50 dark:divide-[#0f1729]">
                  {subscribers.map((sub, i) => (
                    <div
                      key={sub.id}
                      className={`flex items-center justify-between px-5 py-3 transition-all duration-300 ${
                        removingId === sub.id
                          ? "opacity-0 translate-x-8 h-0 py-0 overflow-hidden"
                          : justAdded === sub.id
                            ? "bg-emerald-50/50 dark:bg-emerald-900/10"
                            : "hover:bg-gray-50 dark:hover:bg-[#0f1729]/50"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black flex-shrink-0 transition-colors ${
                          sub.active
                            ? "bg-campaign-primary/10 dark:bg-cyan-900/30 text-campaign-primary dark:text-cyan-400"
                            : "bg-gray-100 dark:bg-[#0f1729] text-campaign-text-sec/30"
                        }`}>
                          {(sub.name || sub.email)[0].toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-campaign-text dark:text-foreground truncate">
                              {sub.name || sub.email}
                            </span>
                            {sub.active ? (
                              <CheckCircle size={12} className="text-emerald-500 flex-shrink-0" />
                            ) : (
                              <XCircle size={12} className="text-slate-300 dark:text-slate-600 flex-shrink-0" />
                            )}
                          </div>
                          {sub.name && (
                            <span className="text-[11px] text-campaign-text-sec/50 dark:text-slate-500 truncate block">{sub.email}</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 flex-shrink-0">
                        <button
                          onClick={() => toggleSubscriber(sub.id)}
                          className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-[#1c2a47] transition-all active:scale-95"
                          title={sub.active ? "Desactivar" : "Activar"}
                        >
                          {sub.active ? (
                            <ToggleRight size={20} className="text-emerald-500" />
                          ) : (
                            <ToggleLeft size={20} className="text-slate-300 dark:text-slate-600" />
                          )}
                        </button>
                        <button
                          onClick={() => removeSubscriber(sub.id)}
                          className="p-2 rounded-xl hover:bg-red-50 dark:hover:bg-red-900/20 transition-all text-slate-300 dark:text-slate-600 hover:text-red-500 active:scale-95"
                          title="Eliminar"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* ═══ TELEGRAM SECTION ═══ */}
          <div className="space-y-4">
            {/* Add Telegram Form */}
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-5 shadow-sm">
              <h2 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 mb-4 flex items-center gap-2">
                <Send size={14} /> Agregar Telegram
              </h2>
              <form onSubmit={addTgSubscriber} className="space-y-3">
                <input
                  type="text"
                  value={tgName}
                  onChange={(e) => setTgName(e.target.value)}
                  placeholder="Nombre (opcional)"
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-gray-50 dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-blue-500/30 focus:border-blue-500 dark:focus:border-blue-500 transition-all placeholder:text-campaign-text-sec/30"
                />
                <input
                  type="text"
                  value={tgChatId}
                  onChange={(e) => setTgChatId(e.target.value)}
                  placeholder="Chat ID de Telegram"
                  required
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-gray-50 dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-blue-500/30 focus:border-blue-500 dark:focus:border-blue-500 transition-all placeholder:text-campaign-text-sec/30"
                />
                <p className="text-[10px] text-campaign-text-sec/40 dark:text-slate-600 leading-relaxed">
                  El usuario tambien puede enviar <code className="bg-gray-100 dark:bg-[#0f1729] px-1 py-0.5 rounded">/start</code> al bot para auto-registrarse.
                </p>
                <button
                  type="submit"
                  disabled={tgAdding || !tgChatId.trim()}
                  className="w-full px-4 py-2.5 bg-gradient-to-r from-blue-500 to-blue-700 dark:from-blue-600 dark:to-blue-800 text-white font-black text-sm rounded-xl hover:shadow-lg hover:shadow-blue-500/20 transition-all disabled:opacity-50 flex items-center justify-center gap-2 active:scale-95"
                >
                  {tgAdding ? (
                    <RefreshIcon className="animate-spin" />
                  ) : (
                    <Plus size={16} />
                  )}
                  {tgAdding ? "Agregando..." : "Agregar"}
                </button>
              </form>
            </div>

            {/* Telegram Subscribers List */}
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] overflow-hidden shadow-sm">
              <div className="px-5 py-3 border-b border-gray-100 dark:border-[#1e3054] flex items-center justify-between bg-gray-50/50 dark:bg-[#0f1729]/50">
                <h2 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 flex items-center gap-2">
                  <Send size={14} /> Telegram ({tgSubscribers.length})
                </h2>
                {tgActiveCount > 0 && (
                  <div className="flex items-center gap-1.5">
                    <div className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
                    <span className="text-[10px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400">
                      {tgActiveCount} activos
                    </span>
                  </div>
                )}
              </div>

              {loading ? (
                <div className="p-5 space-y-3">
                  {[1, 2].map((i) => (
                    <div key={i} className="flex items-center gap-3 animate-pulse">
                      <div className="w-9 h-9 rounded-xl bg-gray-100 dark:bg-[#0f1729]" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3 bg-gray-100 dark:bg-[#0f1729] rounded-full w-1/3" />
                        <div className="h-2.5 bg-gray-50 dark:bg-[#0f1729] rounded-full w-1/2" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : tgSubscribers.length === 0 ? (
                <div className="p-10 text-center">
                  <MessageSquare size={24} className="mx-auto text-campaign-text-sec/15 mb-2" />
                  <p className="text-xs text-campaign-text-sec/40 dark:text-slate-600">
                    No hay suscriptores de Telegram
                  </p>
                  <p className="text-[10px] text-campaign-text-sec/30 dark:text-slate-700 mt-1">
                    Agrega un Chat ID o que envien /start al bot
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-gray-50 dark:divide-[#0f1729]">
                  {tgSubscribers.map((sub) => (
                    <div
                      key={sub.id}
                      className={`flex items-center justify-between px-5 py-3 transition-all duration-300 ${
                        tgRemovingId === sub.id
                          ? "opacity-0 translate-x-8 h-0 py-0 overflow-hidden"
                          : tgJustAdded === sub.id
                            ? "bg-blue-50/50 dark:bg-blue-900/10"
                            : "hover:bg-gray-50 dark:hover:bg-[#0f1729]/50"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black flex-shrink-0 transition-colors ${
                          sub.active
                            ? "bg-blue-500/10 dark:bg-blue-900/30 text-blue-500 dark:text-blue-400"
                            : "bg-gray-100 dark:bg-[#0f1729] text-campaign-text-sec/30"
                        }`}>
                          <Send size={14} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-campaign-text dark:text-foreground truncate">
                              {sub.first_name || `Chat ${sub.chat_id}`}
                            </span>
                            {sub.active ? (
                              <CheckCircle size={12} className="text-blue-500 flex-shrink-0" />
                            ) : (
                              <XCircle size={12} className="text-slate-300 dark:text-slate-600 flex-shrink-0" />
                            )}
                          </div>
                          <span className="text-[11px] text-campaign-text-sec/50 dark:text-slate-500 truncate block">
                            {sub.username ? `@${sub.username}` : `ID: ${sub.chat_id}`}
                            {sub.chat_type !== "private" && ` (${sub.chat_type})`}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 flex-shrink-0">
                        <button
                          onClick={() => toggleTgBriefs(sub)}
                          className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-[#1c2a47] transition-all active:scale-95"
                          title={sub.receive_briefs ? "Desactivar briefs" : "Activar briefs"}
                        >
                          {sub.receive_briefs ? (
                            <ToggleRight size={20} className="text-blue-500" />
                          ) : (
                            <ToggleLeft size={20} className="text-slate-300 dark:text-slate-600" />
                          )}
                        </button>
                        <button
                          onClick={() => removeTgSubscriber(sub)}
                          className="p-2 rounded-xl hover:bg-red-50 dark:hover:bg-red-900/20 transition-all text-slate-300 dark:text-slate-600 hover:text-red-500 active:scale-95"
                          title="Quitar de briefings"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Link to full Telegram config */}
            <Link
              href="/telegram"
              className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-blue-500/20 dark:border-blue-800/30 bg-blue-500/5 dark:bg-blue-900/10 text-blue-600 dark:text-blue-400 text-sm font-bold hover:bg-blue-500/10 transition-colors"
            >
              <Shield size={14} />
              Configuracion avanzada de Telegram
            </Link>
          </div>
        </div>
      </div>
    </PageTransition>
  );
}

/** Tiny inline spinner icon */
function RefreshIcon({ className }: { className?: string }) {
  return (
    <svg className={`w-4 h-4 ${className || ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}
