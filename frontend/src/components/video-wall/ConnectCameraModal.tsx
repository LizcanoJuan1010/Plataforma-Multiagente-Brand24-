"use client";

import { useEffect, useState } from "react";
import { X, Camera as CameraIcon, Plug, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
import { createCamera, fetchProviders, probeCamera } from "@/lib/cameraApi";
import type { ProviderOption, ProbeResult } from "@/types/camera";

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}

const FALLBACK_PROVIDERS: ProviderOption[] = [
  { value: "hikvision", label: "Hikvision / Hilook", default_port: 554 },
  { value: "dahua", label: "Dahua / Imou", default_port: 554 },
  { value: "axis", label: "Axis", default_port: 554 },
  { value: "onvif", label: "ONVIF (auto)", default_port: 80 },
  { value: "manual", label: "RTSP manual", default_port: 554 },
];

const DETECT_OPTIONS = [
  { value: "person", label: "Personas" },
  { value: "vehicle", label: "Vehículos" },
  { value: "animal", label: "Animales" },
  { value: "bag", label: "Objetos/bolsos" },
];

const inputCls =
  "w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-blue-500/40 outline-none";
const labelCls =
  "block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2";

export function ConnectCameraModal({ open, onClose, onCreated }: Props) {
  const [providers, setProviders] = useState<ProviderOption[]>(FALLBACK_PROVIDERS);
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [provider, setProvider] = useState("hikvision");
  const [host, setHost] = useState("");
  const [port, setPort] = useState("554");
  const [channel, setChannel] = useState("1");
  const [streamPath, setStreamPath] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [detect, setDetect] = useState<string[]>(["person", "vehicle"]);
  const [rulesEnabled, setRulesEnabled] = useState(true);

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    fetchProviders().then(setProviders).catch(() => setProviders(FALLBACK_PROVIDERS));
    // reset al abrir
    setName(""); setLocation(""); setProvider("hikvision"); setHost("");
    setPort("554"); setChannel("1"); setStreamPath(""); setUsername(""); setPassword("");
    setDetect(["person", "vehicle"]); setRulesEnabled(true);
    setProbe(null); setError(null);
  }, [open]);

  if (!open) return null;

  const isManual = provider === "manual" || provider === "onvif";

  const toggleDetect = (v: string) =>
    setDetect((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));

  const onProviderChange = (v: string) => {
    setProvider(v);
    const p = providers.find((x) => x.value === v);
    if (p) setPort(String(p.default_port));
  };

  const handleTest = async () => {
    setTesting(true);
    setProbe(null);
    try {
      const res = await probeCamera({
        provider, host, port: Number(port) || undefined, channel,
        stream_path: streamPath || undefined, username, password,
      });
      setProbe(res);
    } catch (e) {
      setProbe({ available: false, detail: e instanceof Error ? e.message : "Error" });
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !host) return;
    setSaving(true);
    setError(null);
    try {
      await createCamera({
        name,
        location: location || undefined,
        provider,
        host,
        port: Number(port) || undefined,
        channel,
        stream_path: streamPath || undefined,
        username: username || undefined,
        password: password || undefined,
        analytics: {
          detect,
          rules_enabled: rulesEnabled,
          lpr_enabled: false,
          face_enabled: false,
        },
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear la cámara");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-[#0f1a2e] rounded-2xl border border-gray-200 dark:border-[#1e3054] w-full max-w-lg max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-[#1e3054] sticky top-0 bg-white dark:bg-[#0f1a2e] z-10">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-500/10 text-blue-500 rounded-lg">
              <CameraIcon size={18} />
            </div>
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">Conectar cámara</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 text-gray-400">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Identificación */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Nombre</label>
              <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required placeholder="Entrada principal" />
            </div>
            <div>
              <label className={labelCls}>Ubicación</label>
              <input className={inputCls} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Sede norte" />
            </div>
          </div>

          {/* Conexión */}
          <div>
            <label className={labelCls}>Proveedor</label>
            <select className={inputCls} value={provider} onChange={(e) => onProviderChange(e.target.value)}>
              {providers.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className={labelCls}>IP / Host</label>
              <input className={inputCls} value={host} onChange={(e) => setHost(e.target.value)} required placeholder="192.168.1.64" />
            </div>
            <div>
              <label className={labelCls}>Puerto</label>
              <input className={inputCls} type="number" value={port} onChange={(e) => setPort(e.target.value)} placeholder="554" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Canal</label>
              <input className={inputCls} value={channel} onChange={(e) => setChannel(e.target.value)} placeholder="1" />
            </div>
          </div>

          {isManual && (
            <div>
              <label className={labelCls}>Ruta RTSP {provider === "onvif" ? "(opcional, ONVIF auto-descubre)" : "(manual)"}</label>
              <input className={inputCls} value={streamPath} onChange={(e) => setStreamPath(e.target.value)} placeholder="/Streaming/Channels/101" />
            </div>
          )}

          {/* Credenciales */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Usuario</label>
              <input className={inputCls} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="admin" autoComplete="off" />
            </div>
            <div>
              <label className={labelCls}>Contraseña</label>
              <input className={inputCls} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" autoComplete="new-password" />
            </div>
          </div>
          <p className="text-[11px] text-slate-500 -mt-2">Las credenciales se cifran en el servidor y nunca se muestran.</p>

          {/* Análisis */}
          <div>
            <label className={labelCls}>¿Qué detectar?</label>
            <div className="grid grid-cols-2 gap-2">
              {DETECT_OPTIONS.map((o) => {
                const sel = detect.includes(o.value);
                return (
                  <button
                    key={o.value}
                    type="button"
                    onClick={() => toggleDetect(o.value)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm transition-all ${
                      sel
                        ? "border-blue-500 bg-blue-500/10 text-blue-400"
                        : "border-gray-200 dark:border-[#1e3054] text-gray-500 dark:text-slate-400"
                    }`}
                  >
                    <span className={`w-4 h-4 rounded border flex items-center justify-center ${sel ? "border-blue-500 bg-blue-500" : "border-slate-500"}`}>
                      {sel && <CheckCircle2 size={11} className="text-white" />}
                    </span>
                    {o.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-center justify-between gap-2 px-1">
            <span className="text-sm text-gray-700 dark:text-slate-300">Activar reglas (zonas, intrusión, aforo)</span>
            <button
              type="button"
              onClick={() => setRulesEnabled((v) => !v)}
              className={`relative w-11 h-6 rounded-full transition-colors ${rulesEnabled ? "bg-emerald-500" : "bg-slate-600"}`}
            >
              <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${rulesEnabled ? "translate-x-5" : "translate-x-0"}`} />
            </button>
          </label>

          {/* Probar conexión */}
          <div className="rounded-lg border border-gray-200 dark:border-[#1e3054] p-3 space-y-2">
            <button
              type="button"
              onClick={handleTest}
              disabled={testing || !host}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-700/60 hover:bg-slate-700 disabled:opacity-50 text-white text-sm font-semibold"
            >
              {testing ? <Loader2 size={15} className="animate-spin" /> : <Plug size={15} />}
              Probar conexión
            </button>
            {probe && (
              <div className={`flex items-start gap-2 text-xs rounded-lg p-2 ${probe.available ? "bg-emerald-500/10 text-emerald-400" : "bg-amber-500/10 text-amber-400"}`}>
                {probe.available ? <CheckCircle2 size={14} className="mt-0.5" /> : <AlertTriangle size={14} className="mt-0.5" />}
                <div>
                  {probe.detail && <p>{probe.detail}</p>}
                  {probe.rtsp_preview && <p className="mt-1 font-mono text-[10px] text-slate-400 break-all">{probe.rtsp_preview}</p>}
                </div>
              </div>
            )}
          </div>

          {error && (
            <div className="flex items-center gap-2 text-sm text-rose-400 bg-rose-500/10 rounded-lg p-2">
              <AlertTriangle size={15} /> {error}
            </div>
          )}

          {/* Acciones */}
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 rounded-lg border border-gray-200 dark:border-[#1e3054] text-gray-600 dark:text-slate-400 text-sm font-semibold hover:bg-gray-50 dark:hover:bg-white/5">
              Cancelar
            </button>
            <button type="submit" disabled={saving || !name || !host} className="flex-1 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2">
              {saving ? <Loader2 size={15} className="animate-spin" /> : null}
              Guardar cámara
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
