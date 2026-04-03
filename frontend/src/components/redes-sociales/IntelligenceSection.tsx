"use client";

import { useEffect, useState } from "react";
import {
  Brain, Shield, Network, BarChart3, FileText, AlertTriangle,
  TrendingUp, TrendingDown, Minus, Eye, Heart, Frown, Angry,
  Zap, Meh, MessageCircleWarning, Bot, Users2, Target, Info,
} from "lucide-react";
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar,
  AreaChart, Area, Legend,
} from "recharts";
import { CANDIDATE_COLORS } from "./CandidateSelector";

interface Props {
  palomaUrl: string;
  hours: number;
}

// Colors
const EMOTION_COLORS: Record<string, string> = {
  joy: "#10B981", anger: "#EF4444", sadness: "#3B82F6",
  fear: "#8B5CF6", surprise: "#F59E0B", disgust: "#6B7280", others: "#94A3B8",
};
const EMOTION_ICONS: Record<string, typeof Heart> = {
  joy: Heart, anger: Angry, sadness: Frown, fear: Zap,
  surprise: Eye, disgust: Meh, others: Minus,
};
const STANCE_COLORS: Record<string, string> = {
  a_favor: "#10B981", en_contra: "#EF4444", neutral: "#6B7280", ambiguo: "#F59E0B",
};
const VOTER_COLORS: Record<string, string> = {
  movilizado_positivo: "#10B981", indignado_activo: "#EF4444",
  temeroso_pasivo: "#8B5CF6", apatico: "#6B7280",
  esperanzado: "#F59E0B", mixto: "#94A3B8",
};

type TabId = "sov" | "emotions" | "narratives" | "manipulation" | "influence" | "prediction";

const PRED_COLORS = CANDIDATE_COLORS;

export function IntelligenceSection({ palomaUrl, hours }: Props) {
  const [activeTab, setActiveTab] = useState<TabId>("sov");
  const [sovData, setSovData] = useState<any>(null);
  const [emotionsData, setEmotionsData] = useState<any>(null);
  const [narrativesData, setNarrativesData] = useState<any>(null);
  const [manipulationData, setManipulationData] = useState<any>(null);
  const [influenceData, setInfluenceData] = useState<any>(null);
  const [predictionData, setPredictionData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  // Fetch data for active tab
  useEffect(() => {
    setLoading(true);

    if (activeTab === "prediction") {
      // Prediction uses different endpoints
      Promise.all([
        fetch(`${palomaUrl}/api/prediction/electoral?days=30`).then((r) => r.json()),
        fetch(`${palomaUrl}/api/prediction/model-info`).then((r) => r.json()).catch(() => null),
      ])
        .then(([pred, model]) => {
          const latest = Array.isArray(pred) ? (pred.length > 0 ? pred[pred.length - 1] : null) : (pred.latest || pred);
          const history = Array.isArray(pred) ? pred : (pred.history || (latest ? [latest] : []));
          setPredictionData({ latest, history, model });
        })
        .catch(() => {})
        .finally(() => setLoading(false));
      return;
    }

    const endpoints: Record<string, string> = {
      sov: `/api/intelligence/sov?hours=${hours}`,
      emotions: `/api/intelligence/emotions?hours=${hours}`,
      narratives: `/api/intelligence/narratives?hours=${hours}&n_topics=8`,
      manipulation: `/api/intelligence/manipulation?hours=${hours}`,
      influence: `/api/intelligence/influence?hours=${hours}&top_n=20`,
    };
    fetch(`${palomaUrl}${endpoints[activeTab]}`)
      .then((r) => r.json())
      .then((data) => {
        if (activeTab === "sov") setSovData(data);
        else if (activeTab === "emotions") setEmotionsData(data);
        else if (activeTab === "narratives") setNarrativesData(data);
        else if (activeTab === "manipulation") setManipulationData(data);
        else if (activeTab === "influence") setInfluenceData(data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [activeTab, hours, palomaUrl]);

  const tabs = [
    { id: "sov" as const, label: "Share of Voice", icon: BarChart3, color: "#3B82F6" },
    { id: "emotions" as const, label: "Emociones & VAD", icon: Brain, color: "#8B5CF6" },
    { id: "narratives" as const, label: "Narrativas", icon: FileText, color: "#F59E0B" },
    { id: "manipulation" as const, label: "Manipulacion", icon: Shield, color: "#EF4444" },
    { id: "influence" as const, label: "Influencia", icon: Network, color: "#10B981" },
    { id: "prediction" as const, label: "Prediccion Electoral", icon: Target, color: "#D53F8C" },
  ];

  return (
    <div className="space-y-4">
      {/* Section header */}
      <div className="flex items-center gap-2">
        <div className="w-0.5 h-4 bg-violet-500 rounded-full" />
        <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500">
          Inteligencia Avanzada
        </h3>
        <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-500 border border-violet-500/20">
          NUEVO
        </span>
      </div>

      {/* Tab bar */}
      <div className="flex gap-2 overflow-x-auto pb-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                isActive
                  ? "text-white shadow-lg"
                  : "bg-white dark:bg-[#162036] text-campaign-text-sec dark:text-slate-400 border border-gray-100 dark:border-[#1e3054] hover:border-gray-300"
              }`}
              style={isActive ? { backgroundColor: tab.color } : {}}
            >
              <Icon size={14} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Content */}
      <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6 min-h-[300px]">
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <div className="animate-spin w-8 h-8 border-2 border-violet-500 border-t-transparent rounded-full" />
          </div>
        ) : (
          <>
            {activeTab === "sov" && <SOVContent data={sovData} />}
            {activeTab === "emotions" && <EmotionsContent data={emotionsData} />}
            {activeTab === "narratives" && <NarrativesContent data={narrativesData} />}
            {activeTab === "manipulation" && <ManipulationContent data={manipulationData} />}
            {activeTab === "influence" && <InfluenceContent data={influenceData} />}
            {activeTab === "prediction" && <PredictionContent data={predictionData} />}
          </>
        )}
      </div>
    </div>
  );
}

// ---- SOV Content ----
function SOVContent({ data }: { data: any }) {
  if (!data?.candidates?.length) return <EmptyState msg="Sin datos de Share of Voice" />;

  const chartData = data.candidates.slice(0, 10).map((c: any) => ({
    name: c.candidate_name?.split(" ").slice(0, 2).join(" ") || c.candidate_id,
    menciones: c.mention_count,
    sov: c.share_of_voice_pct,
    positive: c.positive_pct,
    negative: c.negative_pct,
  }));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-bold text-campaign-text dark:text-white">
          Participacion de Voz ({data.total_mentions} menciones)
        </h4>
      </div>

      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} layout="vertical" margin={{ left: 100 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e3054" />
            <XAxis type="number" tick={{ fontSize: 10 }} />
            <YAxis dataKey="name" type="category" tick={{ fontSize: 10 }} width={95} />
            <Tooltip
              contentStyle={{ background: "#162036", border: "1px solid #1e3054", borderRadius: 8, fontSize: 11 }}
              labelStyle={{ color: "#fff" }}
            />
            <Bar dataKey="menciones" fill="#3B82F6" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Candidate cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
        {data.candidates.slice(0, 8).map((c: any) => (
          <div key={c.candidate_id} className="bg-gray-50 dark:bg-[#1a2744] rounded-xl p-3 border border-gray-100 dark:border-[#1e3054]">
            <p className="text-[10px] font-bold text-campaign-text dark:text-slate-300 truncate">
              {c.candidate_name}
            </p>
            <p className="text-lg font-black text-campaign-text dark:text-white">{c.share_of_voice_pct}%</p>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-[9px] text-emerald-500 font-bold">+{c.positive_pct}%</span>
              <span className="text-[9px] text-red-500 font-bold">-{c.negative_pct}%</span>
              <span className="text-[9px] text-campaign-text-sec dark:text-slate-500">{c.mention_count} men.</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---- Emotions Content ----
function EmotionsContent({ data }: { data: any }) {
  if (!data) return <EmptyState msg="Sin datos de emociones" />;

  const emotionData = Object.entries(data.emotion_distribution || {}).map(([name, count]) => ({
    name, value: count as number, color: EMOTION_COLORS[name] || "#94A3B8",
  }));

  const voterData = Object.entries(data.voter_profiles || {}).map(([name, count]) => ({
    name: name.replace(/_/g, " "), value: count as number, color: VOTER_COLORS[name] || "#94A3B8",
  }));

  const vad = data.avg_vad || { valence: 0, arousal: 0, dominance: 0 };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Emotion pie */}
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500 mb-3">
            Distribucion de Emociones
          </h4>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={emotionData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={70} label={({ name, percent }) => `${name} ${((percent ?? 0) * 100).toFixed(0)}%`} labelLine={false}>
                  {emotionData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* VAD Radar */}
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500 mb-3">
            Modelo VAD del Votante
          </h4>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={[
                { metric: "Valencia", value: (vad.valence + 1) / 2 },
                { metric: "Activacion", value: vad.arousal },
                { metric: "Dominancia", value: vad.dominance },
              ]}>
                <PolarGrid stroke="#1e3054" />
                <PolarAngleAxis dataKey="metric" tick={{ fontSize: 10 }} />
                <PolarRadiusAxis domain={[0, 1]} tick={false} />
                <Radar dataKey="value" stroke="#8B5CF6" fill="#8B5CF6" fillOpacity={0.3} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Voter profiles */}
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500 mb-3">
            Perfiles del Votante
          </h4>
          <div className="space-y-2">
            {voterData.sort((a, b) => b.value - a.value).map((v) => (
              <div key={v.name} className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full" style={{ backgroundColor: v.color }} />
                <span className="text-xs text-campaign-text dark:text-slate-300 flex-1 capitalize">{v.name}</span>
                <span className="text-xs font-bold text-campaign-text dark:text-white">{v.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Hate speech + irony stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Analizado" value={data.total_analyzed || 0} color="#3B82F6" />
        <StatCard label="Hate Speech" value={`${data.hate_speech_pct || 0}%`} color="#EF4444" />
        <StatCard label="Ironia" value={`${data.ironic_pct || 0}%`} color="#F59E0B" />
        <StatCard label="Valencia" value={vad.valence?.toFixed(2)} color={vad.valence >= 0 ? "#10B981" : "#EF4444"} />
      </div>
    </div>
  );
}

// ---- Narratives Content ----
function NarrativesContent({ data }: { data: any }) {
  const narratives = data?.narratives || [];
  if (!narratives.length) return <EmptyState msg="Sin narrativas detectadas" />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-bold text-campaign-text dark:text-white">
          Narrativas Detectadas ({data.method || "auto"})
        </h4>
      </div>

      <div className="space-y-3">
        {narratives.slice(0, 8).map((n: any, i: number) => (
          <div key={i} className="bg-gray-50 dark:bg-[#1a2744] rounded-xl p-4 border border-gray-100 dark:border-[#1e3054]">
            <div className="flex items-center justify-between mb-2">
              <h5 className="text-xs font-bold text-campaign-text dark:text-white">
                #{i + 1} {n.label}
              </h5>
              <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-500">
                {n.document_count} docs
              </span>
            </div>
            <div className="flex flex-wrap gap-1 mb-2">
              {(n.keywords || []).slice(0, 6).map((kw: string, j: number) => (
                <span key={j} className="text-[9px] px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">
                  {kw}
                </span>
              ))}
            </div>
            {n.example_texts?.[0] && (
              <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 line-clamp-2 italic">
                &ldquo;{n.example_texts[0].slice(0, 150)}...&rdquo;
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---- Manipulation Content ----
function ManipulationContent({ data }: { data: any }) {
  if (!data) return <EmptyState msg="Sin datos de manipulacion" />;

  const summary = data.summary || {};
  const allAlerts = [
    ...(data.coordinated_posting || []),
    ...(data.coordinated_sharing || []),
    ...(data.astroturfing || []),
  ];
  const bots = data.bot_scores || [];

  return (
    <div className="space-y-6">
      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Comentarios Analizados" value={summary.total_comments_analyzed || 0} color="#3B82F6" />
        <StatCard label="Alertas Totales" value={summary.total_alerts || 0} color={summary.total_alerts > 0 ? "#EF4444" : "#10B981"} />
        <StatCard label="Alta Severidad" value={summary.high_severity || 0} color="#EF4444" />
        <StatCard label="Bots Sospechosos" value={summary.suspected_bots || 0} color="#F59E0B" />
      </div>

      {/* Alerts */}
      {allAlerts.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-red-400">Alertas de Manipulacion</h4>
          {allAlerts.slice(0, 5).map((alert: any, i: number) => (
            <div key={i} className="bg-red-500/5 border border-red-500/20 rounded-xl p-3">
              <div className="flex items-center gap-2 mb-1">
                <AlertTriangle size={12} className="text-red-400" />
                <span className="text-[10px] font-bold text-red-400 uppercase">{alert.alert_type}</span>
                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-red-500/10 text-red-400 border border-red-500/20">
                  {alert.severity}
                </span>
              </div>
              <p className="text-xs text-campaign-text dark:text-slate-300">{alert.description}</p>
              {alert.accounts?.length > 0 && (
                <p className="text-[9px] text-campaign-text-sec dark:text-slate-500 mt-1">
                  Cuentas: {alert.accounts.slice(0, 5).join(", ")}
                  {alert.accounts.length > 5 && ` +${alert.accounts.length - 5} mas`}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Bot scores */}
      {bots.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-yellow-400">Cuentas Sospechosas de Bot</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {bots.slice(0, 6).map((bot: any, i: number) => (
              <div key={i} className="flex items-center gap-3 bg-gray-50 dark:bg-[#1a2744] rounded-xl p-3 border border-gray-100 dark:border-[#1e3054]">
                <Bot size={14} className={bot.is_likely_bot ? "text-red-400" : "text-yellow-400"} />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-campaign-text dark:text-white truncate">{bot.author}</p>
                  <p className="text-[9px] text-campaign-text-sec dark:text-slate-500">
                    {bot.indicators?.slice(0, 2).join(" | ")}
                  </p>
                </div>
                <div className="text-right">
                  <p className={`text-sm font-black ${bot.bot_score > 0.6 ? "text-red-400" : "text-yellow-400"}`}>
                    {(bot.bot_score * 100).toFixed(0)}%
                  </p>
                  <p className="text-[8px] text-campaign-text-sec dark:text-slate-500">{bot.post_count} posts</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {allAlerts.length === 0 && bots.length === 0 && (
        <div className="text-center py-8">
          <Shield size={32} className="text-emerald-400 mx-auto mb-2" />
          <p className="text-sm font-bold text-emerald-400">Sin manipulacion detectada</p>
          <p className="text-xs text-campaign-text-sec dark:text-slate-500">El ecosistema parece saludable en este periodo</p>
        </div>
      )}
    </div>
  );
}

// ---- Influence Content ----
function InfluenceContent({ data }: { data: any }) {
  if (!data) return <EmptyState msg="Sin datos de influencia" />;

  const influencers = data.top_influencers || [];
  const echoChambers = data.echo_chambers || [];
  const bridges = data.bridge_accounts || [];
  const stats = data.stats || {};

  return (
    <div className="space-y-6">
      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Nodos" value={stats.total_nodes || 0} color="#3B82F6" />
        <StatCard label="Conexiones" value={stats.total_edges || 0} color="#10B981" />
        <StatCard label="Comunidades" value={stats.communities_count || 0} color="#8B5CF6" />
        <StatCard label="Densidad" value={(stats.density || 0).toFixed(4)} color="#F59E0B" />
      </div>

      {/* Top influencers */}
      {influencers.length > 0 && (
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-400 mb-3">Top Influenciadores</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {influencers.slice(0, 8).map((inf: any, i: number) => (
              <div key={i} className="flex items-center gap-3 bg-gray-50 dark:bg-[#1a2744] rounded-xl p-3 border border-gray-100 dark:border-[#1e3054]">
                <div className="w-6 h-6 rounded-full bg-emerald-500/20 flex items-center justify-center text-[9px] font-black text-emerald-400">
                  {i + 1}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-campaign-text dark:text-white truncate">{inf.label}</p>
                  <p className="text-[9px] text-campaign-text-sec dark:text-slate-500">
                    {inf.metrics?.post_count || 0} posts | {inf.metrics?.total_engagement || 0} engagement
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-black text-emerald-400">
                    {((inf.metrics?.influence_score || 0) * 100).toFixed(0)}
                  </p>
                  <p className="text-[8px] text-campaign-text-sec dark:text-slate-500">score</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Echo chambers */}
      {echoChambers.filter((e: any) => e.is_echo_chamber).length > 0 && (
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-red-400 mb-3">
            Echo Chambers Detectadas
          </h4>
          {echoChambers.filter((e: any) => e.is_echo_chamber).map((ec: any, i: number) => (
            <div key={i} className="bg-red-500/5 border border-red-500/20 rounded-xl p-3 mb-2">
              <p className="text-xs font-bold text-campaign-text dark:text-white">
                Comunidad #{ec.community_id} ({ec.size} miembros)
              </p>
              <p className="text-[10px] text-campaign-text-sec dark:text-slate-400">
                Homogeneidad: {(ec.sentiment_homogeneity * 100).toFixed(0)}% |
                Sentimiento promedio: {ec.avg_sentiment > 0 ? "Positivo" : ec.avg_sentiment < 0 ? "Negativo" : "Neutral"}
              </p>
              <p className="text-[9px] text-campaign-text-sec dark:text-slate-500 mt-1">
                Top: {ec.top_members?.slice(0, 3).join(", ")}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Bridges */}
      {bridges.length > 0 && (
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-blue-400 mb-3">Cuentas Puente</h4>
          <div className="flex flex-wrap gap-2">
            {bridges.slice(0, 10).map((b: any, i: number) => (
              <span key={i} className="text-[10px] font-bold px-2 py-1 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">
                {b.label} ({(b.metrics?.betweenness * 100).toFixed(1)}%)
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ---- Helpers ----
function StatCard({ label, value, color }: { label: string; value: string | number; color: string }) {
  return (
    <div className="bg-gray-50 dark:bg-[#1a2744] rounded-xl p-3 border border-gray-100 dark:border-[#1e3054] text-center">
      <p className="text-lg font-black" style={{ color }}>{value}</p>
      <p className="text-[9px] font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">{label}</p>
    </div>
  );
}

// ---- Prediction Content ----

function PredictionContent({ data }: { data: any }) {
  if (!data?.latest) return <EmptyState msg="Sin datos de prediccion electoral" />;

  const { latest, history, model } = data;
  const predictions = latest.predictions
    ? [...latest.predictions].sort((a: any, b: any) => b.vote_share - a.vote_share)
    : [];

  // Previous day change
  const prevPredictions = history?.length >= 2 ? history[history.length - 2]?.predictions : null;
  const prevMap: Record<string, number> = {};
  if (prevPredictions) prevPredictions.forEach((p: any) => { prevMap[p.candidate_id] = p.vote_share; });

  // Area chart data
  const allCandidateIds = new Set<string>();
  (history || []).forEach((h: any) => h.predictions?.forEach((p: any) => allCandidateIds.add(p.candidate_id)));
  const areaData = (history || [])
    .map((h: any) => {
      const point: Record<string, number | string> = { date: h.date };
      h.predictions?.forEach((p: any) => { point[p.candidate_id] = +p.vote_share.toFixed(2); });
      return point;
    })
    .sort((a: any, b: any) => String(a.date).localeCompare(String(b.date)));
  const candidateIds = Array.from(allCandidateIds);

  const fmt = (n: number) => n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : String(n);

  return (
    <div className="space-y-6">
      {/* Ranking Electoral */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold text-campaign-text dark:text-white">Ranking Electoral</h2>
          <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">{latest.date}</span>
        </div>
        <div className="space-y-3">
          {predictions.map((p: any, idx: number) => {
            const change = prevMap[p.candidate_id] !== undefined
              ? +(p.vote_share - prevMap[p.candidate_id]).toFixed(2)
              : null;
            return (
              <div key={p.candidate_id} className="flex items-center gap-3">
                <span className="w-5 text-xs font-mono text-campaign-text-sec dark:text-slate-500 text-right">
                  {idx + 1}
                </span>
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: PRED_COLORS[p.candidate_id] || "#3182CE" }}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-semibold text-campaign-text dark:text-white truncate">
                      {p.candidate_name || p.candidate_id.replace(/_/g, " ")}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-campaign-text dark:text-white">
                        {p.vote_share.toFixed(1)}%
                      </span>
                      {change !== null && (
                        <span className={`flex items-center gap-0.5 text-[10px] font-bold ${
                          change > 0 ? "text-green-500" : change < 0 ? "text-red-500" : "text-gray-400"
                        }`}>
                          {change > 0 ? <TrendingUp size={10} /> : change < 0 ? <TrendingDown size={10} /> : <Minus size={10} />}
                          {change > 0 ? "+" : ""}{change.toFixed(1)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="w-full h-2 bg-gray-100 dark:bg-[#0f1729] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.min(p.vote_share * 2, 100)}%`,
                        backgroundColor: PRED_COLORS[p.candidate_id] || "#3182CE",
                      }}
                    />
                  </div>
                  <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
                    IC: {p.confidence_low.toFixed(1)}% - {p.confidence_high.toFixed(1)}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Trend Chart */}
      {areaData.length > 1 && (
        <div>
          <h2 className="text-sm font-bold text-campaign-text dark:text-white mb-4">Tendencia Electoral</h2>
          <ResponsiveContainer width="100%" height={320}>
            <AreaChart data={areaData} margin={{ left: 10, right: 10, top: 5, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e3054" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#718096" }} tickFormatter={(v) => String(v).slice(5)} />
              <YAxis tick={{ fontSize: 11, fill: "#718096" }} tickFormatter={(v) => v + "%"} />
              <Tooltip
                contentStyle={{ backgroundColor: "#162036", border: "1px solid #1e3054", borderRadius: "12px", fontSize: "12px", color: "#fff" }}
                formatter={((value: any, name: any) => [Number(value).toFixed(1) + "%", String(name).replace(/_/g, " ")]) as any}
              />
              <Legend wrapperStyle={{ fontSize: "10px" }} formatter={(value) => value.replace(/_/g, " ")} />
              {candidateIds.map((cid) => (
                <Area
                  key={cid}
                  type="monotone"
                  dataKey={cid}
                  stroke={PRED_COLORS[cid] || "#3182CE"}
                  fill={PRED_COLORS[cid] || "#3182CE"}
                  fillOpacity={0.08}
                  strokeWidth={2}
                  dot={false}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Model Info */}
      {(model || latest.model_version) && (
        <div className="border-t border-gray-100 dark:border-[#1e3054] pt-4">
          <div className="flex items-center gap-2 mb-3">
            <Info size={14} className="text-campaign-primary" />
            <h2 className="text-sm font-bold text-campaign-text dark:text-white">Modelo</h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <span className="text-campaign-text-sec dark:text-slate-500">Version</span>
              <p className="font-semibold text-campaign-text dark:text-white mt-0.5">
                {latest.model_version || model?.model_version || "N/A"}
              </p>
            </div>
            {model?.training_samples !== undefined && (
              <div>
                <span className="text-campaign-text-sec dark:text-slate-500">Training Samples</span>
                <p className="font-semibold text-campaign-text dark:text-white mt-0.5">{fmt(model.training_samples)}</p>
              </div>
            )}
            {latest.polling_anchor && (
              <>
                <div>
                  <span className="text-campaign-text-sec dark:text-slate-500">Polling Source</span>
                  <p className="font-semibold text-campaign-text dark:text-white mt-0.5">{latest.polling_anchor.source || "N/A"}</p>
                </div>
                <div>
                  <span className="text-campaign-text-sec dark:text-slate-500">Blend Ratio</span>
                  <p className="font-semibold text-campaign-text dark:text-white mt-0.5">{(latest.polling_anchor.blend_ratio * 100).toFixed(0)}%</p>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function EmptyState({ msg }: { msg: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12">
      <Brain size={32} className="text-campaign-text-sec/30 mb-2" />
      <p className="text-xs text-campaign-text-sec dark:text-slate-500">{msg}</p>
      <p className="text-[10px] text-campaign-text-sec/60 dark:text-slate-600 mt-1">Los datos se generan conforme se recolectan menciones</p>
    </div>
  );
}
