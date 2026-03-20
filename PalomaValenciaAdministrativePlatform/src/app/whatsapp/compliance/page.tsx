"use client";

import { useState, useEffect } from "react";
import { Shield, Clock, Download, CheckCircle2, AlertTriangle, XCircle, Filter } from "lucide-react";
import { getAuditLogAction } from "@/lib/whatsappActions";
import type { AuditEntry } from "@/types/whatsapp";

const verdictConfig: Record<string, { icon: typeof CheckCircle2; bg: string; text: string; label: string }> = {
  APROBADO: { icon: CheckCircle2, bg: "bg-green-50 dark:bg-green-900/20", text: "text-green-600 dark:text-green-400", label: "Aprobado" },
  REQUIERE_AJUSTES: { icon: AlertTriangle, bg: "bg-yellow-50 dark:bg-yellow-900/20", text: "text-yellow-600 dark:text-yellow-400", label: "Ajustes" },
  RECHAZADO: { icon: XCircle, bg: "bg-red-50 dark:bg-red-900/20", text: "text-red-600 dark:text-red-400", label: "Rechazado" },
};

export default function CompliancePage() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [filterVerdict, setFilterVerdict] = useState<string>("all");
  const [filterFeature, setFilterFeature] = useState<string>("all");

  useEffect(() => {
    loadAudit();
  }, []);

  const loadAudit = async () => {
    const data = await getAuditLogAction();
    if (Array.isArray(data)) {
      setEntries(data.map((d: Record<string, unknown>) => ({
        timestamp: String(d.timestamp || ""),
        userId: String(d.user_id || d.userId || ""),
        instance: String(d.instance || ""),
        recipient: String(d.recipient || ""),
        messageType: String(d.message_type || d.messageType || "text"),
        messageContent: String(d.message_content || d.messageContent || ""),
        complianceVerdict: String(d.compliance_verdict || d.complianceVerdict || ""),
        complianceReason: String(d.compliance_reason || d.complianceReason || ""),
        feature: String(d.feature || ""),
      })));
    }
  };

  const filtered = entries.filter(e => {
    if (filterVerdict !== "all" && e.complianceVerdict !== filterVerdict) return false;
    if (filterFeature !== "all" && e.feature !== filterFeature) return false;
    return true;
  });

  const stats = {
    total: entries.length,
    approved: entries.filter(e => e.complianceVerdict === "APROBADO").length,
    adjusted: entries.filter(e => e.complianceVerdict === "REQUIERE_AJUSTES").length,
    rejected: entries.filter(e => e.complianceVerdict === "RECHAZADO").length,
  };

  const approvalRate = stats.total > 0 ? Math.round((stats.approved / stats.total) * 100) : 0;

  const features = [...new Set(entries.map(e => e.feature).filter(Boolean))];

  const exportCSV = () => {
    const headers = ["Fecha", "Usuario", "Destinatario", "Feature", "Veredicto", "Razon", "Contenido"];
    const rows = filtered.map(e => [
      e.timestamp,
      e.userId,
      e.recipient,
      e.feature,
      e.complianceVerdict,
      e.complianceReason.replace(/"/g, '""'),
      e.messageContent.replace(/"/g, '""'),
    ]);
    const csv = [headers.join(","), ...rows.map(r => r.map(c => `"${c}"`).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit_compliance_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black text-campaign-text dark:text-white flex items-center gap-2">
            <Shield size={20} className="text-campaign-primary dark:text-[#4A7AE5]" />
            Compliance Legal
          </h1>
          <p className="text-xs text-campaign-text-sec dark:text-slate-400 mt-1">
            Auditoria de cumplimiento Ley 996 y normativa electoral
          </p>
        </div>
        <button
          onClick={exportCSV}
          className="flex items-center gap-2 px-4 py-2 bg-campaign-primary dark:bg-[#4A7AE5] text-white rounded-xl text-xs font-bold hover:opacity-90 transition-opacity"
        >
          <Download size={14} />
          Exportar CSV
        </button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Mensajes" value={stats.total} color="campaign-primary" />
        <StatCard label="Aprobados" value={stats.approved} percent={approvalRate} color="green-600" />
        <StatCard label="Requieren Ajustes" value={stats.adjusted} color="yellow-600" />
        <StatCard label="Rechazados" value={stats.rejected} color="red-600" />
      </div>

      {/* Ley 996 Reference */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <LeyCard
          title="Silencio Electoral"
          description="Prohibida toda propaganda electoral 48 horas antes de la eleccion. Bloqueo automatico configurado."
          article="Art. 33"
        />
        <LeyCard
          title="Publicacion de Encuestas"
          description="Encuestas deben incluir ficha tecnica: metodologia, universo, margen de error, fecha de realizacion."
          article="Art. 28"
        />
        <LeyCard
          title="Topes de Gasto"
          description="Toda comunicacion cuenta para topes de campana del CNE. Registro automatico en audit log."
          article="Art. 109 CP"
        />
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Filter size={14} className="text-campaign-text-sec" />
          <select
            value={filterVerdict}
            onChange={(e) => setFilterVerdict(e.target.value)}
            className="px-3 py-2 bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] rounded-xl text-xs font-bold text-campaign-text dark:text-white"
          >
            <option value="all">Todos los veredictos</option>
            <option value="APROBADO">Aprobado</option>
            <option value="REQUIERE_AJUSTES">Requiere Ajustes</option>
            <option value="RECHAZADO">Rechazado</option>
          </select>
          <select
            value={filterFeature}
            onChange={(e) => setFilterFeature(e.target.value)}
            className="px-3 py-2 bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] rounded-xl text-xs font-bold text-campaign-text dark:text-white"
          >
            <option value="all">Todas las features</option>
            {features.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
          <span className="text-xs text-campaign-text-sec dark:text-slate-400 ml-auto">
            {filtered.length} registro{filtered.length !== 1 ? "s" : ""}
          </span>
        </div>
      </div>

      {/* Audit Table */}
      <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-100 dark:border-[#1e3054]">
                <th className="text-left px-4 py-3 text-[10px] font-black uppercase tracking-wider text-campaign-text-sec/60 dark:text-slate-500">Fecha</th>
                <th className="text-left px-4 py-3 text-[10px] font-black uppercase tracking-wider text-campaign-text-sec/60 dark:text-slate-500">Usuario</th>
                <th className="text-left px-4 py-3 text-[10px] font-black uppercase tracking-wider text-campaign-text-sec/60 dark:text-slate-500">Destinatario</th>
                <th className="text-left px-4 py-3 text-[10px] font-black uppercase tracking-wider text-campaign-text-sec/60 dark:text-slate-500">Feature</th>
                <th className="text-left px-4 py-3 text-[10px] font-black uppercase tracking-wider text-campaign-text-sec/60 dark:text-slate-500">Veredicto</th>
                <th className="text-left px-4 py-3 text-[10px] font-black uppercase tracking-wider text-campaign-text-sec/60 dark:text-slate-500">Mensaje</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50 dark:divide-[#1e3054]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <Shield size={32} className="mx-auto text-campaign-text-sec/30 mb-3" />
                    <p className="text-sm text-campaign-text-sec dark:text-slate-400">Sin registros de auditoria</p>
                    <p className="text-xs text-campaign-text-sec/50 dark:text-slate-500 mt-1">
                      Los mensajes enviados apareceran aqui con su evaluacion legal
                    </p>
                  </td>
                </tr>
              ) : filtered.map((entry, i) => {
                const vc = verdictConfig[entry.complianceVerdict] || verdictConfig.APROBADO;
                const Icon = vc.icon;
                return (
                  <tr key={i} className="hover:bg-gray-50/50 dark:hover:bg-[#1c2a47]/50 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 text-xs text-campaign-text-sec dark:text-slate-400">
                        <Clock size={10} />
                        {entry.timestamp ? new Date(entry.timestamp).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" }) : "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs font-bold text-campaign-text dark:text-white">
                      {entry.userId}
                    </td>
                    <td className="px-4 py-3 text-xs text-campaign-text-sec dark:text-slate-400">
                      {entry.recipient}
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-campaign-primary/10 text-campaign-primary dark:text-[#4A7AE5] font-bold">
                        {entry.feature}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-black uppercase ${vc.bg} ${vc.text}`}>
                        <Icon size={10} />
                        {vc.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-[200px]">
                      <p className="text-xs text-campaign-text dark:text-white line-clamp-1">{entry.messageContent}</p>
                      {entry.complianceReason && (
                        <p className="text-[10px] text-campaign-text-sec/50 dark:text-slate-500 line-clamp-1 mt-0.5">{entry.complianceReason}</p>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, percent, color }: { label: string; value: number; percent?: number; color: string }) {
  return (
    <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-5">
      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-campaign-text-sec/60 dark:text-slate-500 mb-2">{label}</p>
      <div className="flex items-end gap-2">
        <p className={`text-3xl font-black text-${color} dark:text-${color} tabular-nums`}>{value}</p>
        {percent !== undefined && (
          <span className="text-xs font-bold text-campaign-text-sec dark:text-slate-400 mb-1">({percent}%)</span>
        )}
      </div>
    </div>
  );
}

function LeyCard({ title, description, article }: { title: string; description: string; article: string }) {
  return (
    <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-5">
      <div className="flex items-center gap-2 mb-3">
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-campaign-primary/10 text-campaign-primary dark:text-[#4A7AE5] font-black">
          {article}
        </span>
      </div>
      <h4 className="text-sm font-black text-campaign-text dark:text-white mb-2">{title}</h4>
      <p className="text-xs text-campaign-text-sec dark:text-slate-400 leading-relaxed">{description}</p>
    </div>
  );
}
