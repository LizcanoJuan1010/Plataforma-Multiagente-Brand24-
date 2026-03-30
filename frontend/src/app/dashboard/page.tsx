import {
  AlertCircle, TrendingUp, Calendar, Landmark, Scale, Send, MessageCircle,
  Bot, Siren, BarChart3, Globe, Zap, ArrowRight, Activity, Shield,
  Users, Map, Radio,
} from "lucide-react";
import Link from "next/link";
import { PageTransition } from "@/components/motion/PageTransition";
import { AnimatedCard } from "@/components/motion/AnimatedCard";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/* ------------------------------------------------------------------ */
/*  Types for API responses                                            */
/* ------------------------------------------------------------------ */

interface AlertData {
  total: number;
  critical: number;
  unread: number;
  recentCritical: { title?: string; message?: string; severity?: number; category?: string }[];
}

interface SocialData {
  totalMentions: number;
  positive: number;
  negative: number;
  neutral: number;
  platforms: Record<string, number>;
}

interface BriefData {
  semaforo: string;
  summary: string;
  date: string;
}

interface CalendarData {
  daysToElection: number;
  currentPhase: string;
  nextMilestones: { name: string; date: string; severity?: string }[];
  electionDate: string;
  progress: number;
}

interface FiscalData {
  contractsAnalyzed: number;
  anomaliesCount: number;
  alertsCount: number;
}

interface LegalData {
  activeAlerts: number;
  activeCases: number;
  riskLevel: string;
}

interface TelegramData {
  isOnline: boolean;
  subscribers: number;
  botName: string;
}

/* ------------------------------------------------------------------ */
/*  Data fetching                                                      */
/* ------------------------------------------------------------------ */

async function fetchAllModuleData() {
  const backendUrl = process.env.PALOMA_OS_URL || "http://localhost:8000";
  const opts: RequestInit = { cache: "no-store", signal: AbortSignal.timeout(30000) };

  // Default fallbacks
  const defaults = {
    alerts: { total: 0, critical: 0, unread: 0, recentCritical: [] } as AlertData,
    social: { totalMentions: 0, positive: 0, negative: 0, neutral: 0, platforms: {} } as SocialData,
    brief: { semaforo: "verde", summary: "Sin briefs disponibles", date: "" } as BriefData,
    calendar: { daysToElection: 0, currentPhase: "---", nextMilestones: [], electionDate: "2026-05-31", progress: 0 } as CalendarData,
    fiscal: { contractsAnalyzed: 0, anomaliesCount: 0, alertsCount: 0 } as FiscalData,
    legal: { activeAlerts: 0, activeCases: 0, riskLevel: "bajo" } as LegalData,
    telegram: { isOnline: false, subscribers: 0, botName: "---" } as TelegramData,
  };

  console.log("[Dashboard] Fetching data from:", backendUrl);

  const results = await Promise.allSettled([
    fetch(`${backendUrl}/api/alerts?limit=50`, opts),
    fetch(`${backendUrl}/api/social/comments?days=7&limit=100`, opts),
    fetch(`${backendUrl}/api/social/sentiment?days=7`, opts),
    fetch(`${backendUrl}/api/briefs?limit=1`, opts),
    fetch(`${backendUrl}/api/calendar/events?days=30`, opts),
    fetch(`${backendUrl}/api/fiscal/stats?hours=24`, opts),
    fetch(`${backendUrl}/api/fiscal/anomalies?days=7&limit=30`, opts),
    fetch(`${backendUrl}/api/legal/stats`, opts),
    fetch(`${backendUrl}/api/telegram/bot-info`, opts),
  ]);

  const labels = ["alerts", "comments", "sentiment", "briefs", "calendar", "fiscal-stats", "fiscal-anomalies", "legal", "telegram"];
  results.forEach((r, i) => {
    if (r.status === "rejected") console.error(`[Dashboard] ${labels[i]} REJECTED:`, r.reason?.message || r.reason);
    else if (!r.value.ok) console.warn(`[Dashboard] ${labels[i]} HTTP ${r.value.status}`);
    else console.log(`[Dashboard] ${labels[i]} OK`);
  });

  const [alertsRes, commentsRes, sentimentRes, briefsRes, calendarRes, fiscalStatsRes, anomaliesRes, legalRes, telegramRes] = results;

  // Parse alerts
  let alerts = defaults.alerts;
  try {
    if (alertsRes.status === "fulfilled" && alertsRes.value.ok) {
      const data = await alertsRes.value.json();
      if (Array.isArray(data)) {
        const critical = data.filter((a: any) => a.severity === 5 || a.severity === "critical" || a.severity === 4);
        alerts = {
          total: data.length,
          critical: critical.length,
          unread: data.filter((a: any) => !a.read).length,
          recentCritical: critical.slice(0, 3).map((a: any) => ({
            title: a.title || a.message?.slice(0, 60),
            message: a.message,
            severity: a.severity,
            category: a.category,
          })),
        };
      }
    }
  } catch (e: any) { console.error("[Dashboard] alerts parse error:", e.message); }

  // Parse social
  let social = defaults.social;
  try {
    if (commentsRes.status === "fulfilled" && commentsRes.value.ok) {
      const comments = await commentsRes.value.json();
      if (Array.isArray(comments)) {
        const platforms: Record<string, number> = {};
        let pos = 0, neg = 0, neu = 0;
        comments.forEach((c: any) => {
          const plat = (c.platform || "other").toLowerCase();
          platforms[plat] = (platforms[plat] || 0) + 1;
          if (c.sentiment === "positive" || c.sentiment_label === "positive") pos++;
          else if (c.sentiment === "negative" || c.sentiment_label === "negative") neg++;
          else neu++;
        });
        social = { totalMentions: comments.length, positive: pos, negative: neg, neutral: neu, platforms };
      }
    }
    // Try sentiment endpoint for better data (returns array of daily records)
    if (sentimentRes.status === "fulfilled" && sentimentRes.value.ok) {
      const sentData = await sentimentRes.value.json();
      if (Array.isArray(sentData) && sentData.length > 0) {
        let pos = 0, neg = 0, neu = 0;
        sentData.forEach((day: any) => {
          pos += day.positive || 0;
          neg += day.negative || 0;
          neu += day.neutral || 0;
        });
        if (pos + neg + neu > 0) {
          social.positive = pos;
          social.negative = neg;
          social.neutral = neu;
          social.totalMentions = Math.max(social.totalMentions, pos + neg + neu);
        }
      }
    }
  } catch (e: any) { console.error("[Dashboard] social parse error:", e.message); }

  console.log("[Dashboard] Social parsed:", JSON.stringify(social));

  // Parse brief
  let brief = defaults.brief;
  try {
    if (briefsRes.status === "fulfilled" && briefsRes.value.ok) {
      const data = await briefsRes.value.json();
      const b = Array.isArray(data) ? data[0] : data;
      if (b) {
        brief = {
          semaforo: b.semaforo || b.status || "verde",
          summary: b.summary || b.executive_summary || b.content?.slice(0, 200) || "Brief generado",
          date: b.date || b.created_at || "",
        };
      }
    }
  } catch (e: any) { console.error("[Dashboard] brief parse error:", e.message); }

  // Parse calendar — countdown is always calculated, API only adds milestones
  const electionDate = new Date("2026-05-31");
  const now = new Date();
  const daysToElection = Math.max(0, Math.ceil((electionDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));
  const totalCampaignDays = 365 * 2;
  const calendarProgress = Math.min(100, Math.round(((totalCampaignDays - daysToElection) / totalCampaignDays) * 100));

  let currentPhase = "Fase Temprana";
  if (daysToElection <= 7) currentPhase = "Ultima Semana";
  else if (daysToElection <= 14) currentPhase = "Recta Final";
  else if (daysToElection <= 45) currentPhase = "Recta Final";
  else if (daysToElection <= 90) currentPhase = "Fase Intensiva";

  let calendarMilestones: { name: string; date: string; severity?: string }[] = [];
  try {
    if (calendarRes.status === "fulfilled" && calendarRes.value.ok) {
      const data = await calendarRes.value.json();
      const events = Array.isArray(data) ? data : (data?.events || data?.milestones || []);
      calendarMilestones = events.slice(0, 3).map((m: any) => ({
        name: m.name || m.title || m.description,
        date: m.date || m.start_date,
        severity: m.severity || m.type || "info",
      }));
    }
  } catch (e: any) { console.error("[Dashboard] calendar parse error:", e.message); }

  const calendar: CalendarData = {
    daysToElection,
    currentPhase,
    nextMilestones: calendarMilestones,
    electionDate: "31 Mayo 2026",
    progress: calendarProgress,
  };

  // Parse fiscal — backend returns: total_contracts, total_alerts, alerts_by_severity
  // anomalies returns { entities: [...] }
  let fiscal = defaults.fiscal;
  try {
    if (fiscalStatsRes.status === "fulfilled" && fiscalStatsRes.value.ok) {
      const data = await fiscalStatsRes.value.json();
      fiscal.contractsAnalyzed = data.total_contracts || 0;
      fiscal.alertsCount = data.total_alerts || 0;
    }
    if (anomaliesRes.status === "fulfilled" && anomaliesRes.value.ok) {
      const data = await anomaliesRes.value.json();
      const entities = data?.entities || data;
      fiscal.anomaliesCount = Array.isArray(entities) ? entities.length : (data.count || 0);
    }
  } catch (e: any) { console.error("[Dashboard] fiscal parse error:", e.message); }

  // Parse legal — backend returns: alertas_activas, casos_activos, riesgos_activos, riesgos_criticos
  let legal = defaults.legal;
  try {
    if (legalRes.status === "fulfilled" && legalRes.value.ok) {
      const data = await legalRes.value.json();
      legal = {
        activeAlerts: data.alertas_activas || 0,
        activeCases: data.casos_activos || 0,
        riskLevel: data.riesgos_criticos > 0 ? "alto" : data.riesgos_activos > 0 ? "medio" : "bajo",
      };
    }
  } catch (e: any) { console.error("[Dashboard] legal parse error:", e.message); }

  // Parse telegram — backend returns: { bot: { ok, result: { username, ... } }, webhook: { ... } }
  let telegram = defaults.telegram;
  try {
    if (telegramRes.status === "fulfilled" && telegramRes.value.ok) {
      const data = await telegramRes.value.json();
      const bot = data.bot || data;
      const botResult = bot.result || bot;
      telegram = {
        isOnline: !!bot.ok || !!botResult.id,
        subscribers: data.subscribers_count || data.subscribers || 0,
        botName: botResult.username || botResult.first_name || "CondorBot",
      };
    }
  } catch (e: any) { console.error("[Dashboard] telegram parse error:", e.message); }

  console.log("[Dashboard] Final data:", JSON.stringify({ alerts: alerts.total, social: social.totalMentions, legal: legal.activeAlerts }));

  return { alerts, social, brief, calendar, fiscal, legal, telegram };
}

/* ------------------------------------------------------------------ */
/*  Page Component                                                     */
/* ------------------------------------------------------------------ */

export default async function DashboardCommandCenter() {
  const { alerts, social, brief, calendar, fiscal, legal, telegram } = await fetchAllModuleData();

  const sentimentTotal = social.positive + social.negative + social.neutral;
  const sentimentPosPercent = sentimentTotal > 0 ? Math.round((social.positive / sentimentTotal) * 100) : 0;
  const sentimentNegPercent = sentimentTotal > 0 ? Math.round((social.negative / sentimentTotal) * 100) : 0;
  const sentimentNeuPercent = sentimentTotal > 0 ? 100 - sentimentPosPercent - sentimentNegPercent : 0;

  const semaforoColor = brief.semaforo === "rojo"
    ? { bg: "bg-red-500", text: "text-red-400", glow: "shadow-red-500/30", label: "Critico" }
    : brief.semaforo === "amarillo"
      ? { bg: "bg-amber-500", text: "text-amber-400", glow: "shadow-amber-500/30", label: "Elevado" }
      : { bg: "bg-emerald-500", text: "text-emerald-400", glow: "shadow-emerald-500/30", label: "Normal" };

  const phaseColor = calendar.daysToElection <= 14
    ? { bg: "from-red-500 to-orange-500", text: "text-red-400", badge: "bg-red-500/20 text-red-400 border-red-500/30" }
    : calendar.daysToElection <= 45
      ? { bg: "from-orange-500 to-amber-500", text: "text-orange-400", badge: "bg-orange-500/20 text-orange-400 border-orange-500/30" }
      : calendar.daysToElection <= 90
        ? { bg: "from-amber-500 to-yellow-500", text: "text-amber-400", badge: "bg-amber-500/20 text-amber-400 border-amber-500/30" }
        : { bg: "from-[#4A7AE5] to-cyan-500", text: "text-[#4A7AE5]", badge: "bg-[#4A7AE5]/20 text-[#4A7AE5] border-[#4A7AE5]/30" };

  const platformColors: Record<string, { dot: string; label: string }> = {
    twitter: { dot: "bg-cyan-400", label: "Twitter/X" },
    x: { dot: "bg-cyan-400", label: "X" },
    instagram: { dot: "bg-pink-500", label: "Instagram" },
    facebook: { dot: "bg-blue-600", label: "Facebook" },
    youtube: { dot: "bg-red-500", label: "YouTube" },
    tiktok: { dot: "bg-fuchsia-500", label: "TikTok" },
  };

  return (
    <PageTransition>
      <div className="space-y-6 pb-12 font-sans px-2 relative">

        {/* Decorative Background Orbs */}
        <div className="fixed top-20 right-10 w-96 h-96 bg-[#4A7AE5]/5 rounded-full blur-[120px] pointer-events-none" />
        <div className="fixed bottom-20 left-10 w-72 h-72 bg-cyan-500/5 rounded-full blur-[100px] pointer-events-none" />
        <div className="fixed top-1/2 left-1/3 w-64 h-64 bg-[#F2C94C]/3 rounded-full blur-[100px] pointer-events-none" />

        {/* ============ HEADER ============ */}
        <div className="flex flex-col md:flex-row md:justify-between md:items-end gap-4 relative z-10">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <span className="relative flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
              </span>
              <span className="text-[10px] font-black uppercase tracking-[0.3em] text-emerald-400">En Vivo</span>
            </div>
            <h1 className="text-4xl md:text-5xl font-black tracking-tight">
              <span className="bg-clip-text text-transparent bg-gradient-to-r from-[#4A7AE5] via-[#7C9EF5] to-[#F2C94C]">
                Centro de Comando
              </span>
            </h1>
            <p className="text-sm text-slate-400 mt-2 font-medium">
              Condor AI — Vision consolidada de todos los modulos de la plataforma
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="px-4 py-2 rounded-2xl bg-[#162036] border border-[#1e3054] text-xs font-bold text-slate-400">
              <Activity size={14} className="inline mr-2 text-[#4A7AE5]" />
              {new Date().toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            </div>
          </div>
        </div>

        {/* ============ TOP STATS ROW ============ */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 relative z-10">

          {/* Alertas Activas */}
          <AnimatedCard index={0}>
            <Link href="/alertas" className="block">
            <div className="relative bg-[#162036] border border-[#1e3054] rounded-[32px] p-6 overflow-hidden group hover:shadow-lg hover:shadow-red-500/10 transition-all duration-500 cursor-pointer hover:scale-[1.02]">
              <div className="absolute top-0 right-0 w-32 h-32 bg-red-500/5 rounded-full blur-2xl group-hover:bg-red-500/10 transition-all" />
              <div className="flex justify-between items-start mb-4 relative z-10">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Alertas Activas</p>
                <div className="p-2.5 rounded-2xl bg-red-500/10 text-red-400 border border-red-500/20">
                  <Siren size={18} />
                </div>
              </div>
              <h3 className="text-4xl font-black tracking-tighter text-white relative z-10">{alerts.total}</h3>
              <div className="flex items-center gap-2 mt-3 relative z-10">
                {alerts.critical > 0 && (
                  <span className="text-[10px] font-black px-2.5 py-1 rounded-full bg-red-500/20 text-red-400 border border-red-500/30 animate-pulse">
                    {alerts.critical} CRITICAS
                  </span>
                )}
                <span className="text-xs font-bold text-slate-500">{alerts.unread} sin leer</span>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-[0.2em] text-red-400 relative z-10">Ver Alertas <ArrowRight size={12} /></span>
            </div>
            </Link>
          </AnimatedCard>

          {/* Sentimiento Redes */}
          <AnimatedCard index={1}>
            <Link href="/redes-sociales" className="block">
            <div className="relative bg-[#162036] border border-[#1e3054] rounded-[32px] p-6 overflow-hidden group hover:shadow-lg hover:shadow-emerald-500/10 transition-all duration-500 cursor-pointer hover:scale-[1.02]">
              <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/5 rounded-full blur-2xl group-hover:bg-emerald-500/10 transition-all" />
              <div className="flex justify-between items-start mb-4 relative z-10">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Sentimiento Redes</p>
                <div className="p-2.5 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  <TrendingUp size={18} />
                </div>
              </div>
              <h3 className="text-4xl font-black tracking-tighter text-white relative z-10">{sentimentPosPercent}%</h3>
              {/* Sentiment mini-bar */}
              <div className="flex items-center gap-1.5 mt-3 relative z-10">
                <div className="flex-1 h-2 rounded-full bg-[#0f1729] overflow-hidden flex">
                  <div className="h-full bg-emerald-500 rounded-l-full transition-all duration-700" style={{ width: `${sentimentPosPercent}%` }} />
                  <div className="h-full bg-slate-500 transition-all duration-700" style={{ width: `${sentimentNeuPercent}%` }} />
                  <div className="h-full bg-red-500 rounded-r-full transition-all duration-700" style={{ width: `${sentimentNegPercent}%` }} />
                </div>
              </div>
              <div className="flex items-center gap-3 mt-2 relative z-10">
                <span className="text-[10px] font-bold text-emerald-400">{sentimentPosPercent}% pos</span>
                <span className="text-[10px] font-bold text-slate-500">{sentimentNeuPercent}% neu</span>
                <span className="text-[10px] font-bold text-red-400">{sentimentNegPercent}% neg</span>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-[0.2em] text-emerald-400 relative z-10">Ver Sentimiento <ArrowRight size={12} /></span>
            </div>
            </Link>
          </AnimatedCard>

          {/* Dias para Eleccion */}
          <AnimatedCard index={2}>
            <Link href="/calendario" className="block">
            <div className="relative bg-[#162036] border border-[#1e3054] rounded-[32px] p-6 overflow-hidden group hover:shadow-lg hover:shadow-yellow-500/10 transition-all duration-500 cursor-pointer hover:scale-[1.02]">
              <div className="absolute top-0 right-0 w-32 h-32 bg-[#F2C94C]/5 rounded-full blur-2xl group-hover:bg-[#F2C94C]/10 transition-all" />
              <div className="flex justify-between items-start mb-4 relative z-10">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Dias para Eleccion</p>
                <div className="p-2.5 rounded-2xl bg-[#F2C94C]/10 text-[#F2C94C] border border-[#F2C94C]/20">
                  <Calendar size={18} />
                </div>
              </div>
              <h3 className="text-4xl font-black tracking-tighter text-white relative z-10">{calendar.daysToElection}</h3>
              <div className="flex items-center gap-2 mt-3 relative z-10">
                <span className={`text-[10px] font-black px-2.5 py-1 rounded-full border ${phaseColor.badge}`}>
                  {calendar.currentPhase}
                </span>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-[0.2em] text-[#F2C94C] relative z-10">Ver Calendario <ArrowRight size={12} /></span>
            </div>
            </Link>
          </AnimatedCard>

          {/* Modulos Activos */}
          <AnimatedCard index={3}>
            <Link href="/paloma-os/neural-center" className="block">
            <div className="relative bg-[#162036] border border-[#1e3054] rounded-[32px] p-6 overflow-hidden group hover:shadow-lg hover:shadow-cyan-500/10 transition-all duration-500 cursor-pointer hover:scale-[1.02]">
              <div className="absolute top-0 right-0 w-32 h-32 bg-cyan-500/5 rounded-full blur-2xl group-hover:bg-cyan-500/10 transition-all" />
              <div className="flex justify-between items-start mb-4 relative z-10">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Estado Plataforma</p>
                <div className="p-2.5 rounded-2xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                  <Radio size={18} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 mt-1 relative z-10">
                <StatusDot label="Alertas" online={alerts.total >= 0} />
                <StatusDot label="Social" online={social.totalMentions >= 0} />
                <StatusDot label="Fiscal" online={fiscal.contractsAnalyzed >= 0} />
                <StatusDot label="Legal" online={legal.activeAlerts >= 0} />
                <StatusDot label="Telegram" online={telegram.isOnline} />
                <StatusDot label="Briefs" online={brief.date !== ""} />
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-[0.2em] text-cyan-400 relative z-10">Ver Centro Neural <ArrowRight size={12} /></span>
            </div>
            </Link>
          </AnimatedCard>
        </div>

        {/* ============ MAIN GRID ROW 1 ============ */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 relative z-10">

          {/* Redes Sociales */}
          <AnimatedCard index={4} className="lg:col-span-2">
            <Link href="/redes-sociales" className="block h-full">
            <div className="relative bg-[#162036] border border-[#1e3054] rounded-[32px] p-8 overflow-hidden group hover:shadow-lg hover:shadow-cyan-500/10 transition-all duration-500 h-full cursor-pointer hover:scale-[1.01]">
              <div className="absolute -top-20 -right-20 w-60 h-60 bg-cyan-500/5 rounded-full blur-3xl" />
              <div className="flex items-center justify-between mb-6 relative z-10">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-blue-500/20 border border-cyan-500/20">
                    <Globe size={20} className="text-cyan-400" />
                  </div>
                  <div>
                    <h2 className="text-lg font-black text-white tracking-tight">Redes Sociales</h2>
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Ultimos 7 dias</p>
                  </div>
                </div>
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-400 flex items-center gap-1">
                  Ver Redes Sociales <ArrowRight size={12} />
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 relative z-10">
                {/* Mentions */}
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-2">Menciones Totales</p>
                  <p className="text-3xl font-black tracking-tighter text-white">{social.totalMentions.toLocaleString()}</p>
                  {/* Platform breakdown */}
                  <div className="flex flex-wrap gap-2 mt-4">
                    {Object.entries(social.platforms).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([plat, count]) => {
                      const pc = platformColors[plat] || { dot: "bg-slate-400", label: plat };
                      return (
                        <div key={plat} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0f1729] border border-[#1e3054]">
                          <span className={`w-2 h-2 rounded-full ${pc.dot}`} />
                          <span className="text-[10px] font-bold text-slate-400">{pc.label}</span>
                          <span className="text-[10px] font-black text-white">{count}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Sentiment breakdown */}
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-2">Distribucion Sentimiento</p>
                  <div className="space-y-3">
                    <SentimentBar label="Positivo" percent={sentimentPosPercent} color="bg-emerald-500" textColor="text-emerald-400" />
                    <SentimentBar label="Neutro" percent={sentimentNeuPercent} color="bg-slate-500" textColor="text-slate-400" />
                    <SentimentBar label="Negativo" percent={sentimentNegPercent} color="bg-red-500" textColor="text-red-400" />
                  </div>
                </div>
              </div>
            </div>
            </Link>
          </AnimatedCard>

          {/* Briefing Diario */}
          <AnimatedCard index={5}>
            <Link href="/briefs" className="block h-full">
            <div className={`relative bg-[#162036] border border-[#1e3054] rounded-[32px] p-8 overflow-hidden group hover:shadow-lg ${semaforoColor.glow} transition-all duration-500 h-full flex flex-col cursor-pointer hover:scale-[1.02]`}>
              <div className="absolute -top-20 -right-20 w-48 h-48 bg-[#4A7AE5]/5 rounded-full blur-3xl" />
              <div className="flex items-center justify-between mb-6 relative z-10">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-2xl bg-[#4A7AE5]/20 border border-[#4A7AE5]/20">
                    <Zap size={20} className="text-[#4A7AE5]" />
                  </div>
                  <div>
                    <h2 className="text-lg font-black text-white tracking-tight">Briefing Diario</h2>
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Ultimo brief</p>
                  </div>
                </div>
              </div>

              {/* Semaforo */}
              <div className="flex items-center gap-3 mb-4 relative z-10">
                <div className={`w-4 h-4 rounded-full ${semaforoColor.bg} shadow-lg ${semaforoColor.glow}`} />
                <span className={`text-sm font-black uppercase tracking-widest ${semaforoColor.text}`}>
                  {semaforoColor.label}
                </span>
              </div>

              <p className="text-sm text-slate-400 leading-relaxed flex-1 relative z-10 line-clamp-4">
                {brief.summary}
              </p>

              <span
                className="mt-6 inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-[#4A7AE5] relative z-10"
              >
                Ver Brief Completo <ArrowRight size={12} />
              </span>
            </div>
            </Link>
          </AnimatedCard>
        </div>

        {/* ============ MAIN GRID ROW 2 ============ */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 relative z-10">

          {/* Control Fiscal */}
          <AnimatedCard index={6}>
            <Link href="/agentes-control" className="block h-full">
            <div className="relative bg-[#162036] border border-[#1e3054] rounded-[32px] p-8 overflow-hidden group hover:shadow-lg hover:shadow-orange-500/10 transition-all duration-500 h-full cursor-pointer hover:scale-[1.02]">
              <div className="absolute -top-16 -right-16 w-40 h-40 bg-orange-500/5 rounded-full blur-3xl" />
              <div className="flex items-center gap-3 mb-6 relative z-10">
                <div className="p-3 rounded-2xl bg-orange-500/10 border border-orange-500/20">
                  <Landmark size={20} className="text-orange-400" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-white tracking-tight">Control Fiscal</h2>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Ultimas 24h</p>
                </div>
              </div>

              <div className="space-y-4 relative z-10">
                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#0f1729] border border-[#1e3054]">
                  <span className="text-xs font-bold text-slate-400">Contratos Analizados</span>
                  <span className="text-lg font-black text-white">{fiscal.contractsAnalyzed}</span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#0f1729] border border-[#1e3054]">
                  <span className="text-xs font-bold text-slate-400">Anomalias Detectadas</span>
                  <span className={`text-lg font-black ${fiscal.anomaliesCount > 0 ? "text-red-400" : "text-emerald-400"}`}>
                    {fiscal.anomaliesCount}
                  </span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#0f1729] border border-[#1e3054]">
                  <span className="text-xs font-bold text-slate-400">Alertas Fiscales</span>
                  <span className="text-lg font-black text-white">{fiscal.alertsCount}</span>
                </div>
              </div>

              <span className="mt-5 inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-orange-400 relative z-10">
                Ver Monitor Fiscal <ArrowRight size={12} />
              </span>
            </div>
            </Link>
          </AnimatedCard>

          {/* Agentes Juridicos */}
          <AnimatedCard index={7}>
            <Link href="/agentes-juridicos" className="block h-full">
            <div className="relative bg-[#162036] border border-[#1e3054] rounded-[32px] p-8 overflow-hidden group hover:shadow-lg hover:shadow-purple-500/10 transition-all duration-500 h-full cursor-pointer hover:scale-[1.02]">
              <div className="absolute -top-16 -right-16 w-40 h-40 bg-purple-500/5 rounded-full blur-3xl" />
              <div className="flex items-center gap-3 mb-6 relative z-10">
                <div className="p-3 rounded-2xl bg-purple-500/10 border border-purple-500/20">
                  <Scale size={20} className="text-purple-400" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-white tracking-tight">Agentes Juridicos</h2>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Estado actual</p>
                </div>
              </div>

              <div className="space-y-4 relative z-10">
                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#0f1729] border border-[#1e3054]">
                  <span className="text-xs font-bold text-slate-400">Alertas Legales</span>
                  <span className={`text-lg font-black ${legal.activeAlerts > 0 ? "text-amber-400" : "text-white"}`}>
                    {legal.activeAlerts}
                  </span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#0f1729] border border-[#1e3054]">
                  <span className="text-xs font-bold text-slate-400">Casos Activos</span>
                  <span className="text-lg font-black text-white">{legal.activeCases}</span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#0f1729] border border-[#1e3054]">
                  <span className="text-xs font-bold text-slate-400">Nivel de Riesgo</span>
                  <span className={`text-[10px] font-black uppercase px-3 py-1 rounded-full border ${
                    legal.riskLevel === "alto" ? "bg-red-500/20 text-red-400 border-red-500/30" :
                    legal.riskLevel === "medio" ? "bg-amber-500/20 text-amber-400 border-amber-500/30" :
                    "bg-emerald-500/20 text-emerald-400 border-emerald-500/30"
                  }`}>
                    {legal.riskLevel}
                  </span>
                </div>
              </div>

              <span className="mt-5 inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-purple-400 relative z-10">
                Ver Agentes Juridicos <ArrowRight size={12} />
              </span>
            </div>
            </Link>
          </AnimatedCard>

          {/* Mensajeria */}
          <AnimatedCard index={8}>
            <Link href="/telegram" className="block h-full">
            <div className="relative bg-[#162036] border border-[#1e3054] rounded-[32px] p-8 overflow-hidden group hover:shadow-lg hover:shadow-[#4A7AE5]/10 transition-all duration-500 h-full cursor-pointer hover:scale-[1.02]">
              <div className="absolute -top-16 -right-16 w-40 h-40 bg-[#4A7AE5]/5 rounded-full blur-3xl" />
              <div className="flex items-center gap-3 mb-6 relative z-10">
                <div className="p-3 rounded-2xl bg-[#4A7AE5]/10 border border-[#4A7AE5]/20">
                  <MessageCircle size={20} className="text-[#4A7AE5]" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-white tracking-tight">Mensajeria</h2>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Canales directos</p>
                </div>
              </div>

              <div className="space-y-4 relative z-10">
                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#0f1729] border border-[#1e3054]">
                  <div className="flex items-center gap-2">
                    <Send size={14} className="text-[#4A7AE5]" />
                    <span className="text-xs font-bold text-slate-400">Telegram Bot</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${telegram.isOnline ? "bg-emerald-500 shadow-lg shadow-emerald-500/50" : "bg-red-500"}`} />
                    <span className={`text-[10px] font-black uppercase ${telegram.isOnline ? "text-emerald-400" : "text-red-400"}`}>
                      {telegram.isOnline ? "Online" : "Offline"}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#0f1729] border border-[#1e3054]">
                  <span className="text-xs font-bold text-slate-400">Suscriptores</span>
                  <span className="text-lg font-black text-white">{telegram.subscribers}</span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#0f1729] border border-[#1e3054]">
                  <div className="flex items-center gap-2">
                    <MessageCircle size={14} className="text-emerald-500" />
                    <span className="text-xs font-bold text-slate-400">WhatsApp</span>
                  </div>
                  <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#4A7AE5]">
                    Conectar
                  </span>
                </div>
              </div>

              <span className="mt-5 inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-[#4A7AE5] relative z-10">
                Ver Mensajeria <ArrowRight size={12} />
              </span>
            </div>
            </Link>
          </AnimatedCard>
        </div>

        {/* ============ CALENDARIO ELECTORAL ============ */}
        <AnimatedCard index={9}>
          <Link href="/calendario" className="block">
          <div className="relative bg-[#162036] border border-[#1e3054] rounded-[32px] p-8 overflow-hidden group hover:shadow-lg hover:shadow-[#4A7AE5]/10 transition-all duration-500 cursor-pointer hover:scale-[1.005]">
            {/* Gradient top accent */}
            <div className={`absolute top-0 left-0 right-0 h-1 bg-gradient-to-r ${phaseColor.bg}`} />
            <div className="absolute -top-20 right-20 w-80 h-80 bg-[#4A7AE5]/3 rounded-full blur-[100px]" />

            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6 relative z-10">
              <div className="flex items-center gap-4">
                <div className="p-4 rounded-3xl bg-gradient-to-br from-[#4A7AE5]/20 to-cyan-500/20 border border-[#4A7AE5]/20">
                  <Calendar size={28} className="text-[#4A7AE5]" />
                </div>
                <div>
                  <h2 className="text-xl font-black text-white tracking-tight">Calendario Electoral</h2>
                  <p className="text-sm text-slate-400 font-medium">{calendar.electionDate}</p>
                </div>
              </div>

              <div className="flex items-center gap-4">
                <div className="text-right">
                  <p className="text-5xl font-black tracking-tighter text-white">{calendar.daysToElection}</p>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Dias restantes</p>
                </div>
                <span className={`text-[10px] font-black px-3 py-1.5 rounded-full border ${phaseColor.badge}`}>
                  {calendar.currentPhase}
                </span>
              </div>
            </div>

            {/* Progress bar */}
            <div className="mt-6 relative z-10">
              <div className="h-3 rounded-full bg-[#0f1729] border border-[#1e3054] overflow-hidden">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${phaseColor.bg} shadow-lg transition-all duration-1000`}
                  style={{ width: `${calendar.progress}%` }}
                />
              </div>
              <div className="flex justify-between mt-2">
                <span className="text-[10px] font-bold text-slate-600">Inicio</span>
                <span className="text-[10px] font-bold text-slate-600">{calendar.progress}% transcurrido</span>
                <span className="text-[10px] font-bold text-slate-600">Eleccion</span>
              </div>
            </div>

            {/* Milestones */}
            {calendar.nextMilestones.length > 0 && (
              <div className="flex flex-wrap gap-3 mt-5 relative z-10">
                {calendar.nextMilestones.map((m, i) => (
                  <div key={i} className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-[#0f1729] border border-[#1e3054]">
                    <span className={`w-2 h-2 rounded-full ${
                      m.severity === "critical" ? "bg-red-500" :
                      m.severity === "high" ? "bg-orange-500" :
                      m.severity === "medium" ? "bg-amber-500" :
                      "bg-[#4A7AE5]"
                    }`} />
                    <span className="text-xs font-bold text-slate-300">{m.name}</span>
                    {m.date && <span className="text-[10px] text-slate-500 font-medium">{m.date}</span>}
                  </div>
                ))}
              </div>
            )}

            <span className="mt-5 inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-[#4A7AE5] relative z-10">
              Ver Calendario Completo <ArrowRight size={12} />
            </span>
          </div>
          </Link>
        </AnimatedCard>

        {/* ============ QUICK NAVIGATION ============ */}
        <AnimatedCard index={10}>
          <div className="flex flex-wrap gap-3 relative z-10">
            <QuickNavButton href="/alertas" icon={<Siren size={16} />} label="Centro de Alertas" color="red" />
            <QuickNavButton href="/paloma-os" icon={<Bot size={16} />} label="Chat con Agentes" color="cyan" />
            <QuickNavButton href="/redes-sociales" icon={<Globe size={16} />} label="Redes Sociales" color="blue" />
            <QuickNavButton href="/agentes-control" icon={<Landmark size={16} />} label="Control Fiscal" color="orange" />
            <QuickNavButton href="/politico" icon={<Users size={16} />} label="Dashboard Politico" color="purple" />
            <QuickNavButton href="/territorio" icon={<Map size={16} />} label="Territorio" color="emerald" />
          </div>
        </AnimatedCard>
      </div>
    </PageTransition>
  );
}

/* ------------------------------------------------------------------ */
/*  Micro Components                                                   */
/* ------------------------------------------------------------------ */

function StatusDot({ label, online }: { label: string; online: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`w-2 h-2 rounded-full ${online ? "bg-emerald-500 shadow-sm shadow-emerald-500/50" : "bg-red-500"}`} />
      <span className="text-[10px] font-bold text-slate-400">{label}</span>
    </div>
  );
}

function SentimentBar({ label, percent, color, textColor }: { label: string; percent: number; color: string; textColor: string }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className={`text-[10px] font-black uppercase tracking-[0.15em] ${textColor}`}>{label}</span>
        <span className={`text-xs font-black ${textColor}`}>{percent}%</span>
      </div>
      <div className="h-2 rounded-full bg-[#0f1729] overflow-hidden">
        <div className={`h-full rounded-full ${color} transition-all duration-700`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

function QuickNavButton({ href, icon, label, color }: { href: string; icon: React.ReactNode; label: string; color: string }) {
  const colorMap: Record<string, string> = {
    red: "hover:shadow-red-500/20 hover:border-red-500/30 text-red-400",
    cyan: "hover:shadow-cyan-500/20 hover:border-cyan-500/30 text-cyan-400",
    blue: "hover:shadow-[#4A7AE5]/20 hover:border-[#4A7AE5]/30 text-[#4A7AE5]",
    orange: "hover:shadow-orange-500/20 hover:border-orange-500/30 text-orange-400",
    purple: "hover:shadow-purple-500/20 hover:border-purple-500/30 text-purple-400",
    emerald: "hover:shadow-emerald-500/20 hover:border-emerald-500/30 text-emerald-400",
  };

  return (
    <Link
      href={href}
      className={`flex items-center gap-2.5 px-5 py-3 rounded-full backdrop-blur-md bg-white/5 border border-white/10 hover:bg-white/10 hover:shadow-lg transition-all duration-300 group ${colorMap[color] || ""}`}
    >
      <span className="group-hover:scale-110 transition-transform">{icon}</span>
      <span className="text-xs font-black text-slate-300 uppercase tracking-widest">{label}</span>
    </Link>
  );
}
