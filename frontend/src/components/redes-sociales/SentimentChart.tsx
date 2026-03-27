"use client";

import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  LineChart, Line, Legend,
} from "recharts";
import type { SentimentAggregate } from "@/types/social-media";

const COLORS = {
  positive: "#10B981",
  negative: "#EF4444",
  neutral: "#6B7280",
};

interface SentimentDonutProps {
  positive: number;
  negative: number;
  neutral: number;
}

export function SentimentDonut({ positive, negative, neutral }: SentimentDonutProps) {
  const data = [
    { name: "Positivo", value: positive, color: COLORS.positive },
    { name: "Negativo", value: negative, color: COLORS.negative },
    { name: "Neutro", value: neutral, color: COLORS.neutral },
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
}

export function PlatformBar({ data }: PlatformBarProps) {
  if (!data.length) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-campaign-text-sec dark:text-slate-500">
        Sin datos
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={250}>
      <BarChart data={data} layout="vertical">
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
        <Bar dataKey="positive" stackId="a" fill={COLORS.positive} name="Positivo" />
        <Bar dataKey="neutral" stackId="a" fill={COLORS.neutral} name="Neutro" />
        <Bar dataKey="negative" stackId="a" fill={COLORS.negative} name="Negativo" />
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
