"use client";

import { useSession } from "next-auth/react";
import { Bell, Search, Settings, ShieldCheck, X, AlertTriangle, Info, AlertCircle } from "lucide-react";
import Link from "next/link";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useState, useEffect, useCallback, useRef } from "react";

interface Alert {
  id: string;
  agent_id: string;
  agent_name: string;
  title: string;
  message: string;
  severity: "info" | "warning" | "critical";
  category: string;
  timestamp: string;
  read: boolean;
}

export function Topbar() {
  const { data: session } = useSession();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showAlerts, setShowAlerts] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const userName = session?.user?.name || "Cargando...";
  const userRole = session?.user?.role === "Jefe_Campana" ? "Jefe de Campana" : "Administrativo";

  const fetchAlerts = useCallback(async () => {
    try {
      const res = await fetch("/api/alerts?limit=30");
      if (!res.ok) return;
      const data = await res.json();
      // Endpoint returns array directly (unified alerts from all modules)
      const alertList: Alert[] = (Array.isArray(data) ? data : data.alerts || []).map((a: Record<string, unknown>) => ({
        id: String(a.id || ""),
        agent_id: String(a.agent_id || a._source || ""),
        agent_name: String(a.agent_name || a.source_name || ""),
        title: String(a.title || a.titulo || "").replace(/^\[(CRISIS|OPORTUNIDAD|MENCION|TENDENCIA)\]\s*/i, "").replace(/\*\*/g, ""),
        message: String(a.message || a.descripcion || "").slice(0, 200),
        severity: typeof a.severity === "number"
          ? (a.severity >= 4 ? "critical" : a.severity >= 3 ? "warning" : "info") as Alert["severity"]
          : (a.severity as Alert["severity"]) || "info",
        category: String(a.category || a._source || "general"),
        timestamp: String(a.timestamp || a.created_at || a.fecha || ""),
        read: Boolean(a.read),
      }));
      setAlerts(alertList);
      setUnreadCount(alertList.filter(a => !a.read).length);
    } catch {
      // Condor AI may not be running
    }
  }, []);

  // Poll alerts every 30 seconds (skip when tab is inactive)
  useEffect(() => {
    fetchAlerts();
    const interval = setInterval(() => {
      if (!document.hidden) fetchAlerts();
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchAlerts]);

  // Close panel on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setShowAlerts(false);
      }
    };
    if (showAlerts) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showAlerts]);

  const markAllRead = async () => {
    try {
      await fetch("/api/alerts/read-all", { method: "POST" });
      setAlerts(prev => prev.map(a => ({ ...a, read: true })));
      setUnreadCount(0);
    } catch {}
  };

  const dismissAlert = async (id: string) => {
    try {
      await fetch(`/api/alerts/${id}`, { method: "DELETE" });
      setAlerts(prev => prev.filter(a => a.id !== id));
      setUnreadCount(prev => Math.max(0, prev - 1));
    } catch {}
  };

  const severityIcon = (severity: string) => {
    switch (severity) {
      case "critical": return <AlertCircle size={14} className="text-red-500 flex-shrink-0" />;
      case "warning": return <AlertTriangle size={14} className="text-amber-500 flex-shrink-0" />;
      default: return <Info size={14} className="text-blue-400 flex-shrink-0" />;
    }
  };

  const severityBorder = (severity: string) => {
    switch (severity) {
      case "critical": return "border-l-red-500";
      case "warning": return "border-l-amber-500";
      default: return "border-l-blue-400";
    }
  };

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleString("es-CO", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  };

  return (
    <header className="h-20 bg-white/95 dark:bg-[#0f1729]/95 backdrop-blur-sm border-b border-gray-200/60 dark:border-[#1e3054] px-8 flex items-center justify-between sticky top-0 z-30 shadow-[0_4px_30px_rgba(0,0,0,0.03)] font-sans">
      <div className="flex-1 flex flex-col justify-center">
        <h2 className="text-xl font-black tracking-tighter text-campaign-text dark:text-foreground hidden lg:block bg-clip-text text-transparent bg-gradient-to-r from-campaign-primary to-campaign-dark dark:from-[#4A7AE5] dark:to-[#F2C94C]">
          Panel de Control Estrategico
        </h2>
      </div>

      <div className="flex-2 flex mx-4 lg:mx-8 w-full max-w-md">
        <div className="relative w-full shadow-sm group">
          <span className="absolute inset-y-0 left-0 flex items-center pl-4">
            <Search size={18} strokeWidth={2.5} className="text-gray-400 group-focus-within:text-campaign-primary transition-colors" />
          </span>
          <input
            type="text"
            placeholder="Buscar por nombre, departamento, partido..."
            className="w-full bg-gray-50/50 dark:bg-[#162036] hover:bg-white dark:hover:bg-[#1c2a47] border border-gray-200 dark:border-[#1e3054] text-sm font-semibold rounded-2xl pl-11 pr-4 py-3 outline-none focus:ring-4 focus:ring-campaign-primary/10 dark:focus:ring-[#4A7AE5]/20 focus:border-campaign-primary transition-all text-campaign-text dark:text-foreground placeholder:text-gray-400 dark:placeholder:text-slate-500"
          />
        </div>
      </div>

      <div className="flex-1 flex items-center justify-end space-x-4">
        {session?.user?.role === 'Jefe_Campana' && (
          <Link href="/seguridad" className="flex items-center space-x-2 px-4 py-2 bg-campaign-primary/10 dark:bg-[#4A7AE5]/15 text-campaign-primary dark:text-[#4A7AE5] hover:bg-campaign-primary hover:text-white rounded-xl font-black text-[10px] uppercase tracking-widest transition-all shadow-sm group">
            <ShieldCheck size={16} className="group-hover:scale-110 transition-transform" />
            <span className="hidden md:inline">Panel Seguridad</span>
          </Link>
        )}

        <div className="text-right hidden xl:block">
          <p className="text-[10px] text-campaign-text-sec font-black uppercase tracking-widest">Ultima sync.</p>
          <div className="flex items-center justify-end space-x-1.5 mt-0.5">
             <div className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"></div>
             <p className="text-xs font-bold text-campaign-primary dark:text-[#4ADE80]">En vivo</p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
            <ThemeToggle />
            {/* Alerts Bell */}
            <div className="relative" ref={panelRef}>
              <button
                onClick={() => setShowAlerts(!showAlerts)}
                className="relative p-2.5 text-gray-400 dark:text-slate-400 hover:text-campaign-primary dark:hover:text-[#4A7AE5] transition-all bg-gray-50 dark:bg-[#162036] rounded-xl hover:bg-campaign-primary/5 hover:shadow-sm border border-transparent dark:border-[#1e3054]"
              >
                <Bell size={20} strokeWidth={2.5} />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] bg-campaign-red text-white text-[10px] font-black rounded-full flex items-center justify-center ring-2 ring-white dark:ring-[#0f1729] px-1">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>

              {/* Alerts Dropdown */}
              {showAlerts && (
                <div className="absolute right-0 top-full mt-2 w-96 bg-white dark:bg-[#162036] border border-gray-200 dark:border-[#1e3054] rounded-2xl shadow-2xl z-50 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-[#1e3054]">
                    <h3 className="text-xs font-black uppercase tracking-widest text-campaign-text dark:text-foreground">
                      Alertas
                      {unreadCount > 0 && <span className="ml-2 px-1.5 py-0.5 bg-campaign-red/10 text-campaign-red text-[10px] rounded-md">{unreadCount}</span>}
                    </h3>
                    {unreadCount > 0 && (
                      <button onClick={markAllRead} className="text-[10px] font-bold text-campaign-primary hover:text-campaign-dark transition uppercase tracking-wider">
                        Marcar leidas
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto">
                    {alerts.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-10 text-gray-300 dark:text-slate-600">
                        <Bell size={32} className="mb-2 opacity-30" />
                        <p className="text-xs font-bold uppercase tracking-widest">Sin alertas</p>
                      </div>
                    ) : (
                      alerts.map(alert => (
                        <div
                          key={alert.id}
                          className={`group px-4 py-3 border-b border-gray-50 dark:border-[#1e3054]/50 hover:bg-gray-50/50 dark:hover:bg-[#1c2a47]/50 transition border-l-[3px] ${severityBorder(alert.severity)} ${!alert.read ? "bg-campaign-primary/[0.02] dark:bg-[#4A7AE5]/[0.03]" : ""}`}
                        >
                          <div className="flex items-start gap-2.5">
                            <div className="mt-0.5">{severityIcon(alert.severity)}</div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <p className={`text-xs font-bold truncate ${!alert.read ? "text-campaign-dark dark:text-foreground" : "text-gray-500 dark:text-slate-400"}`}>
                                  {alert.title}
                                </p>
                                {!alert.read && <span className="w-1.5 h-1.5 bg-campaign-primary rounded-full flex-shrink-0" />}
                              </div>
                              <p className="text-[11px] text-gray-500 dark:text-slate-500 line-clamp-2 mt-0.5">{alert.message}</p>
                              <div className="flex items-center gap-2 mt-1">
                                <span className="text-[9px] font-bold uppercase tracking-wider text-campaign-primary/60">{alert.agent_name}</span>
                                <span className="text-[9px] text-gray-400">{formatTime(alert.timestamp)}</span>
                              </div>
                            </div>
                            <button
                              onClick={() => dismissAlert(alert.id)}
                              className="opacity-0 group-hover:opacity-100 p-1 text-gray-300 hover:text-campaign-red transition flex-shrink-0"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
            <Link href="/seguridad" className="relative p-2.5 text-gray-400 dark:text-slate-400 hover:text-campaign-primary dark:hover:text-[#4A7AE5] transition-all bg-gray-50 dark:bg-[#162036] rounded-xl hover:bg-campaign-primary/5 hover:shadow-sm hidden sm:block border border-transparent dark:border-[#1e3054]" title="Seguridad y accesos">
              <Settings size={20} strokeWidth={2.5} />
            </Link>
        </div>

        <div className="flex items-center space-x-3 pl-4 border-l border-gray-200/80 dark:border-border cursor-pointer group">
          <div className="text-right hidden sm:block">
            <p className="text-sm font-black text-campaign-text dark:text-foreground tracking-tight group-hover:text-campaign-primary transition-colors">{userName}</p>
            <p className="text-[10px] uppercase tracking-widest text-campaign-primary font-bold bg-campaign-primary/5 inline-block px-2 py-0.5 rounded-md mt-0.5">{userRole}</p>
          </div>
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-campaign-primary to-campaign-dark dark:from-[#4A7AE5] dark:to-[#1F3F78] flex items-center justify-center text-white font-black text-sm shadow-md ring-2 ring-white dark:ring-[#0f1729] overflow-hidden relative">
             {userName.substring(0,2).toUpperCase()}
          </div>
        </div>
      </div>
    </header>
  );
}
