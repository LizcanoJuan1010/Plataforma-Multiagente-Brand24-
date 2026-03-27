"use client";

import { useEffect, useState, useCallback } from "react";
import { PageTransition } from "@/components/motion/PageTransition";
import { AnimatedCard } from "@/components/motion/AnimatedCard";
import {
  Mail, Plus, Trash2, ToggleLeft, ToggleRight,
  ArrowLeft, UserPlus, CheckCircle, XCircle, Info,
  Shield, Clock, Send, Sparkles, Users
} from "lucide-react";
import Link from "next/link";

interface Subscriber {
  id: string;
  email: string;
  name: string;
  active: boolean;
  created_at?: string;
}

const BACKEND = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

export default function BriefsConfigPage() {
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const fetchSubscribers = useCallback(async () => {
    try {
      const res = await fetch(`${BACKEND}/api/brief-subscribers`);
      if (res.ok) setSubscribers(await res.json());
    } catch (e) {
      console.error("Error fetching subscribers:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSubscribers();
  }, [fetchSubscribers]);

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
        // Flash highlight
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
        // Brief delay for exit animation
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

  const activeCount = subscribers.filter((s) => s.active).length;

  return (
    <PageTransition>
      <div className="max-w-3xl mx-auto space-y-6 pb-12 font-sans px-2">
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
              <h1 className="text-3xl font-black text-campaign-text dark:text-foreground tracking-tight flex items-center gap-3">
                Suscriptores
                <span className="text-xs bg-campaign-primary/10 dark:bg-cyan-900/30 text-campaign-primary dark:text-cyan-400 px-3 py-1 rounded-full font-black uppercase tracking-widest">
                  Email
                </span>
              </h1>
              <p className="text-sm text-campaign-text-sec mt-2 font-medium">
                Configura quien recibe el briefing diario por email cada manana.
              </p>
            </div>
          </div>
        </div>

        {/* ─── Stats Cards ─── */}
        <div className="grid grid-cols-3 gap-4">
          <AnimatedCard index={0}>
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4 shadow-sm text-center">
              <Users size={18} className="mx-auto text-campaign-primary dark:text-cyan-400 mb-2" />
              <div className="text-2xl font-black text-campaign-text dark:text-foreground">{subscribers.length}</div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-campaign-text-sec/50">Total</div>
            </div>
          </AnimatedCard>
          <AnimatedCard index={1}>
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4 shadow-sm text-center">
              <CheckCircle size={18} className="mx-auto text-emerald-500 mb-2" />
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">{activeCount}</div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-campaign-text-sec/50">Activos</div>
            </div>
          </AnimatedCard>
          <AnimatedCard index={2}>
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
                Se envia como email HTML con PDF adjunto via Resend.
              </p>
              <div className="mt-2 flex items-center gap-2">
                <Shield size={12} className="text-campaign-text-sec/40" />
                <code className="text-[10px] bg-white/80 dark:bg-[#0f1729] px-2 py-0.5 rounded-md text-campaign-text-sec font-mono border border-gray-100 dark:border-[#1e3054]">
                  RESEND_API_KEY
                </code>
                <span className="text-[10px] text-campaign-text-sec/40">requerida en variables de entorno</span>
              </div>
            </div>
          </div>
        </div>

        {/* ─── Add Form ─── */}
        <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6 shadow-sm">
          <h2 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 mb-4 flex items-center gap-2">
            <UserPlus size={14} /> Agregar Suscriptor
          </h2>
          <form onSubmit={addSubscriber} className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nombre (opcional)"
              className="flex-1 px-4 py-3 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-gray-50 dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground focus:outline-none focus:ring-2 focus:ring-campaign-primary/20 dark:focus:ring-cyan-500/30 focus:border-campaign-primary dark:focus:border-cyan-500 transition-all placeholder:text-campaign-text-sec/30"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="correo@ejemplo.com"
              required
              className="flex-[2] px-4 py-3 rounded-xl border border-gray-200 dark:border-[#1e3054] bg-gray-50 dark:bg-[#0f1729] text-sm text-campaign-text dark:text-foreground focus:outline-none focus:ring-2 focus:ring-campaign-primary/20 dark:focus:ring-cyan-500/30 focus:border-campaign-primary dark:focus:border-cyan-500 transition-all placeholder:text-campaign-text-sec/30"
            />
            <button
              type="submit"
              disabled={adding || !email.trim()}
              className="px-6 py-3 bg-gradient-to-r from-campaign-primary to-campaign-dark dark:from-cyan-600 dark:to-blue-700 text-white font-black text-sm rounded-xl hover:shadow-lg hover:shadow-campaign-primary/20 transition-all disabled:opacity-50 flex items-center gap-2 active:scale-95"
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

        {/* ─── Subscribers List ─── */}
        <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] overflow-hidden shadow-sm">
          <div className="px-6 py-4 border-b border-gray-100 dark:border-[#1e3054] flex items-center justify-between bg-gray-50/50 dark:bg-[#0f1729]/50">
            <h2 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 flex items-center gap-2">
              <Mail size={14} /> Lista de Suscriptores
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
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-4 animate-pulse">
                  <div className="w-10 h-10 rounded-xl bg-gray-100 dark:bg-[#0f1729]" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 bg-gray-100 dark:bg-[#0f1729] rounded-full w-1/3" />
                    <div className="h-2.5 bg-gray-50 dark:bg-[#0f1729] rounded-full w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : subscribers.length === 0 ? (
            <div className="p-16 text-center">
              <div className="w-20 h-20 mx-auto mb-4 bg-gray-50 dark:bg-[#0f1729] rounded-3xl flex items-center justify-center">
                <Send size={28} className="text-campaign-text-sec/15" />
              </div>
              <p className="text-sm font-bold text-campaign-text-sec dark:text-slate-400">No hay suscriptores aun</p>
              <p className="text-xs text-campaign-text-sec/40 dark:text-slate-600 mt-1.5 max-w-[260px] mx-auto">
                Agrega correos usando el formulario de arriba para comenzar a enviar briefings diarios
              </p>
            </div>
          ) : (
            <div className="divide-y divide-gray-50 dark:divide-[#0f1729]">
              {subscribers.map((sub, i) => (
                <AnimatedCard key={sub.id} index={i}>
                  <div
                    className={`flex items-center justify-between px-6 py-4 transition-all duration-300 ${
                      removingId === sub.id
                        ? "opacity-0 translate-x-8 h-0 py-0 overflow-hidden"
                        : justAdded === sub.id
                          ? "bg-emerald-50/50 dark:bg-emerald-900/10"
                          : "hover:bg-gray-50 dark:hover:bg-[#0f1729]/50"
                    }`}
                  >
                    <div className="flex items-center gap-4">
                      {/* Avatar */}
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm font-black transition-colors ${
                        sub.active
                          ? "bg-campaign-primary/10 dark:bg-cyan-900/30 text-campaign-primary dark:text-cyan-400"
                          : "bg-gray-100 dark:bg-[#0f1729] text-campaign-text-sec/30"
                      }`}>
                        {(sub.name || sub.email)[0].toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-campaign-text dark:text-foreground">
                            {sub.name || sub.email}
                          </span>
                          {sub.active ? (
                            <CheckCircle size={14} className="text-emerald-500" />
                          ) : (
                            <XCircle size={14} className="text-slate-300 dark:text-slate-600" />
                          )}
                          {justAdded === sub.id && (
                            <span className="text-[10px] font-black uppercase tracking-widest bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 rounded-full animate-pulse">
                              Nuevo
                            </span>
                          )}
                        </div>
                        {sub.name && (
                          <span className="text-xs text-campaign-text-sec/50 dark:text-slate-500">{sub.email}</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => toggleSubscriber(sub.id)}
                        className="p-2.5 rounded-xl hover:bg-gray-100 dark:hover:bg-[#1c2a47] transition-all active:scale-95"
                        title={sub.active ? "Desactivar" : "Activar"}
                      >
                        {sub.active ? (
                          <ToggleRight size={24} className="text-emerald-500" />
                        ) : (
                          <ToggleLeft size={24} className="text-slate-300 dark:text-slate-600" />
                        )}
                      </button>
                      <button
                        onClick={() => removeSubscriber(sub.id)}
                        className="p-2.5 rounded-xl hover:bg-red-50 dark:hover:bg-red-900/20 transition-all text-slate-300 dark:text-slate-600 hover:text-red-500 active:scale-95"
                        title="Eliminar"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                </AnimatedCard>
              ))}
            </div>
          )}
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
