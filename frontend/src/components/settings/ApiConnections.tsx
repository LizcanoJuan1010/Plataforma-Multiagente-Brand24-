"use client";

import { useEffect, useState, useCallback } from "react";
import {
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Wifi,
  WifiOff,
  Database,
  MessageCircle,
  FileSpreadsheet,
  Bot,
  Globe,
  Rss,
  Shield,
  Activity,
  Monitor,
  Plus,
  Trash2,
  Pencil,
  X,
  Zap,
  Mail,
  Brain,
  BarChart3,
  Bell,
  HardDrive,
  Lock,
  Terminal,
  Video,
  Scale,
  Landmark,
  type LucideIcon,
} from "lucide-react";
import { apiUrl } from "@/lib/apiBase";

/* ─── Types ──────────────────────────────────────────── */

interface Connection {
  id: string;
  name: string;
  description: string;
  category: string;
  status: "connected" | "error" | "not_configured";
  latency?: number;
  error?: string;
  isCustom?: boolean;
}

interface CustomApiPayload {
  name: string;
  description: string;
  category: string;
  url: string;
  method: string;
  headers: Record<string, string>;
}

/* ─── Category config ────────────────────────────────── */

const CATEGORIES: { value: string; label: string; icon: LucideIcon }[] = [
  { value: "backend", label: "Servicios Backend", icon: Bot },
  { value: "database", label: "Bases de Datos", icon: Database },
  { value: "sheets", label: "Google Sheets", icon: FileSpreadsheet },
  { value: "ai", label: "Inteligencia Artificial", icon: Brain },
  { value: "messaging", label: "Mensajeria", icon: MessageCircle },
  { value: "media", label: "Redes Sociales", icon: Globe },
  { value: "email", label: "Email", icon: Mail },
  { value: "video", label: "Video / Contenido", icon: Video },
  { value: "fiscal", label: "Fiscal / Datos Abiertos", icon: Landmark },
  { value: "legal", label: "Legal", icon: Scale },
  { value: "security", label: "Seguridad / Auth", icon: Lock },
  { value: "tools", label: "Herramientas", icon: Rss },
  { value: "analytics", label: "Analiticas", icon: BarChart3 },
  { value: "storage", label: "Almacenamiento", icon: HardDrive },
  { value: "notifications", label: "Notificaciones Push", icon: Bell },
];

const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.value, c]));

/* ─── Status badge ───────────────────────────────────── */

function StatusBadge({ status }: { status: Connection["status"] }) {
  if (status === "connected") {
    return (
      <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-0.5 sm:py-1 text-[10px] sm:text-[11px] font-bold rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
        <span className="relative flex h-1.5 w-1.5 sm:h-2 sm:w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-1.5 w-1.5 sm:h-2 sm:w-2 bg-emerald-500" />
        </span>
        <span className="hidden xs:inline">Conectado</span>
      </span>
    );
  }
  if (status === "error") {
    return (
      <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-0.5 sm:py-1 text-[10px] sm:text-[11px] font-bold rounded-full bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400">
        <XCircle size={11} />
        <span className="hidden xs:inline">Error</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-0.5 sm:py-1 text-[10px] sm:text-[11px] font-bold rounded-full bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400">
      <AlertTriangle size={11} />
      <span className="hidden xs:inline">Sin configurar</span>
    </span>
  );
}

/* ─── Add / Edit modal ───────────────────────────────── */

function ApiModal({
  initial,
  onClose,
  onSave,
  saving,
}: {
  initial?: CustomApiPayload & { id?: string };
  onClose: () => void;
  onSave: (data: CustomApiPayload) => void;
  saving: boolean;
}) {
  const [name, setName] = useState(initial?.name || "");
  const [description, setDescription] = useState(initial?.description || "");
  const [category, setCategory] = useState(initial?.category || "backend");
  const [url, setUrl] = useState(initial?.url || "");
  const [method, setMethod] = useState(initial?.method || "GET");
  const [headerPairs, setHeaderPairs] = useState<{ key: string; value: string }[]>(
    Object.entries(initial?.headers || {}).map(([key, value]) => ({ key, value }))
  );
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const addHeader = () => setHeaderPairs([...headerPairs, { key: "", value: "" }]);
  const removeHeader = (i: number) => setHeaderPairs(headerPairs.filter((_, idx) => idx !== i));
  const updateHeader = (i: number, field: "key" | "value", val: string) => {
    const copy = [...headerPairs];
    copy[i][field] = val;
    setHeaderPairs(copy);
  };

  const handleTest = async () => {
    if (!url) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch(apiUrl("/api/connections/test"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url,
          method,
          headers: Object.fromEntries(headerPairs.filter((p) => p.key.trim()).map((p) => [p.key, p.value])),
        }),
      });
      const data = await res.json();
      setTestResult({
        ok: data.ok,
        msg: data.ok ? `Conectado (${data.latency}ms)` : data.error || "Error de conexion",
      });
    } catch {
      setTestResult({ ok: false, msg: "Error de red" });
    }
    setTesting(false);
  };

  const handleSave = () => {
    const headers = Object.fromEntries(headerPairs.filter((p) => p.key.trim()).map((p) => [p.key, p.value]));
    onSave({ name, description, category, url, method, headers });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm sm:p-4">
      <div className="bg-white dark:bg-[#162036] rounded-t-2xl sm:rounded-2xl border border-gray-200 dark:border-[#1e3054] shadow-2xl w-full sm:max-w-lg max-h-[90vh] sm:max-h-[85vh] overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white dark:bg-[#162036] p-4 sm:p-5 border-b border-gray-100 dark:border-[#1e3054] flex items-center justify-between">
          <h3 className="text-sm sm:text-base font-black text-campaign-dark dark:text-[#f1f5f9]">
            {initial?.id ? "Editar Conexion API" : "Nueva Conexion API"}
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-[#1e3054] transition-colors">
            <X size={16} className="text-campaign-text-sec" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4">
          {/* Name */}
          <div>
            <label className="block text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-campaign-text-sec mb-1.5">
              Nombre del servicio
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: OpenAI API, Stripe, Telegram Bot..."
              className="w-full px-3 py-2.5 rounded-xl bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-sm text-campaign-dark dark:text-slate-200 focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-[#4A7AE5]/30 focus:border-campaign-primary dark:focus:border-[#4A7AE5] outline-none transition-all"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-campaign-text-sec mb-1.5">
              Descripcion
            </label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Para que se usa esta conexion..."
              className="w-full px-3 py-2.5 rounded-xl bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-sm text-campaign-dark dark:text-slate-200 focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-[#4A7AE5]/30 focus:border-campaign-primary dark:focus:border-[#4A7AE5] outline-none transition-all"
            />
          </div>

          {/* Category */}
          <div>
            <label className="block text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-campaign-text-sec mb-1.5">
              Categoria
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-sm text-campaign-dark dark:text-slate-200 focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-[#4A7AE5]/30 outline-none transition-all"
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          {/* URL + Method */}
          <div>
            <label className="block text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-campaign-text-sec mb-1.5">
              URL del endpoint
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="w-full sm:w-24 px-2.5 py-2.5 rounded-xl bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-xs font-mono text-campaign-dark dark:text-slate-200 outline-none shrink-0"
              >
                <option>GET</option>
                <option>POST</option>
                <option>HEAD</option>
              </select>
              <div className="flex-1 flex gap-2">
                <input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://api.example.com/v1/health"
                  className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-sm font-mono text-campaign-dark dark:text-slate-200 focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-[#4A7AE5]/30 outline-none transition-all"
                />
                <button
                  onClick={handleTest}
                  disabled={!url || testing}
                  className="px-3 py-2.5 rounded-xl bg-campaign-primary/10 dark:bg-[#4A7AE5]/15 text-campaign-primary dark:text-[#4A7AE5] text-xs font-bold hover:bg-campaign-primary/20 dark:hover:bg-[#4A7AE5]/25 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {testing ? <RefreshCw size={14} className="animate-spin" /> : "Probar"}
                </button>
              </div>
            </div>
            {testResult && (
              <p className={`text-[11px] mt-1.5 ${testResult.ok ? "text-emerald-500" : "text-red-500"}`}>
                {testResult.ok ? "✓ " : "✗ "}{testResult.msg}
              </p>
            )}
          </div>

          {/* Headers */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-campaign-text-sec">
                Headers (opcional)
              </label>
              <button onClick={addHeader} className="text-[11px] font-bold text-campaign-primary dark:text-[#4A7AE5] hover:underline">
                + Agregar
              </button>
            </div>
            {headerPairs.length === 0 && (
              <p className="text-[11px] text-campaign-text-sec italic">Sin headers adicionales</p>
            )}
            {headerPairs.map((pair, i) => (
              <div key={i} className="flex gap-2 mb-2">
                <input
                  value={pair.key}
                  onChange={(e) => updateHeader(i, "key", e.target.value)}
                  placeholder="Authorization"
                  className="w-2/5 px-2.5 py-2 rounded-lg bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-xs font-mono text-campaign-dark dark:text-slate-200 outline-none"
                />
                <input
                  value={pair.value}
                  onChange={(e) => updateHeader(i, "value", e.target.value)}
                  placeholder="Bearer sk-..."
                  type="password"
                  className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-xs font-mono text-campaign-dark dark:text-slate-200 outline-none"
                />
                <button onClick={() => removeHeader(i)} className="p-2 rounded-lg hover:bg-red-50 dark:hover:bg-red-500/10 text-red-400 transition-colors shrink-0">
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-white dark:bg-[#162036] p-4 sm:p-5 border-t border-gray-100 dark:border-[#1e3054] flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-xs font-bold text-campaign-text-sec hover:bg-gray-100 dark:hover:bg-[#1e3054] transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={handleSave}
            disabled={!name || !url || saving}
            className="px-4 py-2.5 rounded-xl text-xs font-bold bg-campaign-primary dark:bg-[#4A7AE5] text-white hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : initial?.id ? "Guardar cambios" : "Crear conexion"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Main component ─────────────────────────────────── */

export function ApiConnections() {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastCheck, setLastCheck] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingApi, setEditingApi] = useState<(CustomApiPayload & { id?: string }) | null>(null);
  const [saving, setSaving] = useState(false);
  const [filterCategory, setFilterCategory] = useState<string>("all");

  const fetchStatus = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetch(apiUrl("/api/connections/status"));
      const data = await res.json();
      setConnections(data.connections || []);
      setLastCheck(data.timestamp);
    } catch {
      // silent
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const handleSaveApi = async (data: CustomApiPayload) => {
    setSaving(true);
    try {
      if (editingApi?.id) {
        await fetch(apiUrl("/api/connections/custom"), {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: editingApi.id, ...data }),
        });
      } else {
        await fetch(apiUrl("/api/connections/custom"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        });
      }
      setShowModal(false);
      setEditingApi(null);
      fetchStatus(true);
    } catch {
      // silent
    }
    setSaving(false);
  };

  const handleDeleteApi = async (id: string) => {
    await fetch(apiUrl(`/api/connections/custom?id=${id}`), { method: "DELETE" });
    fetchStatus(true);
  };

  const handleEditApi = (conn: Connection) => {
    setEditingApi({
      id: conn.id,
      name: conn.name,
      description: conn.description,
      category: conn.category,
      url: "",
      method: "GET",
      headers: {},
    });
    setShowModal(true);
  };

  const grouped = connections
    .filter((c) => filterCategory === "all" || c.category === filterCategory)
    .reduce<Record<string, Connection[]>>((acc, c) => {
      (acc[c.category] ??= []).push(c);
      return acc;
    }, {});

  const stats = {
    total: connections.length,
    connected: connections.filter((c) => c.status === "connected").length,
    error: connections.filter((c) => c.status === "error").length,
    notConfigured: connections.filter((c) => c.status === "not_configured").length,
  };

  const usedCategories = [...new Set(connections.map((c) => c.category))];

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <RefreshCw size={24} className="animate-spin text-campaign-primary dark:text-[#4A7AE5]" />
        <span className="ml-3 text-sm text-campaign-text-sec">Verificando conexiones...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="bg-emerald-50 dark:bg-emerald-500/10 rounded-xl p-3 sm:p-4 border border-emerald-100 dark:border-emerald-500/20">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400 sm:w-[18px] sm:h-[18px]" />
            <span className="text-xl sm:text-2xl font-black text-emerald-700 dark:text-emerald-300">{stats.connected}</span>
          </div>
          <p className="text-[10px] sm:text-[11px] font-semibold text-emerald-600/80 dark:text-emerald-400/70 mt-0.5 sm:mt-1">Conectados</p>
        </div>
        <div className="bg-red-50 dark:bg-red-500/10 rounded-xl p-3 sm:p-4 border border-red-100 dark:border-red-500/20">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <XCircle size={16} className="text-red-600 dark:text-red-400 sm:w-[18px] sm:h-[18px]" />
            <span className="text-xl sm:text-2xl font-black text-red-700 dark:text-red-300">{stats.error}</span>
          </div>
          <p className="text-[10px] sm:text-[11px] font-semibold text-red-600/80 dark:text-red-400/70 mt-0.5 sm:mt-1">Con errores</p>
        </div>
        <div className="bg-amber-50 dark:bg-amber-500/10 rounded-xl p-3 sm:p-4 border border-amber-100 dark:border-amber-500/20">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <AlertTriangle size={16} className="text-amber-600 dark:text-amber-400 sm:w-[18px] sm:h-[18px]" />
            <span className="text-xl sm:text-2xl font-black text-amber-700 dark:text-amber-300">{stats.notConfigured}</span>
          </div>
          <p className="text-[10px] sm:text-[11px] font-semibold text-amber-600/80 dark:text-amber-400/70 mt-0.5 sm:mt-1">Sin config</p>
        </div>
      </div>

      {/* Action bar */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:justify-between">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => { setEditingApi(null); setShowModal(true); }}
            className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-[11px] sm:text-xs font-bold bg-campaign-primary dark:bg-[#4A7AE5] text-white hover:opacity-90 transition-opacity"
          >
            <Plus size={14} />
            Nueva conexion
          </button>
          <button
            onClick={() => fetchStatus(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 sm:py-2.5 text-[11px] sm:text-xs font-bold rounded-xl bg-campaign-primary/10 dark:bg-[#4A7AE5]/15 text-campaign-primary dark:text-[#4A7AE5] hover:bg-campaign-primary/20 dark:hover:bg-[#4A7AE5]/25 transition-colors disabled:opacity-50"
          >
            <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />
            Verificar todo
          </button>
        </div>
        <p className="text-[10px] sm:text-[11px] text-campaign-text-sec order-first sm:order-last">
          {lastCheck && `Ultima verificacion: ${new Date(lastCheck).toLocaleTimeString("es-ES")}`}
        </p>
      </div>

      {/* Category filter — scroll on mobile */}
      <div className="overflow-x-auto -mx-3 sm:mx-0 px-3 sm:px-0 scrollbar-hide">
        <div className="flex gap-1.5 w-max sm:w-auto sm:flex-wrap">
          <button
            onClick={() => setFilterCategory("all")}
            className={`px-2.5 py-1.5 rounded-lg text-[10px] sm:text-[11px] font-bold whitespace-nowrap transition-colors ${
              filterCategory === "all"
                ? "bg-campaign-primary dark:bg-[#4A7AE5] text-white"
                : "bg-gray-100 dark:bg-[#0f1729] text-campaign-text-sec hover:bg-gray-200 dark:hover:bg-[#1e3054]"
            }`}
          >
            Todas ({connections.length})
          </button>
          {usedCategories.map((cat) => {
            const cfg = CATEGORY_MAP[cat];
            const Icon = cfg?.icon || Monitor;
            const count = connections.filter((c) => c.category === cat).length;
            return (
              <button
                key={cat}
                onClick={() => setFilterCategory(cat === filterCategory ? "all" : cat)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] sm:text-[11px] font-bold whitespace-nowrap transition-colors ${
                  filterCategory === cat
                    ? "bg-campaign-primary dark:bg-[#4A7AE5] text-white"
                    : "bg-gray-100 dark:bg-[#0f1729] text-campaign-text-sec hover:bg-gray-200 dark:hover:bg-[#1e3054]"
                }`}
              >
                <Icon size={11} />
                {cfg?.label || cat} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Connection Groups */}
      {Object.entries(grouped).map(([category, items]) => {
        const cfg = CATEGORY_MAP[category];
        const Icon = cfg?.icon || Monitor;
        return (
          <div key={category}>
            <div className="flex items-center gap-2 mb-2 sm:mb-3">
              <Icon size={14} className="text-campaign-primary dark:text-[#4A7AE5]" />
              <h3 className="text-[10px] sm:text-xs font-black uppercase tracking-widest text-campaign-text-sec">
                {cfg?.label || category}
              </h3>
            </div>
            <div className="space-y-2">
              {items.map((conn) => (
                <div
                  key={conn.id}
                  className="bg-white/80 dark:bg-[#162036] rounded-xl border border-gray-100 dark:border-[#1e3054] p-3 sm:p-4 transition-all hover:shadow-sm"
                >
                  {/* Mobile: vertical stack / Desktop: horizontal */}
                  <div className="flex items-start sm:items-center gap-3">
                    <div
                      className={`w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center shrink-0 ${
                        conn.status === "connected"
                          ? "bg-emerald-50 dark:bg-emerald-500/10"
                          : conn.status === "error"
                          ? "bg-red-50 dark:bg-red-500/10"
                          : "bg-gray-50 dark:bg-[#0f1729]"
                      }`}
                    >
                      {conn.status === "connected" ? (
                        <Wifi size={16} className="text-emerald-500 sm:w-[18px] sm:h-[18px]" />
                      ) : conn.status === "error" ? (
                        <WifiOff size={16} className="text-red-500 sm:w-[18px] sm:h-[18px]" />
                      ) : (
                        <Shield size={16} className="text-gray-400 sm:w-[18px] sm:h-[18px]" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-xs sm:text-sm font-bold text-campaign-dark dark:text-[#f1f5f9]">
                          {conn.name}
                        </p>
                        {conn.isCustom && (
                          <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-campaign-primary/10 dark:bg-[#4A7AE5]/15 text-campaign-primary dark:text-[#4A7AE5]">
                            CUSTOM
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] sm:text-[11px] text-campaign-text-sec truncate">{conn.description}</p>
                      {conn.error && conn.status !== "connected" && (
                        <p className="text-[9px] sm:text-[10px] text-red-500 dark:text-red-400 mt-0.5 sm:mt-1 truncate">{conn.error}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
                      {conn.latency !== undefined && conn.status === "connected" && (
                        <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono text-campaign-text-sec">
                          <Activity size={10} />
                          {conn.latency}ms
                        </span>
                      )}
                      <StatusBadge status={conn.status} />
                      {conn.isCustom && (
                        <div className="flex items-center gap-0.5">
                          <button
                            onClick={() => handleEditApi(conn)}
                            className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-[#1e3054] text-campaign-text-sec transition-colors"
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            onClick={() => handleDeleteApi(conn.id)}
                            className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-500/10 text-red-400 transition-colors"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                  {/* Latency on mobile */}
                  {conn.latency !== undefined && conn.status === "connected" && (
                    <div className="sm:hidden mt-2 pt-2 border-t border-gray-50 dark:border-[#1e3054]">
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono text-campaign-text-sec">
                        <Activity size={10} />
                        {conn.latency}ms latencia
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}

      {Object.keys(grouped).length === 0 && (
        <div className="text-center py-12">
          <Zap size={32} className="mx-auto text-campaign-text-sec mb-3 opacity-30" />
          <p className="text-sm text-campaign-text-sec">No hay conexiones en esta categoria</p>
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <ApiModal
          initial={editingApi || undefined}
          onClose={() => { setShowModal(false); setEditingApi(null); }}
          onSave={handleSaveApi}
          saving={saving}
        />
      )}
    </div>
  );
}
