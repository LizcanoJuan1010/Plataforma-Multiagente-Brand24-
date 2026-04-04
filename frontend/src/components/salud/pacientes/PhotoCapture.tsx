"use client";

import React, { useState, useRef, useCallback, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Camera, Upload, X, Check, RotateCcw } from "lucide-react";

interface PhotoCaptureProps {
  currentPhotoUrl?: string;
  iniciales: string;
  onPhotoCapture: (base64: string) => void;
  disabled?: boolean;
}

type Mode = "idle" | "options" | "camera" | "upload" | "preview";

export default function PhotoCapture({
  currentPhotoUrl,
  iniciales,
  onPhotoCapture,
  disabled = false,
}: PhotoCaptureProps) {
  const [mode, setMode] = useState<Mode>("idle");
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState("");

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const close = useCallback(() => {
    stopCamera();
    setMode("idle");
    setPreviewSrc(null);
    setCameraError("");
  }, [stopCamera]);

  const startCamera = useCallback(async () => {
    setMode("camera");
    setCameraError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraError("No se pudo acceder a la camara. Verifica los permisos.");
    }
  }, []);

  const capturePhoto = useCallback(() => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    setPreviewSrc(dataUrl);
    stopCamera();
    setMode("preview");
  }, [stopCamera]);

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (!file.type.startsWith("image/")) return;
      const reader = new FileReader();
      reader.onload = () => {
        setPreviewSrc(reader.result as string);
        setMode("preview");
      };
      reader.readAsDataURL(file);
    },
    []
  );

  const confirmPhoto = useCallback(() => {
    if (previewSrc) {
      onPhotoCapture(previewSrc);
    }
    close();
  }, [previewSrc, onPhotoCapture, close]);

  const retry = useCallback(() => {
    setPreviewSrc(null);
    startCamera();
  }, [startCamera]);

  // cleanup on unmount
  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const displaySrc = currentPhotoUrl || null;

  return (
    <>
      {/* Avatar / trigger */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setMode("options")}
        className="relative group w-20 h-20 rounded-full overflow-hidden shrink-0 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 focus:ring-offset-slate-900"
      >
        {displaySrc ? (
          <img
            src={displaySrc}
            alt="Foto del paciente"
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-blue-500/15 text-blue-400 flex items-center justify-center font-bold text-2xl">
            {iniciales}
          </div>
        )}
        {!disabled && (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <Camera size={20} className="text-white" />
          </div>
        )}
      </button>

      {/* Options popup */}
      <AnimatePresence>
        {mode === "options" && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
            onClick={close}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="bg-slate-900 border border-slate-700 rounded-xl p-6 space-y-3 w-72"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-sm font-semibold text-slate-200 text-center mb-4">
                Foto del paciente
              </h3>
              <button
                type="button"
                onClick={startCamera}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-sm font-medium transition-colors"
              >
                <Camera size={18} className="text-blue-400" />
                Tomar foto
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("upload");
                  setTimeout(() => fileInputRef.current?.click(), 50);
                }}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-sm font-medium transition-colors"
              >
                <Upload size={18} className="text-emerald-400" />
                Subir foto
              </button>
              <button
                type="button"
                onClick={close}
                className="w-full text-center text-xs text-slate-500 hover:text-slate-400 pt-2 transition-colors"
              >
                Cancelar
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Camera modal */}
      <AnimatePresence>
        {mode === "camera" && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="bg-slate-900 border border-slate-700 rounded-xl overflow-hidden w-full max-w-lg mx-4"
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
                <h3 className="text-sm font-semibold text-slate-200">Tomar foto</h3>
                <button type="button" onClick={close} className="text-slate-500 hover:text-slate-300">
                  <X size={18} />
                </button>
              </div>
              <div className="relative bg-black aspect-[4/3] flex items-center justify-center">
                {cameraError ? (
                  <p className="text-sm text-rose-400 px-4 text-center">{cameraError}</p>
                ) : (
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
              <div className="flex items-center justify-center gap-4 p-4">
                {!cameraError && (
                  <button
                    type="button"
                    onClick={capturePhoto}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
                  >
                    <Camera size={16} />
                    Capturar
                  </button>
                )}
                <button
                  type="button"
                  onClick={close}
                  className="px-4 py-2.5 rounded-lg border border-slate-700 text-slate-300 hover:text-white text-sm font-semibold transition-colors"
                >
                  Cancelar
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Preview modal */}
      <AnimatePresence>
        {mode === "preview" && previewSrc && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="bg-slate-900 border border-slate-700 rounded-xl overflow-hidden w-full max-w-lg mx-4"
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
                <h3 className="text-sm font-semibold text-slate-200">Vista previa</h3>
                <button type="button" onClick={close} className="text-slate-500 hover:text-slate-300">
                  <X size={18} />
                </button>
              </div>
              <div className="bg-black aspect-[4/3] flex items-center justify-center">
                <img
                  src={previewSrc}
                  alt="Preview"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="flex items-center justify-center gap-4 p-4">
                <button
                  type="button"
                  onClick={confirmPhoto}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
                >
                  <Check size={16} />
                  Usar esta foto
                </button>
                <button
                  type="button"
                  onClick={retry}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-700 text-slate-300 hover:text-white text-sm font-semibold transition-colors"
                >
                  <RotateCcw size={16} />
                  Reintentar
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hidden file input for upload mode */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
        onClick={(e) => {
          // reset so the same file can be selected again
          (e.target as HTMLInputElement).value = "";
        }}
      />

      {/* Hidden canvas for camera capture */}
      <canvas ref={canvasRef} className="hidden" />
    </>
  );
}
