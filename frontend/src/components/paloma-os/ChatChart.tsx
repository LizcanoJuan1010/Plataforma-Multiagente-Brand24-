"use client";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Cell,
} from "recharts";

// ─── Types matching the backend chart_config structure ───

interface ChartDataset {
  label: string;
  data: number[];
  backgroundColor?: string | string[];
  borderColor?: string | string[];
  borderWidth?: number;
  fill?: boolean;
  tension?: number;
  pointRadius?: number;
  pointBackgroundColor?: string;
}

interface ChartConfig {
  type: string;
  data: {
    labels: string[];
    datasets: ChartDataset[];
  };
  options?: {
    plugins?: {
      title?: { display?: boolean; text?: string };
      legend?: { position?: string };
    };
    scales?: Record<string, unknown>;
  };
}

// ─── Default colors ───

const COLORS = [
  "#3B82F6", "#10B981", "#F59E0B", "#8B5CF6", "#EF4444",
  "#38BDF8", "#F43F5E", "#A855F7", "#14B8A6", "#FB923C",
];

// ─── Custom Tooltip ───

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-[#1e3054] bg-[#0B1120] px-3 py-2 text-xs shadow-xl">
      <p className="font-bold text-slate-300 mb-1">{label}</p>
      {payload.map((p: any, i: number) => (
        <div key={i} className="flex items-center gap-2">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: p.color }}
          />
          <span className="text-slate-400">{p.name}:</span>
          <span className="font-bold text-white">{p.value}</span>
        </div>
      ))}
    </div>
  );
}

// ─── Main Component ───

interface ChatChartProps {
  config: ChartConfig;
}

export function ChatChart({ config }: ChatChartProps) {
  const { type, data, options } = config;
  const title = options?.plugins?.title?.text || "";
  const labels = data?.labels || [];
  const datasets = data?.datasets || [];

  if (!labels.length || !datasets.length) {
    return (
      <div className="text-xs text-slate-500 italic py-2">
        Datos insuficientes para generar la grafica.
      </div>
    );
  }

  // Convert Chart.js format → recharts format
  // recharts expects: [{ name: "Label1", serie1: val, serie2: val }, ...]
  const rechartsData = labels.map((label, i) => {
    const point: Record<string, string | number> = { name: label };
    datasets.forEach((ds, di) => {
      point[ds.label || `Serie ${di + 1}`] = ds.data[i] ?? 0;
    });
    return point;
  });

  return (
    <div className="my-3 rounded-xl border border-[#1e3054] bg-[#080E1A] overflow-hidden">
      {/* Title */}
      {title && (
        <div className="px-4 py-2.5 border-b border-[#1e3054] bg-[#0a1628]">
          <p className="text-xs font-bold text-slate-300">{title}</p>
        </div>
      )}

      {/* Chart */}
      <div className="px-3 py-4" style={{ height: 280 }}>
        <ResponsiveContainer width="100%" height="100%">
          {renderChart(type, rechartsData, datasets, labels)}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ─── Chart Renderers ───

function renderChart(
  type: string,
  data: Record<string, string | number>[],
  datasets: ChartDataset[],
  labels: string[],
): React.ReactElement {
  switch (type) {
    case "bar":
      return (
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e3054" />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 10, fill: "#64748b" }}
            axisLine={{ stroke: "#1e3054" }}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 10, fill: "#64748b" }}
            axisLine={{ stroke: "#1e3054" }}
            tickLine={false}
          />
          <Tooltip content={<ChartTooltip />} />
          <Legend
            wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
          />
          {datasets.map((ds, i) => (
            <Bar
              key={ds.label}
              dataKey={ds.label || `Serie ${i + 1}`}
              fill={typeof ds.backgroundColor === "string" ? ds.backgroundColor : COLORS[i % COLORS.length] + "66"}
              stroke={typeof ds.borderColor === "string" ? ds.borderColor : COLORS[i % COLORS.length]}
              strokeWidth={1}
              radius={[3, 3, 0, 0]}
            />
          ))}
        </BarChart>
      );

    case "line":
      return (
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e3054" />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 10, fill: "#64748b" }}
            axisLine={{ stroke: "#1e3054" }}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 10, fill: "#64748b" }}
            axisLine={{ stroke: "#1e3054" }}
            tickLine={false}
          />
          <Tooltip content={<ChartTooltip />} />
          <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
          {datasets.map((ds, i) => (
            <Line
              key={ds.label}
              type="monotone"
              dataKey={ds.label || `Serie ${i + 1}`}
              stroke={typeof ds.borderColor === "string" ? ds.borderColor : COLORS[i % COLORS.length]}
              strokeWidth={2}
              dot={{ r: 3, fill: typeof ds.borderColor === "string" ? ds.borderColor : COLORS[i % COLORS.length] }}
              activeDot={{ r: 5 }}
            />
          ))}
        </LineChart>
      );

    case "pie":
    case "doughnut":
    case "polarArea":
      return (
        <PieChart>
          <Tooltip content={<ChartTooltip />} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          {datasets.map((ds, di) => (
            <Pie
              key={di}
              data={labels.map((label, i) => ({
                name: label,
                value: ds.data[i] ?? 0,
              }))}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={type === "doughnut" ? "45%" : 0}
              outerRadius="75%"
              strokeWidth={1}
              label={(props: any) =>
                `${props.name ?? ""}: ${((props.percent ?? 0) * 100).toFixed(0)}%`
              }
              labelLine={{ stroke: "#475569" }}
            >
              {labels.map((_, i) => (
                <Cell
                  key={i}
                  fill={COLORS[i % COLORS.length] + "99"}
                  stroke={COLORS[i % COLORS.length]}
                />
              ))}
            </Pie>
          ))}
        </PieChart>
      );

    case "radar":
      return (
        <RadarChart data={data} cx="50%" cy="50%" outerRadius="70%">
          <PolarGrid stroke="#1e3054" />
          <PolarAngleAxis
            dataKey="name"
            tick={{ fontSize: 10, fill: "#64748b" }}
          />
          <PolarRadiusAxis
            tick={{ fontSize: 9, fill: "#475569" }}
            axisLine={false}
          />
          <Tooltip content={<ChartTooltip />} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          {datasets.map((ds, i) => (
            <Radar
              key={ds.label}
              name={ds.label || `Serie ${i + 1}`}
              dataKey={ds.label || `Serie ${i + 1}`}
              stroke={typeof ds.borderColor === "string" ? ds.borderColor : COLORS[i % COLORS.length]}
              fill={typeof ds.borderColor === "string" ? ds.borderColor : COLORS[i % COLORS.length]}
              fillOpacity={0.15}
              strokeWidth={2}
            />
          ))}
        </RadarChart>
      );

    default:
      // Fallback to bar
      return renderChart("bar", data, datasets, labels);
  }
}
