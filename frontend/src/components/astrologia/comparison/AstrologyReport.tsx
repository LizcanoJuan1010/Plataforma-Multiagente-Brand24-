"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  X,
  Printer,
  FileDown,
  Loader2,
  Sparkles,
  Heart,
  Activity,
  Star,
} from "lucide-react";
import type {
  BirthProfileMinimal,
  CompareResponse,
  GroupDynamics,
  PairwiseComparison,
} from "./types";

/**
 * Reporte HTML elegante e imprimible (PDF).
 *
 * Estrategia:
 *   - Renderiza un modal fullscreen con el reporte print-ready.
 *   - CSS @media print en este archivo (Tailwind no soporta `print:` con
 *     toda la granularidad que necesito, así que uso un <style jsx global>
 *     dedicado para reglas de impresión).
 *   - Dos acciones separadas:
 *       - Descargar PDF: abre una nueva ventana con el reporte clonado +
 *         hojas de estilo copiadas; pone `document.title` con un nombre
 *         de archivo sugerido y dispara print() automáticamente. El usuario
 *         elige "Guardar como PDF" en el diálogo y el nombre ya viene puesto.
 *         Funciona aunque Tailwind v4 use colores `lab()`/`oklch()` porque
 *         no rasterizamos en canvas — usamos impresión nativa del navegador.
 *       - Imprimir PDF: window.print() en la página actual. Requiere que el
 *         modal externo NO tenga `no-print` (display:none oculta descendants).
 *
 * Layout: A4 (210x297mm), tipografía serif para títulos, sans para body.
 * Paleta tenue de fondo (white print, dark screen) — el viewer dark del
 * navegador respeta el `background: white !important` en print.
 */

// Símbolos zodiacales para los planetas
const ZODIAC_SYMBOLS: Record<string, string> = {
  Aries: "♈", Ari: "♈",
  Taurus: "♉", Tau: "♉",
  Gemini: "♊", Gem: "♊",
  Cancer: "♋", Can: "♋",
  Leo: "♌",
  Virgo: "♍", Vir: "♍",
  Libra: "♎", Lib: "♎",
  Scorpio: "♏", Sco: "♏",
  Sagittarius: "♐", Sag: "♐",
  Capricorn: "♑", Cap: "♑",
  Aquarius: "♒", Aqu: "♒",
  Pisces: "♓", Pis: "♓",
};

const PLANET_SYMBOLS: Record<string, string> = {
  Sun: "☉", sun: "☉",
  Moon: "☽", moon: "☽",
  Mercury: "☿", mercury: "☿",
  Venus: "♀", venus: "♀",
  Mars: "♂", mars: "♂",
  Jupiter: "♃", jupiter: "♃",
  Saturn: "♄", saturn: "♄",
  Uranus: "♅", uranus: "♅", "⛢": "♅",
  Neptune: "♆", neptune: "♆",
  Pluto: "♇", pluto: "♇",
  Chiron: "⚷", chiron: "⚷",
};

const RELATION_LABELS: Record<string, string> = {
  self: "Yo",
  partner: "Pareja",
  child: "Hijo/a",
  parent: "Padre / Madre",
  friend: "Amistad",
  other: "Otra persona",
};

interface AstrologyReportProps {
  /** Cuando viene, el reporte muestra sinastría completa (N>=2 sujetos):
   *  scores Discepolo, group dynamics, perfiles, análisis. Cuando no viene,
   *  se asume modo "single subject" (oráculo o carta natal individual) y
   *  el reporte muestra solo: portada, perfil natal, análisis del agente. */
  compareData?: CompareResponse;
  /** Sujetos a documentar — pueden ser N (con compareData) o 1 (single mode). */
  subjects: BirthProfileMinimal[];
  /** Markdown crudo de la conversación con el agente. Se renderiza con
   *  ReactMarkdown + remarkGfm en una sección dedicada del reporte. */
  chatTranscript?: string;
  /** Override del título de la portada — útil para single mode
   *  ("Análisis de Mileva", "Carta natal de Einstein", etc.).
   *  Si no viene: "Análisis Astrológico Comparativo" (multi) o
   *  "Análisis Astrológico Personal" (single). */
  titleOverride?: string;
  /** Subtítulo opcional para la portada. */
  subtitleOverride?: string;
  onClose: () => void;
}

// Detectar si estamos en Capacitor (mobile native). En ese caso window.print
// no existe — el botón "Imprimir" se desactiva y queda solo el de descarga.
function isCapacitor(): boolean {
  if (typeof window === "undefined") return false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return typeof (window as any).Capacitor !== "undefined";
}

export function AstrologyReport({
  compareData,
  subjects,
  chatTranscript = "",
  titleOverride,
  subtitleOverride,
  onClose,
}: AstrologyReportProps) {
  // Modo single: cuando no viene compareData, asumimos reporte personal de
  // 1 sujeto (o varios sin comparación). Skipea las secciones de sinastría,
  // group dynamics, house overlays y composite — esas requieren compareData
  // del endpoint /api/astrology/compare.
  const singleMode = !compareData;
  // Para single mode, construimos un compareData "sintético" mínimo desde
  // los subjects pasados — así reutilizamos los sub-componentes que ya
  // saben pintar cards individuales (SubjectDetailCard).
  const effectiveSubjects = compareData?.subjects || subjects.map((s) => ({
    name: s.name,
    birth_date: s.birth_date,
    birth_time: s.birth_time,
    city: s.birth_place,
    planets: undefined,
    houses: undefined,
    zodiac_type: "Tropical",
    house_system: "Placidus",
  })) as CompareResponse["subjects"];
  const prefersReduced = useReducedMotion();
  const reportRef = useRef<HTMLDivElement | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);

  // ESC para cerrar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // "Imprimir PDF" — usa window.print() de la página actual. El CSS @media
  // print de abajo neutraliza el overlay del modal y deja sólo el reporte.
  //
  // Importante: damos 450ms de gracia para que las animaciones de
  // framer-motion del overlay+card terminen (cardAnim dura 250ms). Si
  // imprimíamos antes el snapshot quedaba con opacity intermedia y/o
  // contenido todavía transladándose, generando previsualizaciones con
  // bloques ausentes ("menos info que el reporte en pantalla").
  const handlePrint = useCallback(() => {
    if (isCapacitor()) {
      toast.info("Impresión solo disponible en navegador web", {
        description: "Usa el botón Descargar PDF.",
      });
      return;
    }
    setTimeout(() => {
      try {
        window.print();
      } catch {
        toast.error("Tu navegador bloqueó la impresión");
      }
    }, 450);
  }, []);

  // "Descargar PDF" — generación real client-side, funciona igual en web y
  // en Capacitor (no depende de window.print ni window.open):
  //   1. html-to-image rasteriza el DOM usando SVG foreignObject. A
  //      diferencia de html2canvas, sí entiende los colores `lab()` /
  //      `oklch()` que Tailwind v4 emite (delega el renderizado al
  //      navegador via <foreignObject>), así que no falla con Tailwind v4.
  //   2. jsPDF embebe la imagen, paginando si excede A4.
  //   3. doc.save() dispara la descarga via blob URL — funciona también
  //      dentro del WebView de Capacitor.
  const handleDownloadPDF = useCallback(async () => {
    if (!reportRef.current) {
      toast.error("Reporte no disponible aún");
      return;
    }
    setIsDownloading(true);
    try {
      const date = new Date().toISOString().slice(0, 10);
      const subjectName =
        subjects[0]?.name?.replace(/[^a-zA-Z0-9-_ ]/g, "").trim() || "reporte";
      const filename = `analisis-astrologico-${subjectName}-${date}.pdf`;

      // Lazy load — sólo se descargan jsPDF + html-to-image cuando el user
      // realmente click "Descargar PDF" (zero bundle cost si nunca lo usa).
      const [{ toPng }, jsPDFModule] = await Promise.all([
        import("html-to-image"),
        import("jspdf"),
      ]);
      const JsPDF = jsPDFModule.default;

      // Rasterizar el reporte. pixelRatio=2 → alta resolución.
      // backgroundColor blanco por si algún hijo no tiene bg explícito.
      const dataUrl = await toPng(reportRef.current, {
        backgroundColor: "#ffffff",
        pixelRatio: 2,
        cacheBust: true,
        skipFonts: false,
      });

      // Cargar la imagen para obtener dimensiones reales (necesario para
      // calcular cuántas páginas A4 cubre).
      const img = new Image();
      img.src = dataUrl;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("No se pudo cargar el render"));
      });

      // A4: 210mm × 297mm. Ajustamos imagen al ancho A4 y paginamos vertical.
      const pdf = new JsPDF({ orientation: "p", unit: "mm", format: "a4" });
      const pageW = 210;
      const pageH = 297;
      const imgRatio = img.naturalHeight / img.naturalWidth;
      const imgW = pageW;
      const imgH = imgW * imgRatio;

      if (imgH <= pageH) {
        pdf.addImage(dataUrl, "PNG", 0, 0, imgW, imgH);
      } else {
        // Imagen más alta que una página: la repetimos desplazada con un
        // offset negativo y agregamos páginas. Cada `addPage` deja la
        // siguiente sección visible recortando por el viewport A4.
        let heightLeft = imgH;
        let position = 0;
        pdf.addImage(dataUrl, "PNG", 0, position, imgW, imgH);
        heightLeft -= pageH;
        while (heightLeft > 0) {
          position = heightLeft - imgH; // negativo: corre la imagen hacia arriba
          pdf.addPage();
          pdf.addImage(dataUrl, "PNG", 0, position, imgW, imgH);
          heightLeft -= pageH;
        }
      }

      pdf.save(filename);
      toast.success("PDF descargado", { description: filename });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Error inesperado";
      toast.error("Fallo al generar PDF", { description: msg });
    } finally {
      setIsDownloading(false);
    }
  }, [subjects]);

  const overlayAnim = prefersReduced
    ? {}
    : {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
      };

  const cardAnim = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, y: 16 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: 16 },
        transition: { duration: 0.25 },
      };

  const today = new Date();
  const formattedDate = today.toLocaleDateString("es-CO", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <motion.div
      {...overlayAnim}
      className="astro-report-overlay fixed inset-0 z-[60] bg-black/85 backdrop-blur-md overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-title"
    >
      {/* Estilos print y screen del reporte. Inline para encapsular. */}
      <style jsx global>{`
        @media print {
          html, body {
            background: white !important;
            color: #1a1a1a !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          body * { visibility: hidden; }
          .astro-report-printable, .astro-report-printable * { visibility: visible; }
          /* Neutralizar el overlay del modal en print: dejarlo estático y sin
             fondo oscuro. Si lo dejamos como fixed con backdrop, el reporte
             interno queda invisible o desplazado. */
          .astro-report-overlay {
            position: static !important;
            background: white !important;
            backdrop-filter: none !important;
            -webkit-backdrop-filter: none !important;
            overflow: visible !important;
            inset: auto !important;
          }
          .astro-report-overlay > * {
            min-height: 0 !important;
            padding: 0 !important;
          }
          .astro-report-printable {
            position: static !important;
            margin: 0 auto !important;
            padding: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            background: white !important;
            color: #1a1a1a !important;
            font-family: Georgia, 'Cormorant Garamond', serif !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            /* En pantalla el reporte usa overflow-hidden para clipear el
               radius/sombra. En print esto puede recortar contenido si algún
               navegador hereda height — forzamos overflow visible. */
            overflow: visible !important;
          }
          /* Resetear transforms/opacity que framer-motion deja aplicados
             después de animar. Sin esto, si window.print() se dispara antes
             de que la animación termine, el snapshot impreso queda
             transladado o transparente y se pierden bloques enteros.
             Aplicamos en CASCADA: overlay → motion-wrapper intermedio →
             printable y todos sus descendientes. La cascada del intermedio
             es crítica porque ahí vive el cardAnim (scale/y) que era el
             motivo principal por el que la impresión "solo sacaba la
             primera parte" — la página 2+ quedaba bajo un transform que
             la corría fuera de la página A4. */
          .astro-report-overlay,
          .astro-report-overlay *,
          .astro-report-printable,
          .astro-report-printable * {
            transform: none !important;
            opacity: 1 !important;
            filter: none !important;
            animation: none !important;
          }
          /* Y forzamos min-height: 0 a cualquier wrapper interno con
             min-h-screen para que el contenido pueda extenderse a varias
             páginas (el min-h-screen original limita la altura del wrapper
             a 100vh = 1 página A4). */
          .astro-report-overlay [class*="min-h-screen"],
          .astro-report-overlay [class*="min-h-full"] {
            min-height: 0 !important;
            height: auto !important;
          }
          /* Cualquier contenedor scrollable interno (max-h-* + overflow)
             se desbloquea en print para que las páginas A4 muestren el total. */
          .astro-report-printable [class*="max-h-"],
          .astro-report-printable [class*="overflow-y-auto"],
          .astro-report-printable [class*="overflow-auto"],
          .astro-report-printable [class*="overflow-y-scroll"] {
            max-height: none !important;
            overflow: visible !important;
          }
          .no-print { display: none !important; }
          .print-page-break { page-break-after: always; break-after: page; }
          .print-avoid-break { page-break-inside: avoid; break-inside: avoid; }
          @page { size: A4; margin: 1.6cm; }

          .astro-report-printable h1,
          .astro-report-printable h2,
          .astro-report-printable h3 {
            font-family: 'Cormorant Garamond', Georgia, serif !important;
            color: #1a1a1a !important;
          }
          .astro-report-printable .accent-purple { color: #5b21b6 !important; }
          .astro-report-printable .accent-amber { color: #b45309 !important; }
          .astro-report-printable .bg-purple-tint { background: #f3f0fc !important; }
          .astro-report-printable .bg-amber-tint { background: #fef7e6 !important; }
          .astro-report-printable .border-soft { border-color: #d1c4e9 !important; }
          .astro-report-printable .text-muted { color: #555 !important; }

          /* Markdown del análisis del agente — print friendly */
          .astro-md-content {
            font-family: Georgia, serif !important;
            color: #1a1a1a !important;
          }
          .astro-md-content table {
            page-break-inside: avoid;
            break-inside: avoid;
            border-collapse: collapse !important;
            width: 100%;
            margin: 0.6em 0;
          }
          .astro-md-content th,
          .astro-md-content td {
            border: 1px solid #c4b5fd !important;
            padding: 4pt 6pt !important;
            font-size: 9pt;
            line-height: 1.3;
          }
          .astro-md-content thead { background: #f3f0fc !important; }
          .astro-md-content th { font-weight: 700 !important; color: #4c1d95 !important; }
          .astro-md-content h1 {
            font-size: 14pt !important; color: #4c1d95 !important;
            margin: 0.6em 0 0.2em; border-bottom: 1pt solid #c4b5fd; padding-bottom: 2pt;
          }
          .astro-md-content h2 { font-size: 12pt !important; color: #6d28d9 !important; margin: 0.5em 0 0.15em; }
          .astro-md-content h3 { font-size: 11pt !important; color: #b45309 !important; margin: 0.4em 0 0.15em; }
          .astro-md-content h4 { font-size: 10pt !important; color: #1a1a1a !important; margin: 0.3em 0 0.1em; }
          .astro-md-content p { font-size: 10pt !important; line-height: 1.45; margin: 0.3em 0; }
          .astro-md-content ul, .astro-md-content ol { margin: 0.3em 0 0.3em 18pt; font-size: 10pt; }
          .astro-md-content li { margin: 0.1em 0; line-height: 1.4; }
          .astro-md-content strong { color: #1a1a1a !important; font-weight: 700; }
          .astro-md-content em { color: #6d28d9 !important; font-style: italic; }
          .astro-md-content code {
            font-family: 'Courier New', monospace !important;
            font-size: 9pt; background: #f5f3ff !important; color: #4c1d95 !important;
            padding: 1pt 3pt; border: 0.5pt solid #ddd6fe; border-radius: 2pt;
          }
          .astro-md-content pre code {
            display: block; padding: 6pt; background: #f1f5f9 !important;
            color: #1e293b !important; border: 0.5pt solid #cbd5e1;
            page-break-inside: avoid; break-inside: avoid;
          }
          .astro-md-content blockquote {
            border-left: 2pt solid #f59e0b; padding: 4pt 8pt;
            margin: 0.4em 0; background: #fef3c7 !important;
            font-style: italic; color: #555 !important; font-size: 10pt;
          }
          .astro-md-content hr {
            border: none; border-top: 1pt dashed #c4b5fd; margin: 0.8em 0;
          }
          .astro-md-content a { color: #6d28d9 !important; text-decoration: underline; }
        }
      `}</style>

      <motion.div
        {...cardAnim}
        className="min-h-screen w-full flex flex-col items-center py-4 sm:py-8 px-3 sm:px-6"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {/* Controles flotantes (no se imprimen) */}
        <div className="no-print fixed top-3 right-3 sm:top-5 sm:right-5 z-10 flex items-center gap-2">
          <button
            onClick={handleDownloadPDF}
            disabled={isDownloading}
            className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl text-xs font-bold bg-[#0f1729] border border-purple-500/30 text-purple-200 hover:text-amber-300 hover:border-amber-400/40 transition-colors disabled:opacity-60"
            title="Descargar como archivo PDF"
          >
            {isDownloading ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              <FileDown size={12} />
            )}
            <span className="hidden sm:inline">Descargar PDF</span>
          </button>
          <button
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-br from-purple-500 to-amber-500 text-white hover:from-purple-400 hover:to-amber-400 transition-colors"
            title="Abrir diálogo de impresión"
          >
            <Printer size={12} />
            <span className="hidden sm:inline">Imprimir PDF</span>
          </button>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-[#0f1729] border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Cerrar"
          >
            <X size={14} />
          </button>
        </div>

        {/* Documento imprimible */}
        <div
          ref={reportRef}
          className="astro-report-printable w-full max-w-[210mm] bg-white text-slate-900 shadow-2xl rounded-md sm:rounded-lg overflow-hidden"
          style={{ minHeight: "297mm" }}
          onClick={(e) => e.stopPropagation()}
          id="astro-report-content"
        >
          {/* ─── PORTADA ─── */}
          <Cover
            subjects={subjects}
            date={formattedDate}
            n={compareData?.n_subjects || subjects.length}
            titleOverride={titleOverride}
            subtitleOverride={subtitleOverride}
            singleMode={singleMode}
          />

          <div className="print-page-break" />

          {/* ─── PERFILES INDIVIDUALES ─── */}
          <Section
            title={singleMode && subjects.length === 1 ? "Perfil natal" : "Perfiles natales"}
            subtitle="Datos calculados con Swiss Ephemeris (sub-arco-segundo de precisión)"
          >
            <div className={`grid grid-cols-1 ${
              effectiveSubjects.length === 1 ? "" : "md:grid-cols-2"
            } gap-4 print-avoid-break`}>
              {effectiveSubjects.map((s, i) => {
                const profile = subjects[i];
                return (
                  <SubjectDetailCard
                    key={profile?.subject_id || `pr-${i}`}
                    profile={profile}
                    astro={s}
                  />
                );
              })}
            </div>
          </Section>

          {/* Las siguientes secciones SOLO en modo comparación (N>=2 con
              compareData del endpoint /api/astrology/compare). En modo
              single skipean naturalmente. */}
          {compareData && compareData.pairwise.length > 0 && (
            <>
              <div className="print-page-break" />

              {/* ─── MATRIZ DE SINASTRÍAS ─── */}
              <Section
                title="Compatibilidad entre pares"
                subtitle="Score Discepolo oficial (0-30 puntos) — método italiano clásico"
                icon={<Heart size={14} />}
              >
                <div className="space-y-3 print-avoid-break">
                  {compareData.pairwise.map((p, i) => (
                    <PairwiseDetail key={i} pair={p} />
                  ))}
                </div>
              </Section>
            </>
          )}

          {compareData && compareData.n_subjects >= 3 && compareData.group_dynamics && (
            <>
              <div className="print-page-break" />
              {/* ─── DINÁMICA DE GRUPO ─── */}
              <Section
                title="Dinámica de grupo"
                subtitle={`Análisis agregado sobre ${compareData.pairwise.length} pares (${(compareData.group_dynamics as GroupDynamics).total_cross_aspects} aspectos cruzados)`}
                icon={<Activity size={14} />}
              >
                <GroupDynamicsDetail gd={compareData.group_dynamics as GroupDynamics} />
              </Section>
            </>
          )}

          {chatTranscript && (
            <>
              <div className="print-page-break" />
              {/* ─── ANÁLISIS DEL AGENTE ─── */}
              <Section
                title="Análisis del oráculo"
                subtitle="Interpretación generada por Eros (PalomaOS · DeepSeek V4)"
                icon={<Sparkles size={14} />}
              >
                {/* Wrapper con clases específicas para que las tablas/headers/
                    listas que vienen del agente se rendericen estructuradas
                    en pantalla y en print. ReactMarkdown + remarkGfm soportan:
                      - Tablas markdown (| col | col |)
                      - Headers (### título)
                      - Listas (- item) y listas numeradas (1. item)
                      - Negritas (**), cursivas (*), código (`x`)
                      - Strikethrough (~~) y task lists (- [x])
                    El CSS @media print abajo asegura que se vean bien en PDF. */}
                <div className="astro-md-content">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      // Headers — distinguir agentes (### Urania) del resto
                      h1: ({ children }) => (
                        <h1 className="text-xl font-bold text-purple-900 mt-4 mb-2 pb-1 border-b border-purple-200">
                          {children}
                        </h1>
                      ),
                      h2: ({ children }) => (
                        <h2 className="text-lg font-bold text-purple-800 mt-3 mb-1.5">
                          {children}
                        </h2>
                      ),
                      h3: ({ children }) => (
                        <h3 className="text-base font-bold text-amber-700 mt-3 mb-1 flex items-center gap-1.5">
                          {children}
                        </h3>
                      ),
                      h4: ({ children }) => (
                        <h4 className="text-sm font-bold text-slate-800 mt-2 mb-1">
                          {children}
                        </h4>
                      ),
                      // Tablas — con bordes visibles y headers destacados
                      table: ({ children }) => (
                        <div className="overflow-x-auto my-3 print-avoid-break">
                          <table className="w-full border-collapse border border-purple-200 text-xs">
                            {children}
                          </table>
                        </div>
                      ),
                      thead: ({ children }) => (
                        <thead className="bg-purple-50">{children}</thead>
                      ),
                      th: ({ children }) => (
                        <th className="border border-purple-200 px-2 py-1.5 text-left text-purple-900 font-bold">
                          {children}
                        </th>
                      ),
                      td: ({ children }) => (
                        <td className="border border-purple-100 px-2 py-1 text-slate-800 align-top">
                          {children}
                        </td>
                      ),
                      // Listas
                      ul: ({ children }) => (
                        <ul className="list-disc list-outside ml-5 my-2 space-y-0.5 text-sm text-slate-800">
                          {children}
                        </ul>
                      ),
                      ol: ({ children }) => (
                        <ol className="list-decimal list-outside ml-5 my-2 space-y-0.5 text-sm text-slate-800">
                          {children}
                        </ol>
                      ),
                      li: ({ children }) => (
                        <li className="leading-relaxed">{children}</li>
                      ),
                      // Párrafos
                      p: ({ children }) => (
                        <p className="text-sm leading-relaxed text-slate-700 my-1.5">
                          {children}
                        </p>
                      ),
                      // Énfasis
                      strong: ({ children }) => (
                        <strong className="font-bold text-slate-900">{children}</strong>
                      ),
                      em: ({ children }) => (
                        <em className="italic text-purple-800">{children}</em>
                      ),
                      // Código inline + bloques
                      code: ({ children, className }) => {
                        const isInline = !className;
                        if (isInline) {
                          return (
                            <code className="px-1 py-0.5 rounded bg-purple-50 text-purple-900 text-[12px] font-mono border border-purple-200">
                              {children}
                            </code>
                          );
                        }
                        return (
                          <code className="block p-2 my-2 rounded bg-slate-100 text-slate-800 text-[11px] font-mono overflow-x-auto print-avoid-break">
                            {children}
                          </code>
                        );
                      },
                      // Blockquotes — útil para citas/disclaimers del agente
                      blockquote: ({ children }) => (
                        <blockquote className="border-l-3 border-amber-400 pl-3 my-2 italic text-slate-600 bg-amber-50/40 py-1">
                          {children}
                        </blockquote>
                      ),
                      // Línea horizontal — separador entre agentes
                      hr: () => (
                        <hr className="my-4 border-t border-dashed border-purple-300" />
                      ),
                      // Links — los reemplazamos por texto plano en print
                      a: ({ children, href }) => (
                        <a
                          href={href}
                          className="text-purple-700 underline decoration-purple-200 underline-offset-2"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {children}
                        </a>
                      ),
                    }}
                  >
                    {chatTranscript}
                  </ReactMarkdown>
                </div>
              </Section>
            </>
          )}

          {/* ─── FOOTER ─── */}
          <ReportFooter date={formattedDate} />
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Sub-componentes ───

function Cover({
  subjects,
  date,
  n,
  titleOverride,
  subtitleOverride,
  singleMode,
}: {
  subjects: BirthProfileMinimal[];
  date: string;
  n: number;
  titleOverride?: string;
  subtitleOverride?: string;
  singleMode?: boolean;
}) {
  // Modo single: portada con el nombre del sujeto en grande.
  // Modo comparativo: nombres separados por ↔.
  const defaultTitle = singleMode
    ? subjects[0]
      ? `Carta natal de ${subjects[0].name}`
      : "Análisis Astrológico Personal"
    : "Comparativa Multi-Sujeto";
  const title = titleOverride || defaultTitle;

  const defaultSubtitle = singleMode
    ? "Carta natal completa con interpretación profesional del oráculo"
    : `Análisis de ${n} ${n === 1 ? "persona" : "personas"} usando sinastría clásica, score Discepolo oficial y dinámica de grupo. Generado por Hermes & Eros — PalomaOS v5.`;
  const subtitle = subtitleOverride || defaultSubtitle;

  return (
    <div className="bg-gradient-to-br from-purple-50 to-amber-50 bg-purple-tint px-6 sm:px-10 py-10 sm:py-14 text-center">
      <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-purple-500 to-amber-500 mb-6">
        <Star size={26} className="text-white" />
      </div>
      <p className="text-xs font-bold uppercase tracking-[0.3em] text-amber-700 accent-amber mb-2">
        Análisis astrológico
      </p>
      <h1
        className="text-3xl sm:text-4xl font-bold text-slate-900 mb-2"
        style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
      >
        {title}
      </h1>
      <p className="text-sm text-slate-600 text-muted mb-8">{date}</p>

      {/* Pills con los sujetos — para single mode solo 1 pill, sin ↔ */}
      <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 mb-6">
        {subjects.map((s, i) => (
          <span key={s.subject_id || i} className="inline-flex items-center gap-1.5">
            <span className="px-3 py-1.5 rounded-full bg-white/70 border border-purple-200 border-soft text-sm text-slate-800 shadow-sm">
              <span className="text-amber-600 accent-amber mr-1">✦</span>
              {s.name}
              {s.birth_date && (
                <span className="text-slate-500 ml-1.5 text-xs">
                  · {s.birth_date}
                </span>
              )}
            </span>
            {!singleMode && i < subjects.length - 1 && (
              <span className="text-purple-400 accent-purple font-bold text-lg">↔</span>
            )}
          </span>
        ))}
      </div>

      <p className="text-xs text-slate-500 text-muted max-w-md mx-auto">
        {subtitle}
      </p>
    </div>
  );
}

function Section({
  title,
  subtitle,
  icon,
  children,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="px-6 sm:px-10 py-6 sm:py-8 border-t border-purple-100 border-soft">
      <div className="flex items-center gap-2 mb-1">
        {icon && (
          <span className="text-amber-600 accent-amber" aria-hidden="true">
            {icon}
          </span>
        )}
        <h2
          className="text-xl sm:text-2xl font-bold text-purple-900 accent-purple"
          style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
        >
          {title}
        </h2>
      </div>
      {subtitle && (
        <p className="text-xs text-slate-500 text-muted mb-4">{subtitle}</p>
      )}
      {children}
    </section>
  );
}

function SubjectDetailCard({
  profile,
  astro,
}: {
  profile?: BirthProfileMinimal;
  astro: CompareResponse["subjects"][number];
}) {
  if (!profile) return null;
  const rel = profile.relationship || "other";
  const label = RELATION_LABELS[rel] || "Persona";
  const planets = astro?.planets || {};
  const keyPoints = ["sun", "moon", "ascendant", "mercury", "venus", "mars"];

  return (
    <div className="rounded-lg border border-purple-200 border-soft bg-purple-50/50 bg-purple-tint p-4 print-avoid-break">
      <div className="mb-3 pb-2 border-b border-purple-200 border-soft">
        <p className="text-xs font-bold uppercase tracking-wider text-amber-700 accent-amber">
          {label}
        </p>
        <h3 className="text-lg font-bold text-slate-900"
            style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}>
          {profile.name}
        </h3>
        <p className="text-[10px] text-slate-500 text-muted">
          {profile.birth_date} {profile.birth_time && `· ${profile.birth_time}`}
          {profile.birth_place && ` · ${profile.birth_place}`}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
        {keyPoints.map((key) => {
          const p = planets[key];
          if (!p) return null;
          const zodiac = ZODIAC_SYMBOLS[p.sign] || "";
          const planetSym = PLANET_SYMBOLS[key.charAt(0).toUpperCase() + key.slice(1)] || PLANET_SYMBOLS[key] || "•";
          return (
            <div
              key={key}
              className="flex items-center justify-between gap-1.5 py-0.5"
            >
              <span className="flex items-center gap-1 text-slate-700">
                <span className="text-amber-600 accent-amber w-4 text-center font-bold">
                  {planetSym}
                </span>
                <span className="capitalize text-[11px]">{p.name}</span>
              </span>
              <span className="font-mono text-[11px] text-slate-900">
                <span className="text-purple-700 accent-purple mr-1">{zodiac}</span>
                {p.sign}{" "}
                <span className="text-slate-500 text-muted">
                  {Math.floor(p.position)}°
                </span>
              </span>
            </div>
          );
        })}
      </div>

      {astro?.lunar_phase?.name && (
        <p className="mt-3 pt-2 border-t border-purple-100 border-soft text-[10px] text-slate-600 text-muted">
          Fase lunar al nacer: <strong>{astro.lunar_phase.name}</strong>
          {astro.lunar_phase.moon_emoji && (
            <span className="ml-1">{astro.lunar_phase.moon_emoji}</span>
          )}
        </p>
      )}
    </div>
  );
}

const PAIR_CATEGORY_LABELS: Record<string, string> = {
  Minimal: "Mínima",
  Medium: "Media",
  Important: "Importante",
  "Very Important": "Muy Importante",
  Exceptional: "Excepcional",
  "Rare Exceptional": "Rara Excepcional",
};

function PairwiseDetail({ pair }: { pair: PairwiseComparison }) {
  const score = pair.score.score_value ?? 0;
  const desc = pair.score.score_description || "Minimal";
  const label = PAIR_CATEGORY_LABELS[desc] || desc;
  const pct = Math.min(100, Math.round((score / 30) * 100));
  const isHigh = score >= 20;

  // Aspectos top: 5 con menor orbe (más exactos).
  const topAspects = [...pair.aspects]
    .sort((a, b) => (a.orbit ?? 99) - (b.orbit ?? 99))
    .slice(0, 5);

  return (
    <div className="rounded-lg border border-purple-200 border-soft bg-purple-50/30 bg-purple-tint p-4 print-avoid-break">
      <div className="flex items-center justify-between gap-3 mb-3">
        <h3 className="text-base sm:text-lg font-bold text-slate-900"
            style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}>
          {pair.a_name} <span className="text-purple-500 accent-purple mx-1">↔</span> {pair.b_name}
        </h3>
        <div className="text-right shrink-0">
          <p className={`text-3xl font-black ${isHigh ? "text-amber-600 accent-amber" : "text-purple-700 accent-purple"}`}>
            {score}
            <span className="text-xs text-slate-400 font-normal">/30</span>
          </p>
          <p className={`text-[10px] font-bold uppercase tracking-wider ${isHigh ? "text-amber-700 accent-amber" : "text-purple-700 accent-purple"}`}>
            {label}
          </p>
        </div>
      </div>

      {/* Barra visual */}
      <div className="h-1.5 rounded-full bg-purple-100 overflow-hidden mb-3">
        <div
          className={`h-full rounded-full ${isHigh ? "bg-gradient-to-r from-purple-500 to-amber-500" : "bg-purple-500"}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Top aspectos */}
      {topAspects.length > 0 && (
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 text-muted mb-1.5">
            Aspectos más exactos
          </p>
          <ul className="space-y-1">
            {topAspects.map((a, i) => (
              <li
                key={i}
                className="text-xs text-slate-700 flex items-baseline gap-2"
              >
                <span className="text-purple-500 accent-purple">•</span>
                <span>
                  <strong>{a.p1_name || a.p1}</strong>{" "}
                  <em className="text-slate-500 text-muted">{a.aspect}</em>{" "}
                  <strong>{a.p2_name || a.p2}</strong>
                </span>
                <span className="ml-auto font-mono text-[10px] text-slate-500 text-muted">
                  {a.orbit !== undefined && `${a.orbit.toFixed(2)}°`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function GroupDynamicsDetail({ gd }: { gd: GroupDynamics }) {
  const harmony = Math.round(gd.harmony_index * 100);
  const tension = Math.round(gd.tension_index * 100);

  return (
    <div className="space-y-4 print-avoid-break">
      {/* Resumen de armonía / tensión */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <DynamicCard
          label="Armonía"
          value={`${harmony}%`}
          subtitle="Trígonos + sextiles"
          tone="success"
        />
        <DynamicCard
          label="Tensión"
          value={`${tension}%`}
          subtitle="Cuadraturas + oposiciones"
          tone="danger"
        />
        <DynamicCard
          label="Total aspectos"
          value={gd.total_cross_aspects.toString()}
          subtitle={`Sobre ${gd.n_pairs} pares`}
          tone="neutral"
        />
      </div>

      {/* Elementos */}
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-slate-500 text-muted mb-2">
          Distribución de elementos
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <ElementCard
            emoji="🔥"
            label="Fuego"
            count={gd.elements_distribution.fire || 0}
          />
          <ElementCard
            emoji="🌱"
            label="Tierra"
            count={gd.elements_distribution.earth || 0}
          />
          <ElementCard
            emoji="💨"
            label="Aire"
            count={gd.elements_distribution.air || 0}
          />
          <ElementCard
            emoji="💧"
            label="Agua"
            count={gd.elements_distribution.water || 0}
          />
        </div>
      </div>

      {/* Modalidades + planeta dominante */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-lg border border-purple-200 border-soft bg-purple-50/40 bg-purple-tint p-3">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 text-muted mb-2">
            Modalidades
          </p>
          <ul className="text-xs space-y-1">
            <li className="flex justify-between">
              <span className="text-slate-700">Cardinal</span>
              <span className="font-mono text-slate-900">{gd.modalities_distribution.cardinal || 0}</span>
            </li>
            <li className="flex justify-between">
              <span className="text-slate-700">Fijo</span>
              <span className="font-mono text-slate-900">{gd.modalities_distribution.fixed || 0}</span>
            </li>
            <li className="flex justify-between">
              <span className="text-slate-700">Mutable</span>
              <span className="font-mono text-slate-900">{gd.modalities_distribution.mutable || 0}</span>
            </li>
          </ul>
        </div>
        {gd.dominant_planet && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/40 bg-amber-tint p-3">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-700 accent-amber mb-2">
              Planeta dominante
            </p>
            <p className="text-2xl font-bold text-amber-800 accent-amber"
               style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}>
              {gd.dominant_planet}
            </p>
            <p className="text-[10px] text-slate-600 text-muted mt-1">
              {gd.dominant_aspect_count} aspectos cruzados en el grupo
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function DynamicCard({
  label,
  value,
  subtitle,
  tone,
}: {
  label: string;
  value: string;
  subtitle: string;
  tone: "success" | "danger" | "neutral";
}) {
  const toneStyles = {
    success: "border-emerald-200 bg-emerald-50/40 text-emerald-700",
    danger: "border-rose-200 bg-rose-50/40 text-rose-700",
    neutral: "border-slate-200 bg-slate-50/40 text-slate-700",
  };
  return (
    <div className={`rounded-lg border ${toneStyles[tone]} p-3 text-center`}>
      <p className="text-[10px] font-bold uppercase tracking-wider opacity-80">
        {label}
      </p>
      <p className="text-2xl font-black my-1">{value}</p>
      <p className="text-[10px] opacity-70">{subtitle}</p>
    </div>
  );
}

function ElementCard({
  emoji,
  label,
  count,
}: {
  emoji: string;
  label: string;
  count: number;
}) {
  return (
    <div className="rounded-lg border border-purple-200 border-soft bg-white text-center py-2.5">
      <p className="text-xl leading-none">{emoji}</p>
      <p className="text-[10px] text-slate-500 text-muted uppercase tracking-wider mt-1">
        {label}
      </p>
      <p className="text-lg font-bold text-slate-900">{count}</p>
    </div>
  );
}

function ReportFooter({ date }: { date: string }) {
  return (
    <footer className="px-6 sm:px-10 py-6 border-t-2 border-purple-200 border-soft bg-purple-50/30 bg-purple-tint">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[10px] text-slate-600 text-muted">
        <div>
          <p className="font-bold uppercase tracking-wider text-purple-700 accent-purple mb-1">
            Generado por
          </p>
          <p>PalomaOS — Sistema multiagente astrológico v5</p>
          <p>Motor: Kerykeion 5.12 + Swiss Ephemeris (precisión sub-arco-segundo)</p>
          <p>Score: Método Ciro Discepolo (oficial)</p>
        </div>
        <div className="md:text-right">
          <p className="font-bold uppercase tracking-wider text-purple-700 accent-purple mb-1">
            Nota ética
          </p>
          <p>La astrología es una herramienta de autoconocimiento.</p>
          <p>Las tendencias energéticas no determinan el resultado;</p>
          <p>el libre albedrío define el camino.</p>
        </div>
      </div>
      <p className="text-center text-[9px] text-slate-400 text-muted mt-4">
        Reporte generado el {date} · No reproducir sin permiso del consultante
      </p>
    </footer>
  );
}
