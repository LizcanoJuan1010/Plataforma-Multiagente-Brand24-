import { Users, Building2, TrendingUp, AlertCircle, FileText, Download, RefreshCw, BarChart3, Database } from "lucide-react";
import { fetchGlobalMetricsAction } from "@/lib/actions";
import { NavbarTabs } from "@/components/dashboard/NavbarTabs";
import { PageTransition } from "@/components/motion/PageTransition";
import { AnimatedCard } from "@/components/motion/AnimatedCard";
import { CampaignCountdown } from "@/components/dashboard/CampaignCountdown";
import { DashboardActions, OmissionsReportButton } from "@/components/dashboard/DashboardActions";
import { getApiBase } from "@/lib/apiBase";

// Forzar renderizado dinamico (datos de Google Sheets no disponibles durante build)
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function PoliticoDashboardPage() {
  let metrics = null;
  let alertStats = { total: 0, critical: 0, unread: 0 };
  try {
    console.log("[PoliticoDashboardPage] Fetching global metrics...");
    metrics = await fetchGlobalMetricsAction();
    console.log("[PoliticoDashboardPage] Metrics fetched successfully.");
  } catch (e) {
    console.error("[PoliticoDashboardPage] Exception:", e);
  }

  // Fetch real alerts from Condor AI
  try {
    const palomaUrl = getApiBase();
    const res = await fetch(`${palomaUrl}/api/alerts?limit=50`, { cache: "no-store" });
    if (res.ok) {
      const alerts = await res.json();
      if (Array.isArray(alerts)) {
        alertStats.total = alerts.length;
        alertStats.critical = alerts.filter((a: Record<string, unknown>) =>
          a.severity === 5 || a.severity === "critical" || a.severity === 4
        ).length;
        alertStats.unread = alerts.filter((a: Record<string, unknown>) => !a.read).length;
      }
    }
  } catch {
    // Condor AI may not be running
  }

  // Fallback if APIs fail
  if (!metrics) {
    metrics = {
      totalRecords: 0,
      byModule: { CAMARA: 0, SENADO: 0, DIPUTADOS: 0, CONCEJALES: 0, EDILES: 0 },
      missingParty: 0,
      missingContactNetwork: 0,
      departmentsCount: 0
    };
  }

  const qualityPercentage = metrics.totalRecords > 0
    ? Math.max(0, 100 - Math.round(((metrics.missingParty + metrics.missingContactNetwork) / (metrics.totalRecords * 2)) * 100))
    : 0;

  return (
    <PageTransition>
    <div className="space-y-6 pb-12 font-sans px-2">
      <NavbarTabs />

      {/* Header and Welcome */}
      <div className="flex flex-col md:flex-row md:justify-between md:items-end gap-4">
        <div>
          <h1 className="text-4xl font-black text-campaign-text dark:text-foreground tracking-tight flex items-center">
            Dashboard Politico
            <span className="ml-3 text-xs bg-campaign-dark dark:bg-[#4A7AE5] text-white px-3 py-1 rounded-full uppercase tracking-widest font-black shadow-lg">
              Global
            </span>
          </h1>
          <p className="text-sm text-campaign-text-sec mt-2 font-medium">Consolidado Nacional: Monitoreo de calidad de datos y volumen territorial.</p>
        </div>
        <DashboardActions metrics={metrics} />
      </div>

      {/* Global Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mt-8">
        <AnimatedCard index={0}>
          <StatCard
            title="Consolidado Base"
            value={metrics.totalRecords.toLocaleString()}
            icon={<Database size={20} />}
            trend="Registros en Plataforma"
            highlight
          />
        </AnimatedCard>
        <AnimatedCard index={1}>
          <StatCard
            title="Cobertura Nacional"
            value={`${metrics.departmentsCount} / 32`}
            icon={<Building2 size={20} />}
            trend={`Aprox ${Math.round((metrics.departmentsCount / 32) * 100)}% Departamentos`}
          />
        </AnimatedCard>
        <AnimatedCard index={2}>
          <StatCard
            title="Salud de Datos"
            value={`${qualityPercentage}%`}
            icon={<BarChart3 size={20} />}
            trend="Indice de Completitud"
            isWarning={qualityPercentage < 80}
          />
        </AnimatedCard>
        <AnimatedCard index={3}>
          <StatCard
            title="Alertas Activas"
            value={alertStats.total.toString()}
            icon={<AlertCircle size={20} />}
            trend={`${alertStats.critical} criticas · ${alertStats.unread} sin leer`}
            isAlert={alertStats.critical > 0}
          />
        </AnimatedCard>
      </div>

      {/* Distribution Section + Campaign Countdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-8">
        {/* Module Volumes */}
        <AnimatedCard index={4} className="lg:col-span-2">
          <div className="bg-white dark:bg-[#162036] border border-gray-100 dark:border-[#1e3054] rounded-[32px] p-8 shadow-sm flex flex-col h-full">
            <h2 className="text-xl font-black text-campaign-text dark:text-foreground tracking-tight mb-8">Volumen por Agrupacion Electoral</h2>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4 flex-1">
              <ModuleVolumeCard title="Senado" value={metrics.byModule['SENADO'] || 0} total={metrics.totalRecords} />
              <ModuleVolumeCard title="Camara" value={metrics.byModule['CAMARA'] || 0} total={metrics.totalRecords} highlight />
              <ModuleVolumeCard title="Diputados" value={metrics.byModule['DIPUTADOS'] || 0} total={metrics.totalRecords} />
              <ModuleVolumeCard title="Concejales" value={metrics.byModule['CONCEJALES'] || 0} total={metrics.totalRecords} />
              <ModuleVolumeCard title="Ediles" value={metrics.byModule['EDILES'] || 0} total={metrics.totalRecords} />
            </div>
          </div>
        </AnimatedCard>

        {/* Data Quality Issues */}
        <AnimatedCard index={5}>
          <div className="bg-white dark:bg-[#162036] border border-gray-100 dark:border-[#1e3054] border-l-4 border-l-campaign-red dark:border-l-[#EF4444] rounded-[32px] p-8 shadow-sm flex flex-col relative overflow-hidden h-full">
            <h2 className="text-xl font-black text-campaign-dark dark:text-[#f1f5f9] tracking-tight mb-2 flex items-center">
              <AlertCircle size={20} className="mr-2 text-campaign-red" />
              Atencion Requerida
            </h2>
            <p className="text-sm font-medium text-campaign-text-sec mb-8">Registros con vacios de informacion que afectan la logistica operativa.</p>

            <div className="space-y-4 flex-1">
              <QualityIssue
                label="Sin Identidad Partidista"
                value={metrics.missingParty}
                total={metrics.totalRecords}
                bgColor="bg-red-100 dark:bg-red-900/30"
                textColor="text-red-700 dark:text-red-400"
              />
              <QualityIssue
                label="Huerfanos (Sin Contacto/Redes)"
                value={metrics.missingContactNetwork}
                total={metrics.totalRecords}
                bgColor="bg-orange-100 dark:bg-orange-900/30"
                textColor="text-orange-700 dark:text-orange-400"
              />
            </div>

            <OmissionsReportButton metrics={metrics} />
          </div>
        </AnimatedCard>
      </div>

      {/* Campaign Countdown — full width */}
      <div className="mt-6">
        <AnimatedCard index={6}>
          <CampaignCountdown />
        </AnimatedCard>
      </div>
    </div>
    </PageTransition>
  );
}

// Micro components for dashboard
function StatCard({ title, value, icon, trend, highlight, isAlert, isWarning }: any) {
  return (
    <div className={`p-6 rounded-3xl border ${highlight
        ? 'bg-gradient-to-br from-campaign-primary to-campaign-dark dark:from-[#1F3F78] dark:to-[#4A7AE5] border-transparent text-white shadow-campaign-primary/30 shadow-xl'
        : isAlert
          ? 'bg-white dark:bg-[#162036] border-l-4 border-l-campaign-red dark:border-l-[#EF4444] border-gray-100 dark:border-[#1e3054] text-campaign-text dark:text-foreground shadow-sm'
          : isWarning
            ? 'bg-white dark:bg-[#162036] border-l-4 border-l-orange-500 border-gray-100 dark:border-[#1e3054] text-campaign-text dark:text-foreground shadow-sm'
            : 'bg-white dark:bg-[#162036] border-l-4 border-l-campaign-primary dark:border-l-[#4A7AE5] border-gray-100 dark:border-[#1e3054] text-campaign-text dark:text-foreground shadow-sm'}
       relative overflow-hidden group`}>

      {/* Decorative Blur for Highlight */}
      {highlight && <div className="absolute -top-10 -right-10 w-32 h-32 bg-campaign-yellow/20 rounded-full blur-2xl"></div>}

      <div className="flex justify-between items-start mb-4 relative z-10">
        <p className={`text-[10px] font-black uppercase tracking-widest ${highlight ? 'text-white/80' : 'text-campaign-text-sec'}`}>{title}</p>
        <div className={`p-2.5 rounded-2xl ${highlight ? 'bg-white/10 text-campaign-yellow border border-white/10' : isAlert ? 'bg-campaign-red/10 dark:bg-[#EF444420] text-campaign-red dark:text-[#F87171]' : isWarning ? 'bg-orange-100 dark:bg-[#F59E0B20] text-orange-600 dark:text-[#FBBF24]' : 'bg-campaign-bg/80 dark:bg-[#4A7AE520] text-campaign-primary dark:text-[#4A7AE5]'}`}>
          {icon}
        </div>
      </div>
      <h3 className="text-4xl font-black tracking-tighter mt-1 drop-shadow-sm relative z-10">{value}</h3>
      <p className={`text-xs mt-3 font-bold flex items-center relative z-10 ${highlight ? 'text-campaign-yellow/90' : isAlert ? 'text-campaign-red dark:text-[#F87171]' : isWarning ? 'text-orange-600 dark:text-[#FBBF24]' : 'text-campaign-medium dark:text-[#4A7AE5]'}`}>
        {trend}
      </p>
    </div>
  );
}

function ModuleVolumeCard({ title, value, total, highlight }: any) {
  const percentage = total > 0 ? Math.round((value / total) * 100) : 0;
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (percentage / 100) * circumference;

  return (
    <div className={`p-5 rounded-3xl border ${highlight ? 'bg-campaign-bg/20 dark:bg-[#4A7AE5]/10 border-campaign-primary/20 dark:border-[#4A7AE5]/20 shadow-md' : 'bg-white dark:bg-[#162036] border-gray-100 dark:border-[#1e3054] shadow-sm'} flex flex-col items-center hover:scale-105 transition-transform duration-300`}>
      <p className={`text-[10px] uppercase font-black tracking-widest mb-3 ${highlight ? 'text-campaign-primary dark:text-[#4A7AE5]' : 'text-campaign-text-sec'}`}>{title}</p>
      <div className="relative w-20 h-20">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 80 80">
          <circle cx="40" cy="40" r={radius} fill="none" className="stroke-gray-100 dark:stroke-[#0f1729]" strokeWidth="6" />
          <circle
            cx="40" cy="40" r={radius} fill="none"
            className={highlight ? 'stroke-campaign-primary dark:stroke-[#4A7AE5]' : 'stroke-gray-300 dark:stroke-[#4A7AE5]/70'}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            style={{ transition: 'stroke-dashoffset 0.8s ease-in-out' }}
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-[11px] font-black text-gray-400 dark:text-slate-400">{percentage}%</span>
      </div>
      <p className="text-2xl font-black text-campaign-dark dark:text-[#f1f5f9] tracking-tight mt-3">{value.toLocaleString()}</p>
    </div>
  );
}

function QualityIssue({ label, value, total, bgColor, textColor }: any) {
  const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : '0';
  return (
    <div className="flex items-center justify-between p-4 bg-white/80 dark:bg-[#1c2a47] rounded-2xl border border-gray-100 dark:border-[#1e3054] shadow-sm">
      <div>
        <p className="text-[11px] font-black uppercase tracking-widest text-campaign-text-sec">{label}</p>
        <div className="flex items-center mt-1">
          <p className={`text-2xl font-black tracking-tight mr-2 ${textColor}`}>{value.toLocaleString()}</p>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${bgColor} ${textColor}`}>
            {percentage}%
          </span>
        </div>
      </div>
    </div>
  );
}
