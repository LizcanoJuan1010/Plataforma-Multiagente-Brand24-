"use client";

import { useState, useEffect, useRef } from "react";
import { Bell, X, ExternalLink, Newspaper, BarChart3, Search } from "lucide-react";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import { apiUrl } from "@/lib/apiBase";
import type { MonitorAlert } from "@/types/whatsapp";

const SOURCE_ICONS: Record<string, typeof Newspaper> = {
  rss: Newspaper,
  trends: BarChart3,
  web_search: Search,
};

export default function AlertBadge() {
  const [alerts, setAlerts] = useState<MonitorAlert[]>([]);
  const [open, setOpen] = useState(false);
  const [selectedAlert, setSelectedAlert] = useState<MonitorAlert | null>(null);
  const esRef = useRef<EventSource | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const unreadCount = alerts.filter((a) => !a.read).length;
  const hasCritical = alerts.some(
    (a) => !a.read && (a.severity === "critical" || (a.severity_num ?? 0) >= 4)
  );

  useEffect(() => {
    const es = new EventSource(`${getSSEBaseUrl()}/api/monitor/alerts`);
    esRef.current = es;

    es.addEventListener("monitor_alert", (e) => {
      try {
        const alert: MonitorAlert = JSON.parse(e.data);
        setAlerts((prev) => [alert, ...prev].slice(0, 50));
      } catch {
        /* ignore */
      }
    });

    return () => es.close();
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  const markAllRead = () => {
    setAlerts((prev) => prev.map((a) => ({ ...a, read: true })));
    fetch(apiUrl("/api/alerts/read-all"), { method: "POST" }).catch(() => {});
  };

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Bell button */}
      <button
        onClick={() => setOpen(!open)}
        className="relative p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-[#1c2a47] transition-colors"
        aria-label="Alertas del monitor"
      >
        <Bell size={18} className="text-campaign-text-sec dark:text-slate-400" />

        {unreadCount > 0 && (
          <span
            className={`absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] flex items-center justify-center rounded-full text-[10px] font-black text-white px-1 ${
              hasCritical ? "bg-campaign-red animate-pulse" : "bg-campaign-primary"
            }`}
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown */}
      {open && (
        <div className="absolute right-0 top-full mt-2 w-[360px] bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] shadow-xl z-50 animate-scale-in overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-[#1e3054]">
            <h3 className="text-xs font-black uppercase tracking-[0.2em] text-campaign-text-sec/60 dark:text-slate-500">
              Monitor Proactivo
            </h3>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  onClick={markAllRead}
                  className="text-[10px] font-bold text-campaign-primary hover:underline"
                >
                  Marcar leidas
                </button>
              )}
              <button
                onClick={() => setOpen(false)}
                className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-[#1c2a47]"
              >
                <X size={14} className="text-gray-400" />
              </button>
            </div>
          </div>

          {/* Alert list */}
          <div className="max-h-[320px] overflow-y-auto divide-y divide-gray-50 dark:divide-[#1e3054]">
            {alerts.length === 0 ? (
              <div className="p-6 text-center">
                <Bell size={24} className="mx-auto text-campaign-text-sec/20 mb-2" />
                <p className="text-xs text-campaign-text-sec dark:text-slate-400">
                  Sin alertas del monitor
                </p>
              </div>
            ) : (
              alerts.slice(0, 8).map((alert) => {
                const SourceIcon =
                  SOURCE_ICONS[alert.source_type || "rss"] || Newspaper;
                return (
                  <button
                    key={alert.id || alert.timestamp}
                    onClick={() => { setSelectedAlert(alert); setOpen(false); }}
                    className={`w-full text-left px-4 py-3 hover:bg-gray-50 dark:hover:bg-[#1c2a47] transition-colors cursor-pointer ${
                      !alert.read ? "bg-blue-50/50 dark:bg-blue-900/10" : ""
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <div
                        className={`mt-0.5 w-2 h-2 rounded-full shrink-0 ${
                          alert.severity === "critical"
                            ? "bg-red-500"
                            : alert.severity === "warning"
                            ? "bg-yellow-500"
                            : "bg-blue-500"
                        }`}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-campaign-text dark:text-white line-clamp-2">
                          {alert.title}
                        </p>
                        <div className="flex items-center gap-2 mt-1 text-[10px] text-gray-400 dark:text-slate-500">
                          <SourceIcon size={10} />
                          <span>{alert.source_name || alert.category}</span>
                          <span>
                            {new Date(alert.timestamp).toLocaleTimeString(
                              "es-CO",
                              { hour: "2-digit", minute: "2-digit" }
                            )}
                          </span>
                          {alert.sentiment === "negative" && (
                            <span className="text-red-500 font-bold">NEG</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer */}
          {alerts.length > 0 && (
            <div className="px-4 py-2.5 border-t border-gray-100 dark:border-[#1e3054]">
              <a
                href="/alertas"
                className="flex items-center justify-center gap-1.5 text-xs font-bold text-campaign-primary hover:underline"
                onClick={() => setOpen(false)}
              >
                Ver todas en Centro de Alertas
                <ExternalLink size={10} />
              </a>
            </div>
          )}
        </div>
      )}

      {/* Modal de detalle de alerta */}
      {selectedAlert && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in"
          onClick={() => setSelectedAlert(null)}
        >
          <div
            className="bg-white dark:bg-[#162036] rounded-3xl max-w-lg w-full max-h-[85vh] overflow-y-auto border border-gray-200 dark:border-[#1e3054] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header con severidad */}
            <div
              className={`px-6 py-4 border-b border-gray-100 dark:border-[#1e3054] flex items-start gap-3 ${
                selectedAlert.severity === "critical"
                  ? "bg-red-50/60 dark:bg-red-900/20"
                  : selectedAlert.severity === "warning"
                  ? "bg-yellow-50/60 dark:bg-yellow-900/20"
                  : "bg-blue-50/60 dark:bg-blue-900/20"
              }`}
            >
              <div
                className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 ${
                  selectedAlert.severity === "critical"
                    ? "bg-red-500"
                    : selectedAlert.severity === "warning"
                    ? "bg-yellow-500"
                    : "bg-blue-500"
                }`}
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.15em] text-campaign-text-sec/70 dark:text-slate-500 mb-1">
                  <span>{selectedAlert.severity}</span>
                  <span>·</span>
                  <span>{selectedAlert.category}</span>
                  {selectedAlert.agent_name && (
                    <>
                      <span>·</span>
                      <span>{selectedAlert.agent_name}</span>
                    </>
                  )}
                </div>
                <h3 className="text-base font-bold text-campaign-text dark:text-white leading-snug">
                  {selectedAlert.title}
                </h3>
              </div>
              <button
                onClick={() => setSelectedAlert(null)}
                className="p-1.5 rounded-lg hover:bg-gray-200 dark:hover:bg-[#1c2a47] shrink-0"
              >
                <X size={16} className="text-gray-500" />
              </button>
            </div>

            {/* Body */}
            <div className="px-6 py-5 space-y-4">
              {selectedAlert.message && (
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-1.5">Descripción</p>
                  <p className="text-sm text-campaign-text dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                    {selectedAlert.message}
                  </p>
                </div>
              )}

              {selectedAlert.entities && selectedAlert.entities.length > 0 && (
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-1.5">Entidades mencionadas</p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedAlert.entities.map((e) => (
                      <span key={e} className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-campaign-primary/10 text-campaign-primary border border-campaign-primary/20">
                        {e}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {selectedAlert.monitor_keywords && selectedAlert.monitor_keywords.length > 0 && (
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-1.5">Palabras clave detectadas</p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedAlert.monitor_keywords.map((k) => (
                      <span key={k} className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-[#1c2a47] text-slate-600 dark:text-slate-300">
                        {k}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-gray-100 dark:border-[#1e3054]">
                {selectedAlert.source_name && (
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Fuente</p>
                    <p className="text-xs text-campaign-text dark:text-slate-200 mt-0.5">{selectedAlert.source_name}</p>
                  </div>
                )}
                {selectedAlert.sentiment && (
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Sentimiento</p>
                    <p className={`text-xs font-bold mt-0.5 ${
                      selectedAlert.sentiment === "negative" ? "text-red-500" :
                      selectedAlert.sentiment === "positive" ? "text-emerald-500" : "text-slate-500"
                    }`}>
                      {selectedAlert.sentiment}
                      {typeof selectedAlert.sentiment_score === "number" && ` (${selectedAlert.sentiment_score.toFixed(2)})`}
                    </p>
                  </div>
                )}
                {selectedAlert.timestamp && (
                  <div className="col-span-2">
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Detectado</p>
                    <p className="text-xs text-campaign-text dark:text-slate-200 mt-0.5">
                      {new Date(selectedAlert.timestamp).toLocaleString("es-CO", {
                        weekday: "short", year: "numeric", month: "short", day: "numeric",
                        hour: "2-digit", minute: "2-digit",
                      })}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-gray-100 dark:border-[#1e3054] flex items-center justify-between gap-3">
              {selectedAlert.source_url ? (
                <a
                  href={selectedAlert.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 text-xs font-bold text-campaign-primary hover:underline"
                >
                  Abrir fuente original <ExternalLink size={12} />
                </a>
              ) : <span />}
              <a
                href={`/alertas${selectedAlert.id ? `?id=${selectedAlert.id}` : ""}`}
                onClick={() => setSelectedAlert(null)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-campaign-primary text-white hover:bg-campaign-primary/90"
              >
                Ver en Centro de Alertas
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
