"use client";

import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  LineChart, Line, Legend,
} from "recharts";
import type { SentimentAggregate } from "@/types/social-media";

const PLATFORM_COLORS: Record<string, string> = {
  twitter: "#1DA1F2",
  instagram: "#E4405F",
  facebook: "#1877F2",
  tiktok: "#00F2EA",
  youtube: "#FF0000",
  linkedin: "#0A66C2",
  unknown: "#6B7280",
  news: "#8B5CF6",
};

const PLATFORM_LABELS: Record<string, string> = {
  twitter: "X",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  unknown: "Web",
  news: "Noticias",
};

const COLORS = {
  positive: "#10B981",
  negative: "#EF4444",
  neutral: "#6B7280",
};

interface SentimentDonutProps {
  positive: number;
  negative: number;
  neutral: number;
  onSliceClick?: (sentiment: "positive" | "negative" | "neutral") => void;
}

export function SentimentDonut({ positive, negative, neutral, onSliceClick }: SentimentDonutProps) {
  // Usamos `sentKey` en vez de `key` para evitar conflicto con la prop reservada de React.
  const data = [
    { name: "Positivo", sentKey: "positive" as const, value: positive, color: COLORS.positive },
    { name: "Negativo", sentKey: "negative" as const, value: negative, color: COLORS.negative },
    { name: "Neutro", sentKey: "neutral" as const, value: neutral, color: COLORS.neutral },
  ].filter((d) => d.value > 0);

  const total = positive + negative + neutral;

  if (total === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-campaign-text-sec dark:text-slate-500">
        Sin datos
      </div>
    );
  }

  return (
    <div className="relative">
      <ResponsiveContainer width="100%" height={200}>
        <PieChart>
          <Pie
            data={data}
            cx="50%"
            cy="50%"
            innerRadius={55}
            outerRadius={80}
            paddingAngle={3}
            dataKey="value"
            onClick={(payload) => {
              const k = (payload as unknown as { sentKey?: "positive" | "negative" | "neutral" })?.sentKey;
              if (onSliceClick && k) onSliceClick(k);
            }}
            style={onSliceClick ? { cursor: "pointer" } : undefined}
          >
            {data.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip
            formatter={(value, name) => [
              `${value} (${((Number(value) / total) * 100).toFixed(0)}%)`,
              String(name),
            ]}
            contentStyle={{
              backgroundColor: "#162036",
              border: "1px solid #1e3054",
              borderRadius: "12px",
              fontSize: "12px",
            }}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="text-center">
          <span className="text-2xl font-black text-campaign-text dark:text-white">{total}</span>
          <br />
          <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">menciones</span>
        </div>
      </div>
    </div>
  );
}

interface PlatformBarProps {
  data: Array<{ platform: string; positive: number; negative: number; neutral: number }>;
  onBarClick?: (platform: string, sentiment?: "positive" | "negative" | "neutral") => void;
}

export function PlatformBar({ data, onBarClick }: PlatformBarProps) {
  if (!data.length) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-campaign-text-sec dark:text-slate-500">
        Sin datos
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={250}>
      <BarChart
        data={data}
        layout="vertical"
        onClick={(e) => {
          const payload = (e as unknown as { activePayload?: Array<{ payload: { platform: string } }> })?.activePayload;
          const plat = payload?.[0]?.payload?.platform;
          if (plat && onBarClick) onBarClick(plat);
        }}
        style={onBarClick ? { cursor: "pointer" } : undefined}
      >
        <CartesianGrid strokeDasharray="3 3" stroke="#1e3054" />
        <XAxis type="number" tick={{ fill: "#64748b", fontSize: 11 }} />
        <YAxis
          dataKey="platform"
          type="category"
          tick={{ fill: "#94a3b8", fontSize: 11 }}
          width={80}
        />
        <Tooltip
          contentStyle={{
            backgroundColor: "#162036",
            border: "1px solid #1e3054",
            borderRadius: "12px",
            fontSize: "12px",
          }}
        />
        <Bar
          dataKey="positive"
          stackId="a"
          fill={COLORS.positive}
          name="Positivo"
          onClick={(p) => {
            const plat = (p as unknown as { platform?: string })?.platform;
            if (onBarClick && plat) onBarClick(plat, "positive");
          }}
        />
        <Bar
          dataKey="neutral"
          stackId="a"
          fill={COLORS.neutral}
          name="Neutro"
          onClick={(p) => {
            const plat = (p as unknown as { platform?: string })?.platform;
            if (onBarClick && plat) onBarClick(plat, "neutral");
          }}
        />
        <Bar
          dataKey="negative"
          stackId="a"
          fill={COLORS.negative}
          name="Negativo"
          onClick={(p) => {
            const plat = (p as unknown as { platform?: string })?.platform;
            if (onBarClick && plat) onBarClick(plat, "negative");
          }}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

interface SentimentTrendProps {
  data: SentimentAggregate[];
}

export function SentimentTrend({ data }: SentimentTrendProps) {
  if (!data.length) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-campaign-text-sec dark:text-slate-500">
        Sin datos historicos
      </div>
    );
  }

  const chartData = data.map((d) => ({
    date: new Date(d.date).toLocaleDateString("es-CO", { month: "short", day: "numeric" }),
    Positivo: d.positive_pct,
    Negativo: d.negative_pct,
    Neutro: d.neutral_pct,
    total: d.total,
  }));

  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={chartData}>
        <CartesianGrid strokeDasharray="3 3" stroke="#1e3054" />
        <XAxis dataKey="date" tick={{ fill: "#64748b", fontSize: 11 }} />
        <YAxis tick={{ fill: "#64748b", fontSize: 11 }} unit="%" domain={[0, 100]} />
        <Tooltip
          contentStyle={{
            backgroundColor: "#162036",
            border: "1px solid #1e3054",
            borderRadius: "12px",
            fontSize: "12px",
          }}
          formatter={(value, name) => [`${Number(value).toFixed(1)}%`, String(name)]}
        />
        <Legend wrapperStyle={{ fontSize: "11px" }} />
        <Line type="monotone" dataKey="Positivo" stroke={COLORS.positive} strokeWidth={2} dot={{ r: 3 }} />
        <Line type="monotone" dataKey="Negativo" stroke={COLORS.negative} strokeWidth={2} dot={{ r: 3 }} />
        <Line type="monotone" dataKey="Neutro" stroke={COLORS.neutral} strokeWidth={2} dot={{ r: 3 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

/* ─── Platform Rings Grid ─── */

interface PlatformRingsGridProps {
  data: Record<string, { positive: number; negative: number; neutral: number }>;
}

export function PlatformRingsGrid({ data }: PlatformRingsGridProps) {
  const entries = Object.entries(data).filter(
    ([, v]) => v.positive + v.negative + v.neutral > 0
  );

  if (entries.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-sm text-campaign-text-sec dark:text-slate-500">
        Sin datos por plataforma
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
      {entries.map(([platform, counts]) => {
        const total = counts.positive + counts.negative + counts.neutral;
        const platColor = PLATFORM_COLORS[platform] || "#6B7280";
        const platLabel = PLATFORM_LABELS[platform] || platform;
        const ringData = [
          { name: "Pos", value: counts.positive, color: COLORS.positive },
          { name: "Neg", value: counts.negative, color: COLORS.negative },
          { name: "Neu", value: counts.neutral, color: COLORS.neutral },
        ].filter((d) => d.value > 0);

        return (
          <div
            key={platform}
            className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-3 flex flex-col items-center"
            style={{ borderTopColor: platColor, borderTopWidth: "2px" }}
          >
            {/* Platform label */}
            <div className="flex items-center gap-1.5 mb-1">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: platColor }}
              />
              <span className="text-[11px] font-black text-campaign-text dark:text-slate-300">
                {platLabel}
              </span>
            </div>

            {/* Mini ring */}
            <div className="relative">
              <ResponsiveContainer width={96} height={96}>
                <PieChart>
                  <Pie
                    data={ringData}
                    cx="50%"
                    cy="50%"
                    innerRadius={28}
                    outerRadius={42}
                    paddingAngle={3}
                    dataKey="value"
                    strokeWidth={0}
                  >
                    {ringData.map((entry, i) => (
                      <Cell key={`cell-${i}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value, name) => [
                      `${value} (${((Number(value) / total) * 100).toFixed(0)}%)`,
                      String(name),
                    ]}
                    contentStyle={{
                      backgroundColor: "#162036",
                      border: "1px solid #1e3054",
                      borderRadius: "8px",
                      fontSize: "10px",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <span className="text-sm font-black text-campaign-text dark:text-white">
                  {total}
                </span>
              </div>
            </div>

            {/* Counts row */}
            <div className="flex gap-2 mt-1">
              <span className="text-[9px] font-bold text-emerald-400">{counts.positive}</span>
              <span className="text-[9px] font-bold text-red-400">{counts.negative}</span>
              <span className="text-[9px] font-bold text-gray-400">{counts.neutral}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
