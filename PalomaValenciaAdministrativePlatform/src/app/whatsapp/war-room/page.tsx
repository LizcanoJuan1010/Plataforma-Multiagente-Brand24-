"use client";

import { useState, useEffect, useRef } from "react";
import { AlertTriangle, Shield, Clock, Radio } from "lucide-react";
import type { CrisisAlert } from "@/types/whatsapp";
import { getSSEBaseUrl } from "@/lib/sseUrl";

const severityColors: Record<number, { bg: string; border: string; text: string; label: string }> = {
  1: { bg: "bg-green-50 dark:bg-green-900/20", border: "border-green-200 dark:border-green-900/30", text: "text-green-700 dark:text-green-400", label: "Menor" },
  2: { bg: "bg-blue-50 dark:bg-blue-900/20", border: "border-blue-200 dark:border-blue-900/30", text: "text-blue-700 dark:text-blue-400", label: "Bajo" },
  3: { bg: "bg-yellow-50 dark:bg-yellow-900/20", border: "border-yellow-200 dark:border-yellow-900/30", text: "text-yellow-700 dark:text-yellow-400", label: "Medio" },
  4: { bg: "bg-orange-50 dark:bg-orange-900/20", border: "border-orange-200 dark:border-orange-900/30", text: "text-orange-700 dark:text-orange-400", label: "Alto" },
  5: { bg: "bg-red-50 dark:bg-red-900/20", border: "border-red-200 dark:border-red-900/30", text: "text-red-700 dark:text-red-400", label: "Critico" },
};

export default function WarRoomPage() {
  const [alerts, setAlerts] = useState<CrisisAlert[]>([]);
  const [selectedAlert, setSelectedAlert] = useState<CrisisAlert | null>(null);
  const [connected, setConnected] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    // Load historical alerts (proxied to PalomaOS via next.config rewrites)
    fetch("/api/whatsapp/alerts/history")
      .then(r => r.json())
      .then(data => {
        if (Array.isArray(data)) {
          setAlerts(data.map(mapAlert));
        }
      })
      .catch(() => {});

    // Connect to SSE stream (direct to PalomaOS in production to avoid proxy timeouts)
    const es = new EventSource(`${getSSEBaseUrl()}/api/whatsapp/alerts`);
    eventSourceRef.current = es;

    es.addEventListener("alert", (e) => {
      try {
        const alert = mapAlert(JSON.parse(e.data));
        setAlerts(prev => [alert, ...prev]);
      } catch {}
    });

    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);

    return () => es.close();
  }, []);

  function mapAlert(raw: Record<string, unknown>): CrisisAlert {
    return {
      timestamp: String(raw.timestamp || ""),
      severity: Number(raw.severity || 3),
      sourceGroup: String(raw.source_group || raw.sourceGroup || raw.group_jid || ""),
      triggerMessage: String(raw.trigger_message || raw.triggerMessage || ""),
      aiAnalysis: String(raw.ai_analysis || raw.aiAnalysis || ""),
      suggestedResponse: String(raw.suggested_response || raw.suggestedResponse || ""),
      status: (raw.status as CrisisAlert["status"]) || "new",
      keywords: (raw.keywords as string[]) || [],
      senderName: String(raw.sender_name || raw.senderName || ""),
    };
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black text-campaign-text dark:text-white flex items-center gap-2">
            <AlertTriangle size={20} className="text-campaign-red" />
            War Room
          </h1>
          <p className="text-xs text-campaign-text-sec dark:text-slate-400 mt-1">
            Deteccion y respuesta a crisis en tiempo real
          </p>
        </div>
        <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold ${
          connected ? "bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400" : "bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400"
        }`}>
          <Radio size={12} className={connected ? "animate-pulse" : ""} />
          {connected ? "En vivo" : "Desconectado"}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Alert Feed */}
        <div className="lg:col-span-2 bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] overflow-hidden">
          <div className="p-4 border-b border-gray-100 dark:border-[#1e3054]">
            <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500">
              Alertas ({alerts.length})
            </h3>
          </div>
          <div className="max-h-[600px] overflow-y-auto divide-y divide-gray-50 dark:divide-[#1e3054]">
            {alerts.length === 0 ? (
              <div className="p-8 text-center">
                <Shield size={32} className="mx-auto text-campaign-text-sec/30 mb-3" />
                <p className="text-sm text-campaign-text-sec dark:text-slate-400">Sin alertas activas</p>
                <p className="text-xs text-campaign-text-sec/50 dark:text-slate-500 mt-1">
                  El sistema monitorea grupos de WhatsApp en busca de crisis
                </p>
              </div>
            ) : alerts.map((alert, i) => {
              const sev = severityColors[alert.severity] || severityColors[3];
              return (
                <button
                  key={`${alert.timestamp}-${i}`}
                  onClick={() => setSelectedAlert(alert)}
                  className={`w-full text-left p-4 hover:bg-gray-50 dark:hover:bg-[#1c2a47] transition-colors ${
                    selectedAlert === alert ? "bg-gray-50 dark:bg-[#1c2a47]" : ""
                  }`}
                >
                  <div className="flex items-center gap-2 mb-2">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${sev.bg} ${sev.text} border ${sev.border}`}>
                      SEV-{alert.severity} {sev.label}
                    </span>
                    <span className="text-[10px] text-campaign-text-sec/50 dark:text-slate-500 flex items-center gap-1">
                      <Clock size={10} />
                      {new Date(alert.timestamp).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                  <p className="text-sm text-campaign-text dark:text-white line-clamp-2">
                    {alert.triggerMessage}
                  </p>
                  {alert.keywords && alert.keywords.length > 0 && (
                    <div className="flex gap-1 mt-2 flex-wrap">
                      {alert.keywords.map(kw => (
                        <span key={kw} className="text-[10px] px-1.5 py-0.5 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 rounded-full">
                          {kw}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Alert Detail */}
        <div className="lg:col-span-3 bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
          {selectedAlert ? (
            <div className="space-y-6">
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <span className={`px-3 py-1 rounded-full text-xs font-black uppercase ${
                    (severityColors[selectedAlert.severity] || severityColors[3]).bg
                  } ${(severityColors[selectedAlert.severity] || severityColors[3]).text} border ${
                    (severityColors[selectedAlert.severity] || severityColors[3]).border
                  }`}>
                    Severidad {selectedAlert.severity}/5
                  </span>
                  <span className="text-xs text-campaign-text-sec dark:text-slate-400">
                    {new Date(selectedAlert.timestamp).toLocaleString("es-CO")}
                  </span>
                </div>
                {selectedAlert.senderName && (
                  <p className="text-xs text-campaign-text-sec dark:text-slate-400">
                    Remitente: <strong>{selectedAlert.senderName}</strong>
                  </p>
                )}
              </div>

              <div>
                <h4 className="text-xs font-black uppercase tracking-wider text-campaign-text-sec/60 dark:text-slate-500 mb-2">Mensaje que genero la alerta</h4>
                <div className="bg-red-50/50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/20 rounded-2xl p-4">
                  <p className="text-sm text-campaign-text dark:text-white">{selectedAlert.triggerMessage}</p>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-black uppercase tracking-wider text-campaign-text-sec/60 dark:text-slate-500 mb-2">Analisis de IA</h4>
                <div className="bg-gray-50 dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-4">
                  <p className="text-sm text-campaign-text dark:text-white whitespace-pre-wrap">{selectedAlert.aiAnalysis}</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center h-full min-h-[400px]">
              <div className="text-center">
                <AlertTriangle size={48} className="mx-auto text-campaign-text-sec/20 mb-4" />
                <p className="text-campaign-text-sec dark:text-slate-400 font-bold">Selecciona una alerta</p>
                <p className="text-xs text-campaign-text-sec/50 dark:text-slate-500 mt-1">para ver el analisis detallado</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
