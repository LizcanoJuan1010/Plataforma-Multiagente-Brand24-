"use client";

import { useState, useRef, useCallback, useMemo, memo } from "react";
import {
  MessageSquare,
  Search,
  Users,
  ChevronDown,
  ChevronUp,
  Pencil,
  Check,
  X,
  Share2,
  Bold,
  Italic,
  Copy,
  MapPin,
  Clock,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { updateCommentAction, saveCommentAction } from "@/lib/actions";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { PageTransition } from "@/components/motion/PageTransition";
import type {
  IndividuoConComentarios,
  CommentWithRow,
} from "@/app/comentarios/page";
import Link from "next/link";

const ITEMS_PER_PAGE = 20;

interface Props {
  individuos: IndividuoConComentarios[];
  currentUser: string;
  totalComments: number;
}

// ── Rich-text helpers ──────────────────────────────────────────────

function renderRichText(text: string) {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*(.+?)\*\*)|(\*(.+?)\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    if (match[2]) {
      parts.push(
        <strong key={key++} className="font-black">
          {match[2]}
        </strong>
      );
    } else if (match[4]) {
      parts.push(
        <em key={key++} className="italic">
          {match[4]}
        </em>
      );
    }
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts.length > 0 ? parts : text;
}

function wrapSelection(
  textareaRef: React.RefObject<HTMLTextAreaElement | null>,
  currentText: string,
  marker: string
): string {
  const el = textareaRef.current;
  if (!el) return currentText;
  const start = el.selectionStart;
  const end = el.selectionEnd;
  const selected = currentText.slice(start, end);
  if (!selected) {
    const placeholder = marker === "**" ? "texto en negrita" : "texto en cursiva";
    const inserted = `${marker}${placeholder}${marker}`;
    const next =
      currentText.slice(0, start) + inserted + currentText.slice(end);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(
        start + marker.length,
        start + marker.length + placeholder.length
      );
    }, 0);
    return next;
  }
  const wrapped = `${marker}${selected}${marker}`;
  const next = currentText.slice(0, start) + wrapped + currentText.slice(end);
  setTimeout(() => {
    el.focus();
    el.setSelectionRange(start, start + wrapped.length);
  }, 0);
  return next;
}

// ── Main component ─────────────────────────────────────────────────

export function ComentariosClient({
  individuos: initialData,
  currentUser,
  totalComments,
}: Props) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [editingComment, setEditingComment] = useState<{
    sheetRow: number;
    recordId: string;
    text: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const editRef = useRef<HTMLTextAreaElement | null>(null);

  // New comment state per individuo
  const [newCommentText, setNewCommentText] = useState<
    Record<string, string>
  >({});
  const [sendingNew, setSendingNew] = useState<Record<string, boolean>>({});
  const newCommentRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});

  // Memoized filtering
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return initialData;
    return initialData.filter(
      (ind) =>
        ind.name.toLowerCase().includes(q) ||
        ind.module.toLowerCase().includes(q) ||
        ind.department.toLowerCase().includes(q) ||
        ind.comments.some(
          (c) =>
            c.text.toLowerCase().includes(q) ||
            c.user.toLowerCase().includes(q)
        )
    );
  }, [search, initialData]);

  // Reset page when search changes
  const handleSearch = useCallback((value: string) => {
    setSearch(value);
    setPage(1);
  }, []);

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const paginatedItems = useMemo(
    () => filtered.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE),
    [filtered, currentPage]
  );

  // Memoized user comment count
  const userCommentCount = useMemo(
    () =>
      initialData.reduce(
        (acc, ind) =>
          acc + ind.comments.filter((c) => c.user === currentUser).length,
        0
      ),
    [initialData, currentUser]
  );

  const toggleExpand = useCallback((id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  // ── Edit handlers ────────────────────────────────────────────────

  const startEdit = useCallback((c: CommentWithRow) => {
    setEditingComment({
      sheetRow: c.sheetRow,
      recordId: c.recordId,
      text: c.text,
    });
    setTimeout(() => editRef.current?.focus(), 50);
  }, []);

  const cancelEdit = useCallback(() => setEditingComment(null), []);

  const saveEdit = useCallback(async () => {
    if (!editingComment || saving) return;
    setSaving(true);
    try {
      const res = await updateCommentAction(
        editingComment.sheetRow,
        editingComment.text
      );
      if (res.success) {
        toast.success("Comentario actualizado");
        initialData.forEach((ind) => {
          ind.comments.forEach((c) => {
            if (c.sheetRow === editingComment.sheetRow) {
              c.text = editingComment.text;
            }
          });
        });
        setEditingComment(null);
      } else {
        toast.error(res.error || "Error al actualizar");
      }
    } catch (e: any) {
      toast.error(e.message || "Error al actualizar");
    } finally {
      setSaving(false);
    }
  }, [editingComment, saving, initialData]);

  // ── Share handler ────────────────────────────────────────────────

  const shareComment = useCallback((ind: IndividuoConComentarios, c: CommentWithRow) => {
    const plainText = c.text.replace(/\*\*/g, "").replace(/\*/g, "");
    const shareText = `[${ind.name} — ${ind.module}]\n${c.user} (${new Date(c.date).toLocaleDateString("es-CO")}): ${plainText}`;
    navigator.clipboard.writeText(shareText).then(
      () => toast.success("Comentario copiado al portapapeles"),
      () => toast.error("No se pudo copiar")
    );
  }, []);

  // ── New comment handler ──────────────────────────────────────────

  const sendNewComment = useCallback(async (recordId: string) => {
    const text = (newCommentText[recordId] || "").trim();
    if (!text || sendingNew[recordId]) return;
    setSendingNew((p) => ({ ...p, [recordId]: true }));
    try {
      await saveCommentAction(recordId, text);
      toast.success("Comentario enviado");
      const ind = initialData.find((i) => i.recordId === recordId);
      if (ind) {
        ind.comments.unshift({
          id: `comment_new_${Date.now()}`,
          recordId,
          user: currentUser,
          date: new Date().toISOString(),
          text,
          sheetRow: -1,
        });
      }
      setNewCommentText((p) => ({ ...p, [recordId]: "" }));
    } catch (e: any) {
      toast.error(e.message || "Error al enviar");
    } finally {
      setSendingNew((p) => ({ ...p, [recordId]: false }));
    }
  }, [newCommentText, sendingNew, initialData, currentUser]);

  // ── Render ───────────────────────────────────────────────────────

  return (
    <PageTransition>
      <div className="space-y-6 pb-12 font-sans px-2">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:justify-between md:items-end gap-4">
          <div>
            <div className="flex items-center space-x-3 mb-2">
              <div className="p-2 bg-campaign-primary/10 dark:bg-[#4A7AE5]/15 text-campaign-primary dark:text-[#4A7AE5] rounded-lg">
                <MessageSquare size={20} />
              </div>
              <span className="text-[10px] font-black uppercase tracking-[0.3em] text-campaign-primary dark:text-[#4A7AE5]">
                Registro Operativo
              </span>
            </div>
            <h1 className="text-4xl font-black text-campaign-text dark:text-foreground tracking-tight">
              Comentarios por Individuo
            </h1>
            <p className="text-sm text-campaign-text-sec mt-2 font-medium">
              Historial de observaciones del equipo sobre cada actor politico.
              Usa <strong>**negrita**</strong> y <em>*cursiva*</em> en tus
              comentarios.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="px-6 py-3 bg-white dark:bg-[#162036] text-campaign-text dark:text-[#f1f5f9] hover:bg-campaign-primary hover:text-white border border-gray-100 dark:border-[#1e3054] rounded-2xl text-xs font-black uppercase tracking-widest transition-all shadow-sm hover:shadow-md flex items-center"
          >
            Volver al Dashboard
          </Link>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-6 rounded-3xl bg-gradient-to-br from-campaign-primary to-campaign-dark dark:from-[#1F3F78] dark:to-[#4A7AE5] text-white border border-transparent shadow-xl shadow-campaign-primary/20 relative overflow-hidden">
            <div className="absolute -top-10 -right-10 w-32 h-32 bg-campaign-yellow/20 rounded-full blur-2xl"></div>
            <div className="flex justify-between items-start mb-4 relative z-10">
              <p className="text-[10px] font-black uppercase tracking-widest text-white/80">
                Total Comentarios
              </p>
              <div className="p-2.5 rounded-2xl bg-white/10 text-campaign-yellow border border-white/10">
                <MessageSquare size={20} />
              </div>
            </div>
            <h3 className="text-4xl font-black tracking-tighter relative z-10">
              {totalComments}
            </h3>
            <p className="text-xs mt-3 font-bold text-campaign-yellow/90 relative z-10">
              En toda la plataforma
            </p>
          </div>
          <div className="p-6 rounded-3xl bg-white dark:bg-[#162036] border-l-4 border-l-campaign-primary dark:border-l-[#4A7AE5] border border-gray-100 dark:border-[#1e3054] shadow-sm">
            <div className="flex justify-between items-start mb-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-campaign-text-sec">
                Individuos Comentados
              </p>
              <div className="p-2.5 rounded-2xl bg-campaign-bg/80 dark:bg-[#4A7AE520] text-campaign-primary dark:text-[#4A7AE5]">
                <Users size={20} />
              </div>
            </div>
            <h3 className="text-4xl font-black tracking-tighter text-campaign-text dark:text-foreground">
              {initialData.length}
            </h3>
            <p className="text-xs mt-3 font-bold text-campaign-medium dark:text-[#4A7AE5]">
              Con al menos 1 comentario
            </p>
          </div>
          <div className="p-6 rounded-3xl bg-white dark:bg-[#162036] border-l-4 border-l-campaign-yellow border border-gray-100 dark:border-[#1e3054] shadow-sm">
            <div className="flex justify-between items-start mb-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-campaign-text-sec">
                Tu Actividad
              </p>
              <div className="p-2.5 rounded-2xl bg-campaign-yellow/10 text-campaign-yellow">
                <Pencil size={20} />
              </div>
            </div>
            <h3 className="text-4xl font-black tracking-tighter text-campaign-text dark:text-foreground">
              {userCommentCount}
            </h3>
            <p className="text-xs mt-3 font-bold text-campaign-yellow">
              Tus comentarios
            </p>
          </div>
        </div>

        {/* Search */}
        <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] shadow-sm p-4 flex items-center gap-3">
          <Search
            size={20}
            className="text-campaign-text-sec flex-shrink-0"
          />
          <input
            type="text"
            placeholder="Buscar por nombre, modulo, departamento, usuario o contenido..."
            value={search}
            onChange={(e) => handleSearch(e.target.value)}
            className="flex-1 bg-transparent text-sm font-semibold text-campaign-dark dark:text-foreground placeholder:text-gray-300 focus:outline-none"
          />
          {search && (
            <button
              onClick={() => handleSearch("")}
              className="p-1.5 hover:bg-gray-100 dark:hover:bg-[#1c2a47] rounded-lg transition-colors"
            >
              <X size={16} className="text-gray-400" />
            </button>
          )}
        </div>

        {/* Individuos List (paginated) */}
        <div className="space-y-4">
          {filtered.length === 0 ? (
            <div className="py-24 text-center">
              <div className="w-20 h-20 bg-gray-50 dark:bg-[#162036] rounded-full flex items-center justify-center mx-auto mb-4 border border-gray-100 dark:border-[#1e3054]">
                <MessageSquare size={32} className="text-gray-300" />
              </div>
              <p className="text-gray-400 font-bold uppercase tracking-widest text-xs">
                {search
                  ? "Sin resultados para esta busqueda"
                  : "No hay comentarios registrados aun"}
              </p>
            </div>
          ) : (
            paginatedItems.map((ind) => (
              <IndividuoCard
                key={ind.recordId}
                ind={ind}
                isOpen={expanded.has(ind.recordId)}
                onToggle={() => toggleExpand(ind.recordId)}
                currentUser={currentUser}
                editingComment={editingComment}
                editRef={editRef}
                onStartEdit={startEdit}
                onCancelEdit={cancelEdit}
                onSaveEdit={saveEdit}
                onEditTextChange={(text) =>
                  setEditingComment((prev) =>
                    prev ? { ...prev, text } : null
                  )
                }
                saving={saving}
                onShare={shareComment}
                newText={newCommentText[ind.recordId] || ""}
                onNewTextChange={(t) =>
                  setNewCommentText((p) => ({
                    ...p,
                    [ind.recordId]: t,
                  }))
                }
                onSendNew={() => sendNewComment(ind.recordId)}
                sendingNew={sendingNew[ind.recordId] || false}
                newCommentRef={(el) => {
                  newCommentRefs.current[ind.recordId] = el;
                }}
                newCommentRefObj={{
                  current: newCommentRefs.current[ind.recordId] ?? null,
                }}
              />
            ))
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              className="p-2.5 rounded-xl bg-white dark:bg-[#162036] border border-gray-100 dark:border-[#1e3054] hover:border-campaign-primary dark:hover:border-[#4A7AE5] disabled:opacity-30 disabled:hover:border-gray-100 transition-all shadow-sm"
            >
              <ChevronLeft size={18} className="text-campaign-text-sec" />
            </button>
            <span className="text-xs font-black text-campaign-text-sec uppercase tracking-widest">
              {currentPage} / {totalPages}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              className="p-2.5 rounded-xl bg-white dark:bg-[#162036] border border-gray-100 dark:border-[#1e3054] hover:border-campaign-primary dark:hover:border-[#4A7AE5] disabled:opacity-30 disabled:hover:border-gray-100 transition-all shadow-sm"
            >
              <ChevronRight size={18} className="text-campaign-text-sec" />
            </button>
          </div>
        )}

        {filtered.length > 0 && (
          <p className="text-center text-xs text-campaign-text-sec font-bold uppercase tracking-widest pt-4">
            Mostrando {paginatedItems.length} de {filtered.length} individuos
          </p>
        )}
      </div>
    </PageTransition>
  );
}

// ── IndividuoCard (memoized) ────────────────────────────────────────

const IndividuoCard = memo(function IndividuoCard({
  ind,
  isOpen,
  onToggle,
  currentUser,
  editingComment,
  editRef,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onEditTextChange,
  saving,
  onShare,
  newText,
  onNewTextChange,
  onSendNew,
  sendingNew,
  newCommentRef,
  newCommentRefObj,
}: {
  ind: IndividuoConComentarios;
  isOpen: boolean;
  onToggle: () => void;
  currentUser: string;
  editingComment: { sheetRow: number; recordId: string; text: string } | null;
  editRef: React.RefObject<HTMLTextAreaElement | null>;
  onStartEdit: (c: CommentWithRow) => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onEditTextChange: (text: string) => void;
  saving: boolean;
  onShare: (ind: IndividuoConComentarios, c: CommentWithRow) => void;
  newText: string;
  onNewTextChange: (t: string) => void;
  onSendNew: () => void;
  sendingNew: boolean;
  newCommentRef: (el: HTMLTextAreaElement | null) => void;
  newCommentRefObj: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const isImage =
    ind.photoUrl &&
    ind.photoUrl.length > 5 &&
    ind.photoUrl.includes("http");

  return (
    <div className="bg-white dark:bg-[#162036] rounded-[32px] border border-gray-100 dark:border-[#1e3054] shadow-sm overflow-hidden transition-all hover:border-campaign-primary/20 dark:hover:border-[#4A7AE5]/30">
      {/* Header — always visible */}
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-5 p-6 md:p-8 text-left hover:bg-gray-50/50 dark:hover:bg-[#1c2a47]/50 transition-colors"
      >
        {/* Photo */}
        <div className="w-14 h-14 rounded-2xl bg-campaign-bg dark:bg-[#0f1729] flex items-center justify-center font-black text-xl text-campaign-primary dark:text-[#4A7AE5] overflow-hidden flex-shrink-0 border border-gray-100 dark:border-[#1e3054]">
          {isImage ? (
            <img
              src={ind.photoUrl}
              alt={ind.name}
              className="w-full h-full object-cover"
              loading="lazy"
            />
          ) : (
            ind.name
              .split(" ")
              .filter(Boolean)
              .map((n) => n[0])
              .slice(0, 2)
              .join("")
              .toUpperCase()
          )}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <h3 className="text-lg font-black text-campaign-dark dark:text-[#f1f5f9] tracking-tight truncate">
            {ind.name}
          </h3>
          <div className="flex items-center gap-3 mt-1 flex-wrap">
            <span className="text-[10px] font-black uppercase tracking-widest text-campaign-primary dark:text-[#4A7AE5] bg-campaign-primary/5 dark:bg-[#4A7AE5]/10 px-3 py-1 rounded-full border border-campaign-primary/10 dark:border-[#4A7AE5]/20">
              {ind.module}
            </span>
            {ind.department && (
              <span className="text-[10px] font-bold text-campaign-text-sec flex items-center">
                <MapPin size={12} className="mr-1" />
                {ind.department}
              </span>
            )}
          </div>
        </div>

        {/* Count + Chevron */}
        <div className="flex items-center gap-3 flex-shrink-0">
          <span className="bg-campaign-primary dark:bg-[#4A7AE5] text-white text-xs font-black px-3 py-1.5 rounded-full min-w-[32px] text-center shadow-sm">
            {ind.comments.length}
          </span>
          {isOpen ? (
            <ChevronUp size={20} className="text-campaign-text-sec" />
          ) : (
            <ChevronDown size={20} className="text-campaign-text-sec" />
          )}
        </div>
      </button>

      {/* Expanded: comments list */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div className="border-t border-gray-100 dark:border-[#1e3054] px-6 md:px-8 pb-6 md:pb-8 pt-5 space-y-4">
              {ind.comments.map((c) => {
                const isEditing =
                  editingComment?.sheetRow === c.sheetRow &&
                  editingComment?.recordId === c.recordId;
                const isOwn = c.user === currentUser;

                return (
                  <div
                    key={c.id + c.sheetRow}
                    className={`p-5 rounded-2xl border transition-all ${
                      isEditing
                        ? "bg-campaign-primary/5 dark:bg-[#4A7AE5]/10 border-campaign-primary/20 dark:border-[#4A7AE5]/30 shadow-md"
                        : "bg-gray-50/70 dark:bg-[#0f1729] border-gray-100/50 dark:border-[#1e3054]"
                    }`}
                  >
                    {/* Comment header */}
                    <div className="flex justify-between items-start mb-3">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-black text-campaign-primary dark:text-[#4A7AE5] uppercase tracking-wider">
                          {c.user}
                        </p>
                        {isOwn && (
                          <span className="text-[9px] font-bold uppercase tracking-widest text-campaign-yellow bg-campaign-yellow/10 px-2 py-0.5 rounded-full border border-campaign-yellow/20">
                            Tu
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-gray-400 font-bold flex items-center">
                          <Clock size={10} className="mr-1" />
                          {new Date(c.date).toLocaleString("es-CO", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </span>
                      </div>
                    </div>

                    {/* Comment body */}
                    {isEditing ? (
                      <div className="space-y-3">
                        {/* Formatting toolbar */}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onEditTextChange(
                                wrapSelection(
                                  editRef,
                                  editingComment!.text,
                                  "**"
                                )
                              )
                            }
                            className="p-2 rounded-lg hover:bg-white dark:hover:bg-[#1c2a47] transition-colors border border-transparent hover:border-gray-200 dark:hover:border-[#1e3054]"
                            title="Negrita (**texto**)"
                          >
                            <Bold size={14} className="text-campaign-text-sec" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onEditTextChange(
                                wrapSelection(
                                  editRef,
                                  editingComment!.text,
                                  "*"
                                )
                              )
                            }
                            className="p-2 rounded-lg hover:bg-white dark:hover:bg-[#1c2a47] transition-colors border border-transparent hover:border-gray-200 dark:hover:border-[#1e3054]"
                            title="Cursiva (*texto*)"
                          >
                            <Italic
                              size={14}
                              className="text-campaign-text-sec"
                            />
                          </button>
                        </div>
                        <textarea
                          ref={editRef}
                          value={editingComment!.text}
                          onChange={(e) => onEditTextChange(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                              e.preventDefault();
                              onSaveEdit();
                            }
                            if (e.key === "Escape") onCancelEdit();
                          }}
                          rows={3}
                          className="w-full bg-white dark:bg-[#162036] rounded-xl p-4 text-sm font-medium text-campaign-dark dark:text-foreground border border-gray-200 dark:border-[#1e3054] focus:outline-none focus:border-campaign-primary dark:focus:border-[#4A7AE5] resize-none"
                        />
                        <div className="flex items-center justify-between">
                          <p className="text-[10px] text-gray-400 font-medium">
                            Ctrl+Enter para guardar · Esc para cancelar
                          </p>
                          <div className="flex gap-2">
                            <button
                              onClick={onCancelEdit}
                              className="px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest bg-gray-100 dark:bg-[#1c2a47] text-campaign-text-sec hover:bg-gray-200 dark:hover:bg-[#243352] transition-colors"
                            >
                              Cancelar
                            </button>
                            <button
                              onClick={onSaveEdit}
                              disabled={saving}
                              className="px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest bg-campaign-primary dark:bg-[#4A7AE5] text-white hover:bg-campaign-dark dark:hover:bg-[#5E8CEF] transition-colors shadow-sm disabled:opacity-50 flex items-center gap-2"
                            >
                              <Check size={14} />
                              Guardar
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-campaign-text dark:text-foreground font-medium leading-relaxed whitespace-pre-wrap">
                        {renderRichText(c.text)}
                      </p>
                    )}

                    {/* Actions */}
                    {!isEditing && (
                      <div className="flex items-center gap-2 mt-3 pt-3 border-t border-gray-100/50 dark:border-[#1e3054]/50">
                        {isOwn && c.sheetRow > 0 && (
                          <button
                            onClick={() => onStartEdit(c)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest text-campaign-text-sec hover:text-campaign-primary dark:hover:text-[#4A7AE5] hover:bg-campaign-primary/5 dark:hover:bg-[#4A7AE5]/10 transition-colors"
                          >
                            <Pencil size={12} />
                            Editar
                          </button>
                        )}
                        <button
                          onClick={() => onShare(ind, c)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest text-campaign-text-sec hover:text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20 transition-colors"
                        >
                          <Share2 size={12} />
                          Compartir
                        </button>
                        <button
                          onClick={() => {
                            const plain = c.text
                              .replace(/\*\*/g, "")
                              .replace(/\*/g, "");
                            navigator.clipboard.writeText(plain).then(
                              () => toast.success("Texto copiado"),
                              () => toast.error("No se pudo copiar")
                            );
                          }}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest text-campaign-text-sec hover:text-campaign-dark dark:hover:text-foreground hover:bg-gray-100 dark:hover:bg-[#1c2a47] transition-colors"
                        >
                          <Copy size={12} />
                          Copiar
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* New comment input */}
              <div className="mt-4 pt-4 border-t border-gray-100 dark:border-[#1e3054]">
                <div className="flex items-center gap-1 mb-2">
                  <button
                    type="button"
                    onClick={() =>
                      onNewTextChange(
                        wrapSelection(newCommentRefObj, newText, "**")
                      )
                    }
                    className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-[#1c2a47] transition-colors"
                    title="Negrita"
                  >
                    <Bold size={14} className="text-campaign-text-sec" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onNewTextChange(
                        wrapSelection(newCommentRefObj, newText, "*")
                      )
                    }
                    className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-[#1c2a47] transition-colors"
                    title="Cursiva"
                  >
                    <Italic size={14} className="text-campaign-text-sec" />
                  </button>
                </div>
                <div className="bg-white dark:bg-[#1c2a47] rounded-2xl border border-gray-100 dark:border-[#1e3054] shadow-sm flex items-end gap-3 p-3">
                  <textarea
                    ref={newCommentRef}
                    value={newText}
                    onChange={(e) => onNewTextChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                        e.preventDefault();
                        onSendNew();
                      }
                    }}
                    placeholder="Escribe un comentario para el equipo..."
                    rows={2}
                    className="flex-1 bg-transparent text-sm font-semibold text-campaign-dark dark:text-foreground placeholder:text-gray-300 focus:outline-none resize-none"
                    disabled={sendingNew}
                  />
                  <button
                    onClick={onSendNew}
                    disabled={sendingNew || !newText.trim()}
                    className="px-5 py-2.5 rounded-xl bg-campaign-primary dark:bg-[#4A7AE5] text-white font-black text-[10px] uppercase tracking-widest hover:bg-campaign-dark dark:hover:bg-[#5E8CEF] disabled:bg-gray-200 dark:disabled:bg-[#1c2a47] disabled:text-gray-400 transition-all shadow-sm active:scale-95 flex-shrink-0"
                  >
                    {sendingNew ? "Enviando..." : "Enviar"}
                  </button>
                </div>
                <p className="text-[10px] text-gray-400 font-medium mt-2">
                  Ctrl+Enter para enviar · Usa **negrita** y *cursiva*
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});
