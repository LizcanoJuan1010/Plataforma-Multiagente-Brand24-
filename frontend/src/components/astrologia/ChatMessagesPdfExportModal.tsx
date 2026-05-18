"use client";

import { useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { X, FileDown, Loader2, MessageSquare, User, Bot } from "lucide-react";
import { toast } from "sonner";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ChatMessage as ChatMessageType } from "@/types/paloma-os";

/**
 * Modal de export parametrizado: el usuario elige cuántos mensajes
 * (últimas 1/2/3 respuestas del agente) y si quiere incluir su(s)
 * pregunta(s). El componente arma un mini-reporte print-ready y lo
 * convierte a PDF con jsPDF + html-to-image (mismo stack que
 * AstrologyReport para mantener una sola dependencia de PDF).
 *
 * Notas:
 *  - No hace fetching al backend: trabaja con `messages` que ya tiene
 *    el chat en memoria.
 *  - Para cada AssistantStep agrupado, concatena las `response` de los
 *    agentSteps (Hermes orquesta varios) — coincide con cómo se ven en
 *    el UI del chat.
 *  - Si messages está vacío, no muestra el botón (caller responsibility).
 *
 * Importante: este componente es agnóstico al modo (astrología vs paloma-os
 * general). El caller controla el contexto (nombre del agente, sujeto, etc.).
 */

interface ExportableMessage {
  /** Texto markdown crudo de la respuesta del agente (o la pregunta del user). */
  content: string;
  /** "user" o "assistant" para diferenciar visualmente y agrupar. */
  role: "user" | "assistant";
  /** Nombre del agente (opcional) para mostrar como header de la respuesta. */
  agentName?: string;
  /** Emoji del agente (opcional). */
  agentEmoji?: string;
}

interface ChatMessagesPdfExportModalProps {
  messages: ChatMessageType[];
  onClose: () => void;
  /** Título principal del PDF — ej. "Lectura astrológica · Daniel". */
  title?: string;
  /** Sub-título opcional (ej. fecha o tema). Default: fecha actual. */
  subtitle?: string;
  /** Acento de color para detalles visuales. Default: purple+amber. */
  accent?: "purple" | "cyan" | "amber";
  /** Nombre del archivo. Default: "conversacion-{date}.pdf". */
  filenamePrefix?: string;
}

const ACCENT_STYLES = {
  purple: {
    border: "border-purple-500/30",
    headerBg: "from-purple-500/15 to-amber-500/10",
    button: "from-purple-500 to-amber-500 hover:from-purple-400 hover:to-amber-400",
    textTint: "text-purple-200",
    softBg: "bg-purple-500/[0.06]",
    softBorder: "border-purple-500/20",
  },
  cyan: {
    border: "border-cyan-500/30",
    headerBg: "from-cyan-500/15 to-blue-500/10",
    button: "from-cyan-500 to-blue-500 hover:from-cyan-400 hover:to-blue-400",
    textTint: "text-cyan-200",
    softBg: "bg-cyan-500/[0.06]",
    softBorder: "border-cyan-500/20",
  },
  amber: {
    border: "border-amber-500/30",
    headerBg: "from-amber-500/15 to-orange-500/10",
    button: "from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400",
    textTint: "text-amber-200",
    softBg: "bg-amber-500/[0.06]",
    softBorder: "border-amber-500/20",
  },
} as const;

/** Extrae el último N mensajes "assistant" con contenido real. */
function selectLastResponses(
  messages: ChatMessageType[],
  count: number,
  includeQuestions: boolean,
): ExportableMessage[] {
  // Buscamos hacia atrás los últimos N assistant con contenido.
  // Para cada uno, si includeQuestions, también incluimos el user
  // message inmediatamente anterior (su "pregunta").
  const result: ExportableMessage[] = [];
  let assistantsCollected = 0;
  for (let i = messages.length - 1; i >= 0 && assistantsCollected < count; i--) {
    const m = messages[i];
    if (m.role === "assistant") {
      // Concatenar respuesta: si tiene agentSteps, usar los que tengan response;
      // si no, usar content.
      const stepText = (m.agentSteps || [])
        .filter((s) => s.response && s.response.trim())
        .map((s) => {
          const head = s.agent_emoji
            ? `### ${s.agent_emoji} ${s.agent_name || s.agent_id}\n\n`
            : `### ${s.agent_name || s.agent_id}\n\n`;
          return `${head}${s.response}`;
        })
        .join("\n\n---\n\n");
      const content = stepText || (m.content || "").trim();
      if (!content) continue;
      const firstStep = m.agentSteps?.[0];
      result.unshift({
        role: "assistant",
        content,
        agentName: firstStep?.agent_name,
        agentEmoji: firstStep?.agent_emoji,
      });
      // Si includeQuestions, buscamos hacia atrás el user message más cercano.
      if (includeQuestions) {
        for (let j = i - 1; j >= 0; j--) {
          if (messages[j].role === "user" && (messages[j].content || "").trim()) {
            result.unshift({
              role: "user",
              content: messages[j].content || "",
            });
            break;
          }
        }
      }
      assistantsCollected++;
    }
  }
  return result;
}

export function ChatMessagesPdfExportModal({
  messages,
  onClose,
  title,
  subtitle,
  accent = "purple",
  filenamePrefix = "conversacion",
}: ChatMessagesPdfExportModalProps) {
  const prefersReduced = useReducedMotion();
  const [count, setCount] = useState<1 | 2 | 3>(1);
  const [includeQuestions, setIncludeQuestions] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const styles = ACCENT_STYLES[accent];

  const previewMessages = useMemo(
    () => selectLastResponses(messages, count, includeQuestions),
    [messages, count, includeQuestions],
  );

  const todayStr = new Date().toLocaleDateString("es-CO", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const effectiveSubtitle = subtitle || todayStr;
  const effectiveTitle = title || "Conversación con el oráculo";

  const handleDownload = async () => {
    if (!previewRef.current || previewMessages.length === 0) {
      toast.error("No hay mensajes para exportar");
      return;
    }
    setDownloading(true);
    try {
      const [{ toPng }, jsPDFModule] = await Promise.all([
        import("html-to-image"),
        import("jspdf"),
      ]);
      const JsPDF = jsPDFModule.default;

      // Rasterizar
      const dataUrl = await toPng(previewRef.current, {
        backgroundColor: "#ffffff",
        pixelRatio: 2,
        cacheBust: true,
        skipFonts: false,
      });
      const img = new Image();
      img.src = dataUrl;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("No se pudo cargar el render"));
      });

      const pdf = new JsPDF({ orientation: "p", unit: "mm", format: "a4" });
      const pageW = 210;
      const pageH = 297;
      const imgRatio = img.naturalHeight / img.naturalWidth;
      const imgW = pageW;
      const imgH = imgW * imgRatio;

      if (imgH <= pageH) {
        pdf.addImage(dataUrl, "PNG", 0, 0, imgW, imgH);
      } else {
        let heightLeft = imgH;
        let position = 0;
        pdf.addImage(dataUrl, "PNG", 0, position, imgW, imgH);
        heightLeft -= pageH;
        while (heightLeft > 0) {
          position = heightLeft - imgH;
          pdf.addPage();
          pdf.addImage(dataUrl, "PNG", 0, position, imgW, imgH);
          heightLeft -= pageH;
        }
      }

      const date = new Date().toISOString().slice(0, 10);
      const filename = `${filenamePrefix}-${date}.pdf`;
      pdf.save(filename);
      toast.success("PDF descargado", { description: filename });
      onClose();
    } catch (e) {
      toast.error("Fallo al generar PDF", {
        description: e instanceof Error ? e.message : "Error inesperado",
      });
    } finally {
      setDownloading(false);
    }
  };

  const overlayAnim = prefersReduced
    ? {}
    : { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } };
  const cardAnim = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, y: 12, scale: 0.97 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, y: 12, scale: 0.97 },
        transition: { duration: 0.2 },
      };

  return (
    <motion.div
      {...overlayAnim}
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div className="min-h-full flex items-start sm:items-center justify-center px-3 py-6">
        <motion.div
          {...cardAnim}
          onClick={(e) => e.stopPropagation()}
          className={`w-full max-w-2xl rounded-2xl border ${styles.border} bg-[#0a1228] shadow-2xl`}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-purple-500/15">
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[0.25em] text-amber-300/80 mb-0.5">
                Exportar a PDF
              </p>
              <h2 className="text-base sm:text-lg font-bold text-white truncate">
                Mensajes recientes de esta conversación
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Elige cuántas respuestas incluir y si quieres ver también tus preguntas.
              </p>
            </div>
            <button
              onClick={onClose}
              className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
              aria-label="Cerrar"
            >
              <X size={16} />
            </button>
          </div>

          {/* Controles */}
          <div className="px-5 py-4 space-y-4 border-b border-purple-500/15">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                ¿Cuántas respuestas?
              </p>
              <div className="flex gap-2">
                {([1, 2, 3] as const).map((n) => (
                  <button
                    key={n}
                    onClick={() => setCount(n)}
                    className={`flex-1 px-3 py-2 rounded-xl text-xs font-bold transition-colors ${
                      count === n
                        ? `${styles.softBg} ${styles.softBorder} border ${styles.textTint}`
                        : "bg-white/5 border border-transparent text-slate-400 hover:text-white hover:bg-white/10"
                    }`}
                  >
                    Última{n > 1 ? "s" : ""} {n}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeQuestions}
                onChange={(e) => setIncludeQuestions(e.target.checked)}
                className="accent-purple-500"
              />
              <span className="text-sm text-slate-300">
                Incluir mis preguntas
              </span>
              <span className="text-[10px] text-slate-500 ml-auto">
                {includeQuestions
                  ? "Las preguntas y respuestas se intercalan"
                  : "Solo las respuestas del oráculo"}
              </span>
            </label>
          </div>

          {/* Preview */}
          <div className="px-5 py-4 max-h-[55vh] overflow-y-auto">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
              Vista previa ({previewMessages.length} bloques)
            </p>
            {previewMessages.length === 0 ? (
              <div className="rounded-xl border border-slate-700/40 bg-slate-800/30 p-6 text-center">
                <MessageSquare size={24} className="text-slate-500 mx-auto mb-2 opacity-50" />
                <p className="text-sm text-slate-400">
                  No hay respuestas para exportar todavía.
                </p>
              </div>
            ) : (
              // Este nodo es el que rasterizamos. Por eso lo armamos con
              // fondo blanco, tipografías serif y colores oscuros (print-ready).
              <div
                ref={previewRef}
                className="rounded-xl bg-white p-5 sm:p-7"
                style={{ fontFamily: "Georgia, serif", color: "#1a1a1a" }}
              >
                {/* Cover compacta */}
                <div className="mb-5 pb-4 border-b border-purple-200">
                  <p className="text-[10px] font-black uppercase tracking-[0.25em] text-amber-700">
                    Conversación
                  </p>
                  <h1
                    className="text-2xl font-bold text-slate-900 mt-1"
                    style={{ fontFamily: "Georgia, serif" }}
                  >
                    {effectiveTitle}
                  </h1>
                  <p className="text-xs text-slate-500 mt-1">
                    {effectiveSubtitle}
                  </p>
                </div>

                {/* Mensajes */}
                <div className="space-y-5">
                  {previewMessages.map((m, i) => (
                    <div key={i}>
                      {m.role === "user" ? (
                        <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3">
                          <div className="flex items-center gap-1.5 mb-1.5">
                            <User size={11} className="text-amber-700" />
                            <span className="text-[10px] font-black uppercase tracking-wider text-amber-700">
                              Tu pregunta
                            </span>
                          </div>
                          <p
                            className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap"
                            style={{ fontFamily: "Georgia, serif" }}
                          >
                            {m.content}
                          </p>
                        </div>
                      ) : (
                        <div className="rounded-lg bg-purple-50/40 border border-purple-200 px-4 py-3">
                          <div className="flex items-center gap-1.5 mb-2">
                            <Bot size={11} className="text-purple-700" />
                            <span className="text-[10px] font-black uppercase tracking-wider text-purple-700">
                              Respuesta del oráculo
                              {m.agentName && (
                                <span className="ml-1 text-purple-500 font-bold normal-case tracking-normal">
                                  · {m.agentEmoji} {m.agentName}
                                </span>
                              )}
                            </span>
                          </div>
                          <div className="exported-md text-sm text-slate-800 leading-relaxed">
                            <ReactMarkdown
                              remarkPlugins={[remarkGfm]}
                              components={{
                                h1: ({ children }) => (
                                  <h2 className="text-lg font-bold text-purple-900 mt-3 mb-1.5 pb-1 border-b border-purple-200">
                                    {children}
                                  </h2>
                                ),
                                h2: ({ children }) => (
                                  <h3 className="text-base font-bold text-purple-800 mt-3 mb-1">
                                    {children}
                                  </h3>
                                ),
                                h3: ({ children }) => (
                                  <h4 className="text-sm font-bold text-amber-700 mt-2 mb-1">
                                    {children}
                                  </h4>
                                ),
                                h4: ({ children }) => (
                                  <h5 className="text-sm font-bold text-slate-800 mt-2 mb-0.5">
                                    {children}
                                  </h5>
                                ),
                                p: ({ children }) => (
                                  <p className="my-1.5 leading-relaxed text-slate-800">
                                    {children}
                                  </p>
                                ),
                                ul: ({ children }) => (
                                  <ul className="list-disc list-outside ml-5 my-1.5 space-y-0.5">
                                    {children}
                                  </ul>
                                ),
                                ol: ({ children }) => (
                                  <ol className="list-decimal list-outside ml-5 my-1.5 space-y-0.5">
                                    {children}
                                  </ol>
                                ),
                                li: ({ children }) => (
                                  <li className="leading-relaxed">{children}</li>
                                ),
                                strong: ({ children }) => (
                                  <strong className="font-bold text-slate-900">
                                    {children}
                                  </strong>
                                ),
                                em: ({ children }) => (
                                  <em className="italic text-purple-700">
                                    {children}
                                  </em>
                                ),
                                blockquote: ({ children }) => (
                                  <blockquote className="border-l-2 border-amber-500 bg-amber-50/50 px-3 py-1 my-2 italic text-slate-600">
                                    {children}
                                  </blockquote>
                                ),
                                table: ({ children }) => (
                                  <div className="overflow-x-auto my-2">
                                    <table className="w-full border-collapse border border-purple-200 text-xs">
                                      {children}
                                    </table>
                                  </div>
                                ),
                                thead: ({ children }) => (
                                  <thead className="bg-purple-50">{children}</thead>
                                ),
                                th: ({ children }) => (
                                  <th className="border border-purple-200 px-2 py-1 text-left text-purple-900 font-bold">
                                    {children}
                                  </th>
                                ),
                                td: ({ children }) => (
                                  <td className="border border-purple-100 px-2 py-1 text-slate-800 align-top">
                                    {children}
                                  </td>
                                ),
                                code: ({ children }) => (
                                  <code className="bg-purple-50 text-purple-900 px-1 py-0.5 rounded text-xs">
                                    {children}
                                  </code>
                                ),
                                a: ({ children, href }) => (
                                  <a
                                    href={href}
                                    className="text-purple-700 underline"
                                  >
                                    {children}
                                  </a>
                                ),
                              }}
                            >
                              {m.content}
                            </ReactMarkdown>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Pie */}
                <p className="mt-6 pt-3 border-t border-slate-200 text-[10px] text-slate-500 text-center">
                  Generado por PalomaOS · {todayStr}
                </p>
              </div>
            )}
          </div>

          {/* Footer con acciones */}
          <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-purple-500/15">
            <p className="text-[10px] text-slate-500">
              El PDF se rasteriza desde la vista previa de arriba.
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={onClose}
                className="px-3 py-2 rounded-xl text-xs font-bold text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handleDownload}
                disabled={downloading || previewMessages.length === 0}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-br ${styles.button} text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {downloading ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <FileDown size={13} />
                )}
                Descargar PDF
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}
