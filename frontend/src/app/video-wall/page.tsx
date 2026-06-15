"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Cctv, Cpu, Loader2, AlertTriangle, ListVideo } from "lucide-react";
import { fetchCameras, fetchModuleStatus, deleteCamera } from "@/lib/cameraApi";
import { useCameraStream } from "@/hooks/useCameraStream";
import { CameraTile } from "@/components/video-wall/CameraTile";
import { ConnectCameraModal } from "@/components/video-wall/ConnectCameraModal";
import type { Camera, CameraEvent, ModuleStatus } from "@/types/camera";

export default function VideoWallPage() {
  const [cameras, setCameras] = useState<Camera[]>([]);
  const [status, setStatus] = useState<ModuleStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);

  const { events, connected } = useCameraStream();

  const load = useCallback(async () => {
    setError(null);
    try {
      const [cams, st] = await Promise.all([fetchCameras(), fetchModuleStatus()]);
      setCameras(cams);
      setStatus(st);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al cargar");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const eventsByCamera = useMemo(() => {
    const map: Record<string, CameraEvent[]> = {};
    for (const ev of events) {
      (map[ev.camera_id] ||= []).push(ev);
    }
    return map;
  }, [events]);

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
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-campaign-primary dark:text-white flex items-center gap-2">
            <Cctv className="text-blue-500" /> Video Wall
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Monitoreo y análisis de cámaras con visión computacional.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/video-wall/eventos"
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-[#1e3054] text-slate-600 dark:text-slate-300 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <ListVideo size={16} /> Eventos
          </Link>
          <button
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold"
          >
            <Plus size={16} /> Conectar cámara
          </button>
        </div>
      </div>

      {/* Chips de estado */}
      {status && (
        <div className="flex flex-wrap gap-2">
          <StatChip label="Cámaras" value={status.cameras} />
          <StatChip label="En línea" value={status.online} accent="emerald" />
          <StatChip label="Eventos 24h" value={status.events_24h} accent="amber" />
          <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border ${connected ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" : "bg-slate-500/10 text-slate-400 border-slate-500/20"}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${connected ? "bg-emerald-400 animate-pulse" : "bg-slate-400"}`} /> {connected ? "En vivo" : "Reconectando…"}
          </span>
        </div>
      )}

      {/* Banner GPU pendiente */}
      {status && !status.gpu_configured && (
        <div className="flex items-start gap-3 p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-300">
          <Cpu size={20} className="mt-0.5 shrink-0" />
          <div className="text-sm">
            <p className="font-semibold">Servicio de visión (GPU) aún no conectado.</p>
            <p className="text-amber-300/80 mt-0.5">
              Puedes registrar cámaras y configurarlas desde ya. El streaming en vivo, las anotaciones
              y el análisis se activarán automáticamente cuando la GPU esté disponible.
            </p>
          </div>
        </div>
      )}

      {/* Contenido */}
      {loading ? (
        <div className="flex items-center justify-center py-20 text-slate-500">
          <Loader2 className="animate-spin mr-2" /> Cargando…
        </div>
      ) : error ? (
        <div className="flex items-center gap-2 p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
          <AlertTriangle size={18} /> {error}
        </div>
      ) : cameras.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
          <Cctv size={44} className="text-slate-600" strokeWidth={1.3} />
          <p className="text-slate-400">Aún no hay cámaras conectadas.</p>
          <button
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold"
          >
            <Plus size={16} /> Conectar la primera cámara
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {cameras.map((cam) => (
            <CameraTile
              key={cam.id}
              camera={cam}
              events={eventsByCamera[cam.id] || []}
              mediaReady={!!status?.media_configured}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}

      <ConnectCameraModal open={showModal} onClose={() => setShowModal(false)} onCreated={load} />
    </div>
  );
}

function StatChip({ label, value, accent }: { label: string; value: number; accent?: "emerald" | "amber" }) {
  const cls =
    accent === "emerald"
      ? "text-emerald-400 border-emerald-500/20 bg-emerald-500/10"
      : accent === "amber"
      ? "text-amber-400 border-amber-500/20 bg-amber-500/10"
      : "text-slate-300 border-slate-500/20 bg-slate-500/10";
  return (
    <span className={`inline-flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full border ${cls}`}>
      {label}: <span className="font-black">{value}</span>
    </span>
  );
}
