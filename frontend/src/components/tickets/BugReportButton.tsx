"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { apiUrl } from "@/lib/apiBase";
import {
  Bug,
  X,
  Send,
  Camera,
  AlertTriangle,
  ChevronDown,
  ImagePlus,
  Loader2,
  CheckCircle2,
} from "lucide-react";

const SEVERITY_OPTIONS = [
  { value: "baja", label: "Baja", color: "text-green-400", bg: "bg-green-400/10 border-green-400/20" },
  { value: "media", label: "Media", color: "text-yellow-400", bg: "bg-yellow-400/10 border-yellow-400/20" },
  { value: "alta", label: "Alta", color: "text-orange-400", bg: "bg-orange-400/10 border-orange-400/20" },
  { value: "critica", label: "Critica", color: "text-red-400", bg: "bg-red-400/10 border-red-400/20" },
];

const URGENCY_OPTIONS = [
  { value: "baja", label: "Baja", color: "text-emerald-400", bg: "bg-emerald-400/10 border-emerald-400/20" },
  { value: "media", label: "Media", color: "text-amber-400", bg: "bg-amber-400/10 border-amber-400/20" },
  { value: "alta", label: "Alta", color: "text-red-400", bg: "bg-red-400/10 border-red-400/20" },
];

export function BugReportButton() {
  const [isOpen, setIsOpen] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [screenshot, setScreenshot] = useState<string>("");
  const [extraImage, setExtraImage] = useState<string>("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState("media");
  const [urgency, setUrgency] = useState("media");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const pathname = usePathname();
  const { data: session } = useSession();

  const resetForm = useCallback(() => {
    setTitle("");
    setDescription("");
    setSeverity("media");
    setUrgency("media");
    setScreenshot("");
    setExtraImage("");
  }, []);

  const captureScreenshot = useCallback(async () => {
    setIsCapturing(true);
    try {
      const html2canvas = (await import("html2canvas")).default;
      const canvas = await html2canvas(document.body, {
        scale: 0.75,
        useCORS: true,
        allowTaint: true,
        backgroundColor: "#0f172a",
        logging: false,
        ignoreElements: (el) => {
          return el.id === "bug-report-overlay" || el.id === "bug-report-btn";
        },
      });

      // Compress to JPEG for smaller size
      const dataUrl = canvas.toDataURL("image/jpeg", 0.6);
      setScreenshot(dataUrl);
    } catch (err) {
      console.error("Screenshot capture failed:", err);
      toast.error("No se pudo capturar la pantalla");
    } finally {
      setIsCapturing(false);
    }
  }, []);

  const handleOpen = useCallback(async () => {
    // Capture screenshot BEFORE opening modal
    await captureScreenshot();
    setIsOpen(true);
  }, [captureScreenshot]);

  const handleClose = useCallback(() => {
    setIsOpen(false);
    resetForm();
  }, [resetForm]);

  const handleExtraImage = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("La imagen no debe superar 5MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setExtraImage(reader.result as string);
    };
    reader.readAsDataURL(file);
  }, []);

  const handleSubmit = useCallback(async () => {
    if (!title.trim() || !description.trim()) {
      toast.error("Titulo y descripcion son requeridos");
      return;
    }

    setIsSubmitting(true);
    try {
      const userName = session?.user?.name || session?.user?.email || "usuario";
      const env = {
        browser: navigator.userAgent.match(/Chrome|Firefox|Safari|Edge|Opera/i)?.[0] || "Desconocido",
        screen_size: `${window.innerWidth}x${window.innerHeight}`,
        os: navigator.platform || "Desconocido",
        user_agent: navigator.userAgent,
      };

      const body = {
        title: title.trim(),
        description: description.trim(),
        severity,
        urgency,
        current_route: pathname,
        screenshot_base64: screenshot,
        extra_image_base64: extraImage,
        environment: env,
      };

      const res = await fetch(apiUrl(`/api/tickets/report?user=${encodeURIComponent(userName)}`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        throw new Error(`Error ${res.status}`);
      }

      setShowSuccess(true);
      setTimeout(() => {
        setShowSuccess(false);
        handleClose();
      }, 2500);
    } catch (err) {
      console.error("Error submitting ticket:", err);
      toast.error("Error al enviar el reporte. Intenta de nuevo.");
    } finally {
      setIsSubmitting(false);
    }
  }, [title, description, severity, urgency, pathname, screenshot, extraImage, session, handleClose]);

  // Close on Escape
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) handleClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, handleClose]);

  return (
    <>
      {/* Floating Bug Report Button */}
      <button
        id="bug-report-btn"
        onClick={handleOpen}
        disabled={isCapturing}
        className="fixed bottom-28 lg:bottom-6 left-6 z-40 w-11 h-11 rounded-full bg-gradient-to-br from-rose-500/80 to-orange-500/80 text-white shadow-lg shadow-rose-500/20 hover:shadow-rose-500/40 hover:scale-110 transition-all duration-200 flex items-center justify-center group backdrop-blur-sm border border-white/10"
        title="Reportar un fallo"
      >
        {isCapturing ? (
          <Loader2 size={18} className="animate-spin" />
        ) : (
          <Bug size={18} strokeWidth={2.2} />
        )}
        <span className="absolute left-full ml-2 px-2.5 py-1 bg-[#111B2E] border border-[#1C2B45] text-[10px] text-[#E1E7EF] rounded-lg whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none font-medium">
          Reportar fallo
        </span>
      </button>

      {/* Modal Overlay + Panel */}
      <AnimatePresence>
        {isOpen && (
          <>
            {/* Backdrop */}
            <motion.div
              id="bug-report-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60]"
              onClick={handleClose}
            />

            {/* Modal */}
            <motion.div
              id="bug-report-overlay"
              initial={{ opacity: 0, y: 40, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 40, scale: 0.97 }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="fixed inset-x-4 bottom-4 top-auto md:inset-auto md:right-6 md:bottom-6 md:w-[480px] max-h-[85vh] z-[61] bg-[#0D1526] border border-[#1C2B45] rounded-2xl shadow-2xl shadow-black/50 flex flex-col overflow-hidden"
            >
              {/* Success State */}
              <AnimatePresence>
                {showSuccess && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    className="absolute inset-0 z-10 bg-[#0D1526] flex flex-col items-center justify-center gap-4 rounded-2xl"
                  >
                    <motion.div
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ delay: 0.1, type: "spring", damping: 12 }}
                    >
                      <CheckCircle2 size={56} className="text-emerald-400" />
                    </motion.div>
                    <p className="text-lg font-bold text-white">Reporte enviado</p>
                    <p className="text-sm text-[#7B8CA6] text-center px-8">
                      Gracias, el equipo revisara este caso.
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-[#1C2B45] flex-shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-rose-500 to-orange-500 flex items-center justify-center">
                    <Bug size={16} className="text-white" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Reportar Fallo</h3>
                    <p className="text-[10px] text-[#7B8CA6]">{pathname}</p>
                  </div>
                </div>
                <button
                  onClick={handleClose}
                  className="p-1.5 rounded-lg hover:bg-white/5 transition text-[#7B8CA6] hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Form */}
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                {/* Screenshot Preview */}
                {screenshot && (
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#7B8CA6] flex items-center gap-1.5">
                      <Camera size={11} /> Captura automatica
                    </label>
                    <div className="relative rounded-xl overflow-hidden border border-[#1C2B45] bg-black/30">
                      <img
                        src={screenshot}
                        alt="Captura de pantalla"
                        className="w-full h-28 object-cover object-top opacity-80"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0D1526] to-transparent" />
                      <span className="absolute bottom-2 left-3 text-[9px] text-emerald-400 font-bold flex items-center gap-1">
                        <CheckCircle2 size={10} /> Captura adjuntada
                      </span>
                    </div>
                  </div>
                )}

                {/* Title */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-[#7B8CA6]">
                    Titulo del problema *
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ej: El grafico no carga en el dashboard"
                    maxLength={200}
                    className="w-full bg-[#111B2E] border border-[#1C2B45] rounded-xl px-3.5 py-2.5 text-sm text-[#E1E7EF] placeholder-[#7B8CA6]/40 outline-none focus:border-rose-500/40 transition"
                  />
                </div>

                {/* Description */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-[#7B8CA6]">
                    Descripcion detallada *
                  </label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe lo que viste, que estabas haciendo y que esperabas que pasara..."
                    rows={3}
                    className="w-full bg-[#111B2E] border border-[#1C2B45] rounded-xl px-3.5 py-2.5 text-sm text-[#E1E7EF] placeholder-[#7B8CA6]/40 outline-none focus:border-rose-500/40 transition resize-none"
                  />
                </div>

                {/* Severity & Urgency */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#7B8CA6] flex items-center gap-1">
                      <AlertTriangle size={10} /> Severidad
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {SEVERITY_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setSeverity(opt.value)}
                          className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border transition-all ${
                            severity === opt.value
                              ? `${opt.bg} ${opt.color}`
                              : "border-[#1C2B45] text-[#7B8CA6] hover:border-[#2C3B55]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#7B8CA6] flex items-center gap-1">
                      <ChevronDown size={10} /> Urgencia
                    </label>
                    <div className="grid grid-cols-1 gap-1.5">
                      {URGENCY_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setUrgency(opt.value)}
                          className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border transition-all ${
                            urgency === opt.value
                              ? `${opt.bg} ${opt.color}`
                              : "border-[#1C2B45] text-[#7B8CA6] hover:border-[#2C3B55]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Extra Image */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-[#7B8CA6]">
                    Imagen adicional (opcional)
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleExtraImage}
                    className="hidden"
                  />
                  {extraImage ? (
                    <div className="relative rounded-xl overflow-hidden border border-[#1C2B45]">
                      <img src={extraImage} alt="Imagen adicional" className="w-full h-20 object-cover opacity-80" />
                      <button
                        onClick={() => setExtraImage("")}
                        className="absolute top-1 right-1 p-1 rounded-md bg-black/60 text-white hover:bg-red-500/80 transition"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-[#1C2B45] text-[11px] text-[#7B8CA6] hover:border-[#2C3B55] hover:text-[#B0BDD0] transition"
                    >
                      <ImagePlus size={14} />
                      Adjuntar imagen
                    </button>
                  )}
                </div>
              </div>

              {/* Footer */}
              <div className="px-5 py-3 border-t border-[#1C2B45] bg-[#080E1A]/50 flex-shrink-0">
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleClose}
                    className="flex-1 px-4 py-2.5 rounded-xl text-xs font-bold text-[#7B8CA6] hover:text-white hover:bg-white/5 transition border border-[#1C2B45]"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={handleSubmit}
                    disabled={isSubmitting || !title.trim() || !description.trim()}
                    className="flex-[2] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-rose-500 to-orange-500 text-white hover:shadow-lg hover:shadow-rose-500/20 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        Enviando...
                      </>
                    ) : (
                      <>
                        <Send size={14} />
                        Enviar reporte
                      </>
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
