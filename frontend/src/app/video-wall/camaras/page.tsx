"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, Loader2, AlertTriangle, Wifi, WifiOff, Camera as CameraIcon, RefreshCw } from "lucide-react";
import { fetchCameras, deleteCamera } from "@/lib/cameraApi";
import { ConnectCameraModal } from "@/components/video-wall/ConnectCameraModal";
import type { Camera } from "@/types/camera";

export default function CamarasPage() {
  const [cameras, setCameras] = useState<Camera[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setCameras(await fetchCameras());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al cargar");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleDelete = async (id: string) => {
    if (!confirm("¿Eliminar esta cámara?")) return;
    try {
      await deleteCamera(id);
      setCameras((prev) => prev.filter((c) => c.id !== id));
    } catch (e) {
      alert(e instanceof Error ? e.message : "No se pudo eliminar");
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-campaign-primary dark:text-white">Cámaras</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Gestiona las cámaras conectadas.</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold"
        >
          <Plus size={16} /> Conectar cámara
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-slate-500">
          <Loader2 className="animate-spin mr-2" /> Cargando…
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center gap-3 py-14 px-4 text-center rounded-2xl border border-rose-500/30 bg-rose-500/[0.06]">
          <AlertTriangle size={36} className="text-rose-400" strokeWidth={1.4} />
          <p className="text-rose-300 font-semibold">No se pudo cargar el listado</p>
          <p className="text-sm text-slate-400 max-w-md">{error}</p>
          <button
            onClick={load}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-700 text-slate-200 text-sm font-semibold hover:bg-white/5"
          >
            <RefreshCw size={16} /> Reintentar
          </button>
        </div>
      ) : cameras.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 py-16 px-4 text-center rounded-2xl border border-slate-800 bg-slate-900/40">
          <CameraIcon size={42} className="text-slate-600" strokeWidth={1.3} />
          <p className="text-base font-semibold text-slate-200">No hay cámaras registradas</p>
          <p className="text-sm text-slate-400 max-w-md">Conecta una cámara para verla en el Video Wall.</p>
          <button
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold mt-1"
          >
            <Plus size={16} /> Conectar cámara
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 divide-y divide-slate-800 overflow-hidden">
          {cameras.map((cam) => {
            const online = cam.status === "online";
            return (
              <div key={cam.id} className="flex items-center gap-4 p-4 hover:bg-white/[0.02]">
                <div className={`p-2 rounded-lg ${online ? "bg-emerald-500/10 text-emerald-400" : "bg-slate-700/40 text-slate-400"}`}>
                  {online ? <Wifi size={18} /> : <WifiOff size={18} />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-100 truncate">{cam.name}</p>
                  <p className="text-xs text-slate-500 truncate">
                    {cam.provider} · {cam.host}:{cam.port ?? 554} · canal {cam.channel}
                    {cam.location ? ` · ${cam.location}` : ""}
                  </p>
                </div>
                <div className="hidden sm:flex flex-wrap gap-1 justify-end max-w-[180px]">
                  {cam.analytics?.detect?.map((d) => (
                    <span key={d} className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">{d}</span>
                  ))}
                </div>
                <button
                  onClick={() => handleDelete(cam.id)}
                  title="Eliminar"
                  className="p-2 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <ConnectCameraModal open={showModal} onClose={() => setShowModal(false)} onCreated={load} />
    </div>
  );
}
