'use client';

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend, BarChart, Bar, XAxis, YAxis } from 'recharts';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import { useTheme } from '@/components/providers/ThemeProvider';

const COLORS = [
  '#4A7AE5', '#EF4444', '#22C55E', '#F2C94C', '#A855F7',
  '#06B6D4', '#F97316', '#6366F1', '#EC4899', '#14B8A6',
  '#8B5CF6', '#F43F5E', '#0EA5E9', '#D946EF', '#FB923C'
];

interface DashboardChartsProps {
  records: any[];
  modulo: string;
}

export function DashboardCharts({ records, modulo }: DashboardChartsProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const tickColor = isDark ? '#94a3b8' : '#5D6B82';
  const legendColor = isDark ? '#94a3b8' : '#5D6B82';

  const partyData = useMemo(() => {
    const votes: Record<string, number> = {};
    records.forEach(r => {
      const party = r.party || 'SIN PARTIDO';
      votes[party] = (votes[party] || 0) + (r.numericVotes || 0);
    });
    return Object.entries(votes)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);
  }, [records]);

  const deptoData = useMemo(() => {
    const counts: Record<string, number> = {};
    records.forEach(r => {
      const depto = r.department || 'OTRO';
      counts[depto] = (counts[depto] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, value]) => ({ name: name.length > 12 ? name.slice(0, 12) + '...' : name, fullName: name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);
  }, [records]);

  const handleFilter = (type: 'partido' | 'departamento', value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set(type, value);
    params.set('page', '1');
    router.push(`?${params.toString()}`);
  };

  const CustomTooltip = ({ active, payload, isVotes }: any) => {
    if (active && payload && payload.length) {
      const displayName = payload[0].payload?.fullName || payload[0].name;
      return (
        <div className="bg-campaign-dark dark:bg-[#243352] text-white p-4 rounded-2xl border border-campaign-primary/20 dark:border-[#2a4170] shadow-[0_8px_32px_rgba(0,0,0,0.4)]">
          <p className="text-[10px] font-black uppercase tracking-widest text-campaign-yellow mb-1">
            {displayName}
          </p>
          <p className="text-xl font-black">
            {payload[0].value.toLocaleString()} <span className="text-xs font-bold text-white/50 uppercase">{isVotes ? 'VOTOS' : 'REGISTROS'}</span>
          </p>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-8">
      {/* Parties Chart - Pie */}
      <div className="bg-white dark:bg-[#162036] p-8 rounded-3xl border border-gray-100 dark:border-[#1e3054] shadow-sm hover:shadow-xl transition-all duration-500 group">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h3 className="text-xs font-black uppercase tracking-[0.2em] text-campaign-text-sec/60 flex items-center">
              <span className="w-8 h-[2px] bg-campaign-primary dark:bg-[#4A7AE5] mr-3 rounded-full"></span>
              Fuerza por Partidos (Votos)
            </h3>
            <p className="text-[10px] font-bold text-gray-400 dark:text-slate-500 mt-1 uppercase tracking-widest">Top 10 por capital electoral</p>
          </div>
        </div>

        <div className="h-[200px] sm:h-[300px] w-full relative">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={partyData}
                cx="50%"
                cy="50%"
                innerRadius={60}
                outerRadius={100}
                paddingAngle={2}
                dataKey="value"
                className="cursor-pointer"
                animationBegin={0}
                animationDuration={800}
              >
                {partyData.map((entry, index) => (
                  <Cell
                    key={`cell-${index}`}
                    fill={COLORS[index % COLORS.length]}
                    className="hover:opacity-80 transition-opacity outline-none"
                    onClick={() => handleFilter('partido', String(entry.name))}
                  />
                ))}
              </Pie>
              <Tooltip content={<CustomTooltip isVotes={true} />} />
              <Legend
                verticalAlign="bottom"
                height={36}
                formatter={(value) => <span className="text-[9px] font-black uppercase tracking-widest" style={{ color: legendColor }}>{value}</span>}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Departments Chart - Horizontal Bar */}
      <div className="bg-white dark:bg-[#162036] p-8 rounded-3xl border border-gray-100 dark:border-[#1e3054] shadow-sm hover:shadow-xl transition-all duration-500 group">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h3 className="text-xs font-black uppercase tracking-[0.2em] text-campaign-text-sec/60 flex items-center">
              <span className="w-8 h-[2px] bg-campaign-red dark:bg-[#EF4444] mr-3 rounded-full"></span>
              Fuerza por Departamento
            </h3>
            <p className="text-[10px] font-bold text-gray-400 dark:text-slate-500 mt-1 uppercase tracking-widest">Base operativa por region (Top 10)</p>
          </div>
        </div>

        <div className="h-[200px] sm:h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={deptoData}
              layout="vertical"
              margin={{ top: 0, right: 20, bottom: 0, left: 0 }}
            >
              <XAxis type="number" hide />
              <YAxis
                dataKey="name"
                type="category"
                width={100}
                tick={{ fontSize: 10, fontWeight: 800, fill: tickColor }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip content={<CustomTooltip isVotes={false} />} />
              <Bar
                dataKey="value"
                radius={[0, 8, 8, 0]}
                animationBegin={0}
                animationDuration={800}
                cursor="pointer"
                onClick={(data: any) => handleFilter('departamento', data.fullName || data.name)}
              >
                {deptoData.map((_, index) => (
                  <Cell
                    key={`bar-${index}`}
                    fill={index === 0 ? (isDark ? '#4A7AE5' : '#1F3F78') : index === 1 ? (isDark ? '#5E8CEF' : '#3F5F97') : (isDark ? '#EF4444' : '#C62828')}
                    className="hover:opacity-80 transition-opacity"
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
