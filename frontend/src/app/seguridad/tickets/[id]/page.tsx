"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { apiUrl } from "@/lib/apiBase";
import {
  Bug,
  ArrowLeft,
  Clock,
  User,
  ExternalLink,
  AlertTriangle,
  Send,
  Monitor,
  RefreshCw,
  CheckCircle2,
  MessageSquare,
  History,
  Image as ImageIcon,
  ChevronDown,
} from "lucide-react";

interface Comment {
  id: string;
  author: string;
  content: string;
  created_at: string;
}

interface StatusHistoryEntry {
  from_status: string;
  to_status: string;
  changed_by: string;
  changed_at: string;
}

interface Ticket {
  id: string;
  title: string;
  description: string;
  severity: string;
  urgency: string;
  status: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  current_route: string;
  screenshot_base64: string;
  extra_image_base64: string;
  environment: Record<string, string>;
  assigned_to: string;
  resolved_at: string | null;
  comments: Comment[];
  status_history: StatusHistoryEntry[];
}

const STATUS_OPTIONS = [
  { value: "abierto", label: "Abierto", color: "text-blue-400", bg: "bg-blue-400/10 border-blue-400/30" },
  { value: "en_revision", label: "En Revision", color: "text-purple-400", bg: "bg-purple-400/10 border-purple-400/30" },
  { value: "en_proceso", label: "En Proceso", color: "text-amber-400", bg: "bg-amber-400/10 border-amber-400/30" },
  { value: "resuelto", label: "Resuelto", color: "text-emerald-400", bg: "bg-emerald-400/10 border-emerald-400/30" },
  { value: "cerrado", label: "Cerrado", color: "text-slate-400", bg: "bg-slate-400/10 border-slate-400/30" },
];

const SEVERITY_LABELS: Record<string, { label: string; color: string }> = {
  baja: { label: "Baja", color: "text-green-400" },
  media: { label: "Media", color: "text-yellow-400" },
  alta: { label: "Alta", color: "text-orange-400" },
  critica: { label: "Critica", color: "text-red-400" },
};

const URGENCY_LABELS: Record<string, { label: string; color: string }> = {
  baja: { label: "Baja", color: "text-emerald-400" },
  media: { label: "Media", color: "text-amber-400" },
  alta: { label: "Alta", color: "text-red-400" },
};

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusLabel(s: string) {
  return STATUS_OPTIONS.find((o) => o.value === s) || STATUS_OPTIONS[0];
}

export default function TicketDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { data: session } = useSession();
  const ticketId = params.id as string;

  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [loading, setLoading] = useState(true);
  const [commentText, setCommentText] = useState("");
  const [submittingComment, setSubmittingComment] = useState(false);
  const [changingStatus, setChangingStatus] = useState(false);
  const [showStatusDropdown, setShowStatusDropdown] = useState(false);
  const [viewingScreenshot, setViewingScreenshot] = useState(false);
  const [viewingExtra, setViewingExtra] = useState(false);

  const fetchTicket = useCallback(async () => {
    try {
      const res = await fetch(apiUrl(`/api/tickets/${ticketId}`));
      if (!res.ok) throw new Error("Not found");
      const data = await res.json();
      setTicket(data);
    } catch {
      toast.error("Ticket no encontrado");
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    fetchTicket();
  }, [fetchTicket]);

  const handleStatusChange = async (newStatus: string) => {
    if (!ticket || changingStatus) return;
    setChangingStatus(true);
    setShowStatusDropdown(false);
    try {
      const userName = session?.user?.name || session?.user?.email || "admin";
      const res = await fetch(apiUrl(`/api/tickets/${ticketId}/status?user=${encodeURIComponent(userName)}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) throw new Error("Error");
      const data = await res.json();
      setTicket(data.ticket);
      toast.success("Estado actualizado");
    } catch {
      toast.error("Error al cambiar estado");
    } finally {
      setChangingStatus(false);
    }
  };

  const handleAddComment = async () => {
    if (!commentText.trim() || submittingComment) return;
    setSubmittingComment(true);
    try {
      const userName = session?.user?.name || session?.user?.email || "admin";
      const res = await fetch(apiUrl(`/api/tickets/${ticketId}/comments?user=${encodeURIComponent(userName)}`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: commentText.trim() }),
      });
      if (!res.ok) throw new Error("Error");
      setCommentText("");
      await fetchTicket();
      toast.success("Comentario agregado");
    } catch {
      toast.error("Error al agregar comentario");
    } finally {
      setSubmittingComment(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-32">
        <RefreshCw size={24} className="animate-spin text-campaign-text-sec dark:text-[#7B8CA6]" />
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="flex flex-col items-center justify-center py-32 text-center">
        <Bug size={40} className="text-rose-400 mb-4" />
        <p className="text-lg font-bold text-campaign-dark dark:text-white">Ticket no encontrado</p>
        <button onClick={() => router.push("/seguridad/tickets")} className="mt-4 text-sm text-rose-400 hover:underline">
          Volver a tickets
        </button>
      </div>
    );
  }

  const currentStatus = statusLabel(ticket.status);
  const sevInfo = SEVERITY_LABELS[ticket.severity] || SEVERITY_LABELS.media;
  const urgInfo = URGENCY_LABELS[ticket.urgency] || URGENCY_LABELS.media;

  return (
    <div className="space-y-6 pb-12 font-sans px-4 max-w-5xl mx-auto">
      {/* Back + Header */}
      <div>
        <button
          onClick={() => router.push("/seguridad/tickets")}
          className="flex items-center gap-1.5 text-xs text-campaign-text-sec dark:text-[#7B8CA6] hover:text-campaign-dark dark:hover:text-white transition font-bold mb-4"
        >
          <ArrowLeft size={14} />
          Volver a tickets
        </button>

        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-[10px] font-mono text-campaign-text-sec dark:text-[#7B8CA6]">#{ticket.id}</span>
              <span className={`px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-wider border ${currentStatus.bg} ${currentStatus.color}`}>
                {currentStatus.label}
              </span>
            </div>
            <h1 className="text-2xl md:text-3xl font-black text-campaign-dark dark:text-[#f1f5f9] tracking-tight">
              {ticket.title}
            </h1>
          </div>

          {/* Status Changer */}
          <div className="relative flex-shrink-0">
            <button
              onClick={() => setShowStatusDropdown(!showStatusDropdown)}
              disabled={changingStatus}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-all ${currentStatus.bg} ${currentStatus.color}`}
            >
              {changingStatus ? <RefreshCw size={14} className="animate-spin" /> : <ChevronDown size={14} />}
              Cambiar estado
            </button>
            {showStatusDropdown && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setShowStatusDropdown(false)} />
                <div className="absolute right-0 top-full mt-1 z-20 w-48 bg-[#162036] border border-[#1e3054] rounded-xl shadow-2xl overflow-hidden">
                  {STATUS_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => handleStatusChange(opt.value)}
                      disabled={opt.value === ticket.status}
                      className={`w-full text-left px-4 py-2.5 text-xs font-bold transition-colors ${
                        opt.value === ticket.status
                          ? `${opt.color} bg-white/5 cursor-default`
                          : "text-[#B0BDD0] hover:bg-white/5 hover:text-white"
                      }`}
                    >
                      {opt.label}
                      {opt.value === ticket.status && (
                        <CheckCircle2 size={12} className="inline ml-2" />
                      )}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Content */}
        <div className="lg:col-span-2 space-y-6">
          {/* Description */}
          <div className="bg-white/80 dark:bg-[#162036] rounded-2xl p-6 border border-gray-100 dark:border-[#1e3054]">
            <h2 className="text-xs font-black uppercase tracking-wider text-campaign-text-sec dark:text-[#7B8CA6] mb-3">
              Descripcion
            </h2>
            <p className="text-sm text-campaign-dark dark:text-[#E1E7EF] whitespace-pre-wrap leading-relaxed">
              {ticket.description}
            </p>
          </div>

          {/* Screenshots */}
          {(ticket.screenshot_base64 || ticket.extra_image_base64) && (
            <div className="bg-white/80 dark:bg-[#162036] rounded-2xl p-6 border border-gray-100 dark:border-[#1e3054]">
              <h2 className="text-xs font-black uppercase tracking-wider text-campaign-text-sec dark:text-[#7B8CA6] mb-3 flex items-center gap-1.5">
                <ImageIcon size={12} /> Evidencia Visual
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {ticket.screenshot_base64 && (
                  <div>
                    <p className="text-[10px] font-bold text-campaign-text-sec dark:text-[#7B8CA6] mb-1.5">Captura automatica</p>
                    <div
                      className="rounded-xl overflow-hidden border border-gray-200 dark:border-[#1e3054] cursor-pointer hover:opacity-80 transition"
                      onClick={() => setViewingScreenshot(true)}
                    >
                      <img src={ticket.screenshot_base64} alt="Captura" className="w-full h-48 object-cover object-top" />
                    </div>
                  </div>
                )}
                {ticket.extra_image_base64 && (
                  <div>
                    <p className="text-[10px] font-bold text-campaign-text-sec dark:text-[#7B8CA6] mb-1.5">Imagen adicional</p>
                    <div
                      className="rounded-xl overflow-hidden border border-gray-200 dark:border-[#1e3054] cursor-pointer hover:opacity-80 transition"
                      onClick={() => setViewingExtra(true)}
                    >
                      <img src={ticket.extra_image_base64} alt="Extra" className="w-full h-48 object-cover object-top" />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Comments */}
          <div className="bg-white/80 dark:bg-[#162036] rounded-2xl p-6 border border-gray-100 dark:border-[#1e3054]">
            <h2 className="text-xs font-black uppercase tracking-wider text-campaign-text-sec dark:text-[#7B8CA6] mb-4 flex items-center gap-1.5">
              <MessageSquare size={12} /> Comentarios ({ticket.comments?.length || 0})
            </h2>

            {ticket.comments?.length > 0 ? (
              <div className="space-y-3 mb-4">
                {ticket.comments.map((c) => (
                  <div key={c.id} className="bg-campaign-bg dark:bg-[#0f1729] rounded-xl p-4 border border-gray-100 dark:border-[#1e3054]">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-campaign-dark dark:text-white flex items-center gap-1.5">
                        <User size={12} className="text-campaign-primary dark:text-[#4A7AE5]" />
                        {c.author}
                      </span>
                      <span className="text-[10px] text-campaign-text-sec dark:text-[#7B8CA6]">
                        {formatDate(c.created_at)}
                      </span>
                    </div>
                    <p className="text-sm text-campaign-dark dark:text-[#E1E7EF] whitespace-pre-wrap">{c.content}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-campaign-text-sec dark:text-[#7B8CA6] mb-4 italic">
                No hay comentarios aun.
              </p>
            )}

            {/* Add comment */}
            <div className="flex items-start gap-2">
              <textarea
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Agregar un comentario..."
                rows={2}
                className="flex-1 bg-campaign-bg dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] rounded-xl px-3.5 py-2.5 text-sm text-campaign-dark dark:text-[#E1E7EF] placeholder-campaign-text-sec/50 dark:placeholder-[#7B8CA6]/40 outline-none focus:border-campaign-primary/40 dark:focus:border-[#4A7AE5]/40 transition resize-none"
              />
              <button
                onClick={handleAddComment}
                disabled={submittingComment || !commentText.trim()}
                className="px-4 py-2.5 rounded-xl bg-campaign-primary dark:bg-[#4A7AE5] text-white text-xs font-bold flex items-center gap-1.5 hover:shadow-lg transition disabled:opacity-40"
              >
                {submittingComment ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
              </button>
            </div>
          </div>
        </div>

        {/* Sidebar Info */}
        <div className="space-y-4">
          {/* Meta */}
          <div className="bg-white/80 dark:bg-[#162036] rounded-2xl p-5 border border-gray-100 dark:border-[#1e3054] space-y-4">
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec dark:text-[#7B8CA6]">Reportado por</span>
              <p className="text-sm font-bold text-campaign-dark dark:text-white flex items-center gap-1.5 mt-0.5">
                <User size={13} className="text-campaign-primary dark:text-[#4A7AE5]" />
                {ticket.created_by}
              </p>
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec dark:text-[#7B8CA6]">Fecha</span>
              <p className="text-sm text-campaign-dark dark:text-[#E1E7EF] flex items-center gap-1.5 mt-0.5">
                <Clock size={13} className="text-campaign-text-sec dark:text-[#7B8CA6]" />
                {formatDate(ticket.created_at)}
              </p>
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec dark:text-[#7B8CA6]">Severidad</span>
              <p className={`text-sm font-bold mt-0.5 flex items-center gap-1.5 ${sevInfo.color}`}>
                <AlertTriangle size={13} />
                {sevInfo.label}
              </p>
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec dark:text-[#7B8CA6]">Urgencia</span>
              <p className={`text-sm font-bold mt-0.5 ${urgInfo.color}`}>
                {urgInfo.label}
              </p>
            </div>
            {ticket.current_route && (
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec dark:text-[#7B8CA6]">Ruta</span>
                <p className="text-sm text-campaign-dark dark:text-[#E1E7EF] flex items-center gap-1.5 mt-0.5 font-mono">
                  <ExternalLink size={13} className="text-campaign-text-sec dark:text-[#7B8CA6]" />
                  {ticket.current_route}
                </p>
              </div>
            )}
            {ticket.resolved_at && (
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec dark:text-[#7B8CA6]">Resuelto</span>
                <p className="text-sm text-emerald-500 font-bold flex items-center gap-1.5 mt-0.5">
                  <CheckCircle2 size={13} />
                  {formatDate(ticket.resolved_at)}
                </p>
              </div>
            )}
          </div>

          {/* Environment */}
          {ticket.environment && Object.keys(ticket.environment).length > 0 && (
            <div className="bg-white/80 dark:bg-[#162036] rounded-2xl p-5 border border-gray-100 dark:border-[#1e3054]">
              <h3 className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec dark:text-[#7B8CA6] mb-3 flex items-center gap-1.5">
                <Monitor size={11} /> Entorno
              </h3>
              <div className="space-y-2">
                {ticket.environment.browser && (
                  <div className="flex justify-between text-[11px]">
                    <span className="text-campaign-text-sec dark:text-[#7B8CA6]">Navegador</span>
                    <span className="text-campaign-dark dark:text-[#E1E7EF] font-medium">{ticket.environment.browser}</span>
                  </div>
                )}
                {ticket.environment.screen_size && (
                  <div className="flex justify-between text-[11px]">
                    <span className="text-campaign-text-sec dark:text-[#7B8CA6]">Pantalla</span>
                    <span className="text-campaign-dark dark:text-[#E1E7EF] font-medium">{ticket.environment.screen_size}</span>
                  </div>
                )}
                {ticket.environment.os && (
                  <div className="flex justify-between text-[11px]">
                    <span className="text-campaign-text-sec dark:text-[#7B8CA6]">SO</span>
                    <span className="text-campaign-dark dark:text-[#E1E7EF] font-medium">{ticket.environment.os}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Status History */}
          {ticket.status_history?.length > 0 && (
            <div className="bg-white/80 dark:bg-[#162036] rounded-2xl p-5 border border-gray-100 dark:border-[#1e3054]">
              <h3 className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec dark:text-[#7B8CA6] mb-3 flex items-center gap-1.5">
                <History size={11} /> Historial de Estados
              </h3>
              <div className="space-y-2">
                {ticket.status_history.map((entry, idx) => {
                  const toInfo = statusLabel(entry.to_status);
                  return (
                    <div key={idx} className="flex items-start gap-2">
                      <div className={`w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0 ${toInfo.color.replace("text-", "bg-")}`} />
                      <div>
                        <span className={`text-[10px] font-bold ${toInfo.color}`}>
                          {toInfo.label}
                        </span>
                        <p className="text-[9px] text-campaign-text-sec dark:text-[#7B8CA6]">
                          {entry.changed_by} - {formatDate(entry.changed_at)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Image Lightbox - Screenshot */}
      {viewingScreenshot && ticket.screenshot_base64 && (
        <div
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setViewingScreenshot(false)}
        >
          <img
            src={ticket.screenshot_base64}
            alt="Captura completa"
            className="max-w-full max-h-[90vh] rounded-xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Image Lightbox - Extra */}
      {viewingExtra && ticket.extra_image_base64 && (
        <div
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setViewingExtra(false)}
        >
          <img
            src={ticket.extra_image_base64}
            alt="Imagen adicional"
            className="max-w-full max-h-[90vh] rounded-xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
