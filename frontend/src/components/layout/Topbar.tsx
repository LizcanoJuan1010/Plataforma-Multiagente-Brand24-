"use client";

import { useAuth } from "@/contexts/AuthContext";
import { Bell, Settings, X, AlertTriangle, Info, AlertCircle, PanelLeftClose, PanelLeftOpen, LogOut, User, Sun, Moon, BookOpen, Bug, HelpCircle } from "lucide-react";
import Link from "next/link";
import { useState, useEffect, useCallback, useRef } from "react";
import { SmartSearch } from "./SmartSearch";
import { apiUrl } from "@/lib/apiBase";
import { useTheme } from "@/components/providers/ThemeProvider";
import { ElectionCountdownBar } from "./ElectionCountdown";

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

interface TopbarProps {
  onMenuToggle?: () => void;
  sidebarCollapsed?: boolean;
  onSidebarToggle?: () => void;
}

export function Topbar({ onMenuToggle, sidebarCollapsed, onSidebarToggle }: TopbarProps) {
  const { user, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showAlerts, setShowAlerts] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  // Scroll-hide state
  const [visible, setVisible] = useState(true);
  const lastScrollY = useRef(0);
  const ticking = useRef(false);

  const userName = user?.name || "Cargando...";
  const userRole = user?.role === "Jefe_Campana" ? "Jefe de Campana" : "Administrativo";
  const userEmail = user?.email || "";
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const [showHelpMenu, setShowHelpMenu] = useState(false);
  const helpMenuRef = useRef<HTMLDivElement>(null);

  // Close profile menu on outside click
  useEffect(() => {
    if (!showProfileMenu) return;
    const handler = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setShowProfileMenu(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showProfileMenu]);

  // Close help menu on outside click
  useEffect(() => {
    if (!showHelpMenu) return;
    const handler = (e: MouseEvent) => {
      if (helpMenuRef.current && !helpMenuRef.current.contains(e.target as Node)) {
        setShowHelpMenu(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showHelpMenu]);

  const openGuide = () => {
    setShowHelpMenu(false);
    window.dispatchEvent(new Event("fab:open-guide"));
  };
  const openTicket = () => {
    setShowHelpMenu(false);
    window.dispatchEvent(new Event("fab:open-ticket"));
  };

  // --- Scroll hide/show logic ---
  useEffect(() => {
    const onScroll = () => {
      if (ticking.current) return;
      ticking.current = true;
      requestAnimationFrame(() => {
        const currentY = window.scrollY;
        if (currentY < 10) {
          // Always show at top
          setVisible(true);
        } else if (currentY > lastScrollY.current + 5) {
          // Scrolling DOWN → hide
          setVisible(false);
          setShowAlerts(false);
        } else if (currentY < lastScrollY.current - 5) {
          // Scrolling UP → show
          setVisible(true);
        }
        lastScrollY.current = currentY;
        ticking.current = false;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const fetchAlerts = useCallback(async () => {
    try {
      const res = await fetch(apiUrl("/api/alerts?limit=50&unread_only=true"));
      if (!res.ok) return;
      const data = await res.json();
      // Backend post-audit returns {items, total, has_more}; accept legacy shapes too.
      const raw = Array.isArray(data) ? data : (data.items || data.alerts || []);
      const alertList: Alert[] = (raw as Record<string, unknown>[]).map((a) => ({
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

  useEffect(() => {
    fetchAlerts();
    const interval = setInterval(() => {
      if (!document.hidden) fetchAlerts();
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchAlerts]);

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
      await fetch(apiUrl("/api/alerts/read-all"), { method: "POST" });
      setAlerts(prev => prev.map(a => ({ ...a, read: true })));
      setUnreadCount(0);
    } catch {}
  };

  const dismissAlert = async (id: string) => {
    try {
      await fetch(apiUrl(`/api/alerts/${id}`), { method: "DELETE" });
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

  /* ---- Bell + Dropdown (shared between mobile & desktop) ---- */
  const renderBell = (size: number = 20) => (
    <div className="relative" ref={panelRef}>
      <button
        onClick={() => setShowAlerts(!showAlerts)}
        className="relative p-2 lg:p-2.5 text-slate-600 dark:text-slate-400 hover:text-campaign-primary dark:hover:text-[#4A7AE5] transition-all bg-transparent lg:bg-gray-50 lg:dark:bg-[#162036] rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 lg:hover:bg-campaign-primary/5 lg:hover:shadow-sm lg:border lg:border-transparent lg:dark:border-[#1e3054]"
      >
        <Bell size={size} strokeWidth={2.5} />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] bg-campaign-red text-white text-[10px] font-black rounded-full flex items-center justify-center ring-2 ring-white dark:ring-[#0a1228] lg:ring-white lg:dark:ring-[#0f1729] px-1">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {showAlerts && (
        <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 bg-white dark:bg-[#162036] border border-gray-200 dark:border-[#1e3054] rounded-2xl shadow-2xl z-50 overflow-hidden">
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
  );

  /* ---- Avatar ---- */
  const renderAvatar = (size = "w-9 h-9") => (
    <div className={`${size} rounded-full bg-gradient-to-br from-campaign-primary to-campaign-dark dark:from-[#4A7AE5] dark:to-[#1F3F78] flex items-center justify-center text-white font-black text-xs shadow-md ring-2 ring-white dark:ring-[#0a1228] lg:ring-white lg:dark:ring-[#0f1729] overflow-hidden`}>
      {userName.substring(0, 2).toUpperCase()}
    </div>
  );

  return (
    <header
      className={`sticky top-0 z-30 transition-transform duration-300 ease-out ${
        visible ? "translate-y-0" : "-translate-y-full"
      }`}
    >
      {/* ============ MOBILE HEADER ============ */}
      <div className="lg:hidden flex items-center justify-between px-4 py-2.5 bg-white/95 dark:bg-[#0a1228]/95 backdrop-blur-xl border-b border-slate-200 dark:border-[#1e3054] text-slate-900 dark:text-white">
        <h2 className="font-black text-xs tracking-tighter uppercase truncate text-campaign-primary dark:text-white">
          Condor AI <span className="text-campaign-red dark:text-campaign-yellow">PV</span>
        </h2>

        <div className="flex items-center gap-1.5">
          <div className="relative" ref={helpMenuRef}>
            <button
              onClick={() => setShowHelpMenu((v) => !v)}
              className="p-2 text-slate-600 dark:text-slate-400 hover:text-cyan-600 dark:hover:text-cyan-400 transition-colors rounded-lg hover:bg-slate-100 dark:hover:bg-white/10"
              title="Ayuda"
              aria-label="Ayuda"
            >
              <HelpCircle size={18} strokeWidth={2} />
            </button>
            {showHelpMenu && (
              <div className="absolute right-0 top-full mt-2 w-56 bg-white dark:bg-[#0f1729] border border-slate-200 dark:border-[#1e3054] rounded-xl shadow-2xl shadow-black/10 dark:shadow-black/50 overflow-hidden z-50">
                <button onClick={openGuide} className="w-full flex items-center gap-3 px-3 py-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#162036] text-sm transition-colors">
                  <BookOpen size={16} className="text-cyan-500 dark:text-cyan-400" />
                  Tutorial
                </button>
                <button onClick={openTicket} className="w-full flex items-center gap-3 px-3 py-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#162036] text-sm transition-colors border-t border-slate-200 dark:border-[#1e3054]">
                  <Bug size={16} className="text-rose-500 dark:text-rose-400" />
                  Reportar fallo
                </button>
              </div>
            )}
          </div>
          <button
            onClick={toggleTheme}
            className="p-2 text-slate-600 dark:text-slate-400 hover:text-campaign-primary dark:hover:text-campaign-yellow transition-colors rounded-lg hover:bg-slate-100 dark:hover:bg-white/10"
            title={theme === "light" ? "Modo oscuro" : "Modo claro"}
            aria-label="Cambiar tema"
          >
            {theme === "light" ? <Moon size={18} strokeWidth={2} /> : <Sun size={18} strokeWidth={2} />}
          </button>
          {renderBell(18)}
          {/* Profile avatar with dropdown */}
          <div className="relative" ref={profileMenuRef}>
            <button
              type="button"
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              className="flex items-center gap-1"
            >
              {renderAvatar("w-8 h-8")}
            </button>

            {/* Profile dropdown menu */}
            {showProfileMenu && (
              <div className="absolute right-0 top-full mt-2 w-64 bg-white dark:bg-[#0f1729] border border-slate-200 dark:border-[#1e3054] rounded-xl shadow-2xl shadow-black/10 dark:shadow-black/50 overflow-hidden z-50">
                {/* User info */}
                <div className="p-4 border-b border-slate-200 dark:border-[#1e3054]">
                  <div className="flex items-center gap-3">
                    {renderAvatar("w-12 h-12")}
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{userName}</p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{userEmail}</p>
                      <span className="inline-block mt-1 text-[9px] uppercase tracking-widest font-bold text-blue-700 dark:text-blue-400 bg-blue-100 dark:bg-blue-500/10 px-2 py-0.5 rounded-md">
                        {userRole}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Menu items */}
                <div className="p-1.5">
                  <Link
                    href="/salud/pacientes"
                    onClick={() => setShowProfileMenu(false)}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#162036] hover:text-slate-900 dark:hover:text-white transition-colors text-sm"
                  >
                    <User size={16} className="text-slate-400 dark:text-slate-500" />
                    Mi Perfil
                  </Link>
                  <Link
                    href="/seguridad"
                    onClick={() => setShowProfileMenu(false)}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#162036] hover:text-slate-900 dark:hover:text-white transition-colors text-sm"
                  >
                    <Settings size={16} className="text-slate-400 dark:text-slate-500" />
                    Configuracion
                  </Link>
                </div>

                {/* Sign out */}
                <div className="p-1.5 border-t border-slate-200 dark:border-[#1e3054]">
                  <button
                    type="button"
                    onClick={() => signOut()}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-500/10 transition-colors text-sm font-semibold"
                  >
                    <LogOut size={16} />
                    Cerrar Sesion
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ============ DESKTOP HEADER ============ */}
      <div className="hidden lg:flex h-20 bg-white/95 dark:bg-[#0f1729]/95 backdrop-blur-sm border-b border-gray-200/60 dark:border-[#1e3054] px-8 items-center justify-between shadow-[0_4px_30px_rgba(0,0,0,0.03)] font-sans">
        <div className="flex-1 flex items-center gap-4">
          {onSidebarToggle && (
            <button
              onClick={onSidebarToggle}
              className="p-2 rounded-xl text-gray-400 dark:text-slate-400 hover:text-campaign-primary dark:hover:text-[#4A7AE5] hover:bg-gray-100 dark:hover:bg-[#162036] transition-all"
              title={sidebarCollapsed ? "Mostrar menu" : "Ocultar menu"}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
            </button>
          )}
          <h2 className="text-xl font-black tracking-tighter text-campaign-text dark:text-foreground bg-clip-text text-transparent bg-gradient-to-r from-campaign-primary to-campaign-dark dark:from-[#4A7AE5] dark:to-[#F2C94C]">
            Panel de Control Estrategico
          </h2>
        </div>

        <SmartSearch />

        <div className="flex items-center space-x-3">
          <div className="relative" ref={helpMenuRef}>
            <button
              onClick={() => setShowHelpMenu((v) => !v)}
              className="p-2.5 text-gray-400 dark:text-slate-400 hover:text-campaign-primary dark:hover:text-cyan-400 transition-all bg-gray-50 dark:bg-[#162036] rounded-xl hover:bg-campaign-primary/5 dark:hover:bg-cyan-500/10 border border-transparent dark:border-[#1e3054]"
              title="Ayuda y soporte"
              aria-label="Ayuda y soporte"
            >
              <HelpCircle size={20} strokeWidth={2} />
            </button>
            {showHelpMenu && (
              <div className="absolute right-0 top-full mt-2 w-64 bg-white dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] rounded-xl shadow-2xl shadow-black/10 dark:shadow-black/50 overflow-hidden z-50">
                <div className="px-4 py-3 border-b border-gray-100 dark:border-[#1e3054]">
                  <p className="text-[10px] font-black uppercase tracking-widest text-campaign-text-sec dark:text-slate-400">
                    Ayuda y soporte
                  </p>
                </div>
                <button
                  onClick={openGuide}
                  className="w-full flex items-center gap-3 px-4 py-3 text-sm text-campaign-text dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-[#162036] transition-colors"
                >
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center flex-shrink-0">
                    <BookOpen size={15} className="text-white" />
                  </div>
                  <div className="text-left">
                    <p className="font-bold leading-tight">Tutorial</p>
                    <p className="text-[10px] text-campaign-text-sec dark:text-slate-500">Recorrido por la plataforma</p>
                  </div>
                </button>
                <button
                  onClick={openTicket}
                  className="w-full flex items-center gap-3 px-4 py-3 text-sm text-campaign-text dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-[#162036] transition-colors border-t border-gray-100 dark:border-[#1e3054]"
                >
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-rose-500 to-orange-500 flex items-center justify-center flex-shrink-0">
                    <Bug size={15} className="text-white" />
                  </div>
                  <div className="text-left">
                    <p className="font-bold leading-tight">Reportar fallo</p>
                    <p className="text-[10px] text-campaign-text-sec dark:text-slate-500">Captura automática incluida</p>
                  </div>
                </button>
              </div>
            )}
          </div>
          <button
            onClick={toggleTheme}
            className="p-2.5 text-gray-400 dark:text-slate-400 hover:text-campaign-primary dark:hover:text-campaign-yellow transition-all bg-gray-50 dark:bg-[#162036] rounded-xl hover:bg-campaign-primary/5 dark:hover:bg-campaign-yellow/10 border border-transparent dark:border-[#1e3054]"
            title={theme === "light" ? "Modo oscuro" : "Modo claro"}
          >
            {theme === "light" ? <Moon size={20} strokeWidth={2} /> : <Sun size={20} strokeWidth={2} />}
          </button>
          {renderBell()}

          <div className="relative" ref={profileMenuRef}>
            <button
              type="button"
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              className="flex items-center space-x-3 pl-4 border-l border-gray-200/80 dark:border-border cursor-pointer group"
            >
              <div className="text-right">
                <p className="text-sm font-black text-campaign-text dark:text-foreground tracking-tight group-hover:text-campaign-primary transition-colors">{userName}</p>
                <p className="text-[10px] uppercase tracking-widest text-campaign-primary font-bold bg-campaign-primary/5 inline-block px-2 py-0.5 rounded-md mt-0.5">{userRole}</p>
              </div>
              {renderAvatar("w-10 h-10")}
            </button>

            {/* Desktop profile dropdown */}
            {showProfileMenu && (
              <div className="absolute right-0 top-full mt-2 w-64 bg-white dark:bg-[#0f1729] border border-slate-200 dark:border-[#1e3054] rounded-xl shadow-2xl shadow-black/10 dark:shadow-black/50 overflow-hidden z-50">
                <div className="p-4 border-b border-slate-200 dark:border-[#1e3054]">
                  <div className="flex items-center gap-3">
                    {renderAvatar("w-12 h-12")}
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{userName}</p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{userEmail}</p>
                      <span className="inline-block mt-1 text-[9px] uppercase tracking-widest font-bold text-blue-700 dark:text-blue-400 bg-blue-100 dark:bg-blue-500/10 px-2 py-0.5 rounded-md">
                        {userRole}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="p-1.5">
                  <Link href="/seguridad" onClick={() => setShowProfileMenu(false)}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#162036] hover:text-slate-900 dark:hover:text-white transition-colors text-sm">
                    <Settings size={16} className="text-slate-400 dark:text-slate-500" />
                    Configuracion
                  </Link>
                </div>
                <div className="p-1.5 border-t border-slate-200 dark:border-[#1e3054]">
                  <button type="button" onClick={() => signOut()}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-500/10 transition-colors text-sm font-semibold">
                    <LogOut size={16} />
                    Cerrar Sesion
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ============ COUNTDOWN SUB-NAVBAR (full width, all sizes) ============ */}
      <ElectionCountdownBar />
    </header>
  );
}
