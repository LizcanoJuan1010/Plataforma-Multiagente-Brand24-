"use client";

import { X, MapPin, Phone, Facebook, Instagram, Twitter, FileText, Lock, MessageSquare, AlertCircle, Loader2, Send, TrendingUp, Bot, MessageCircle } from "lucide-react";
import { NormalizedPoliticalRecord } from "@/lib/dataMapper";
import Link from "next/link";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { fetchCommentsAction, saveCommentAction, fetchNotesAction, savePrivateNoteAction } from "@/lib/actions";
import { RecordInteraction } from "@/lib/dataService";
import { apiUrl } from "@/lib/apiBase";
import { toast } from "sonner";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";

interface RecordModalProps {
  record: NormalizedPoliticalRecord;
}

export function RecordModal({ record }: RecordModalProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const { data: session } = useSession();

  const [activeTab, setActiveTab] = useState<'info' | 'comments' | 'notes'>('info');
  const [comments, setComments] = useState<RecordInteraction[]>([]);
  const [notes, setNotes] = useState<RecordInteraction[]>([]);
  const [loading, setLoading] = useState(false);
  const [inputText, setInputText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const prefersReduced = useReducedMotion();
  // E1: Track loaded tabs to avoid redundant fetches
  const [commentsLoaded, setCommentsLoaded] = useState(false);
  const [notesLoaded, setNotesLoaded] = useState(false);
  // E2: AbortController for AI analysis
  const aiAbortRef = useRef<AbortController | null>(null);

  const closeModal = useCallback(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('record');
    router.push(`${pathname}?${params.toString()}`, { scroll: false });
  }, [searchParams, pathname, router]);

  // Escape key handler
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeModal();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [closeModal]);

  // E1: Reset loaded flags when record changes
  useEffect(() => {
    setCommentsLoaded(false);
    setNotesLoaded(false);
    setAiAnalysis("");
  }, [record.record_id]);

  // E2: Abort AI analysis on unmount
  useEffect(() => {
    return () => {
      if (aiAbortRef.current) aiAbortRef.current.abort();
    };
  }, []);

  useEffect(() => {
    if (activeTab === 'comments') {
      if (!commentsLoaded) loadComments();
    } else if (activeTab === 'notes') {
      if (session?.user?.role !== 'Jefe_Campana') {
        setActiveTab('info');
        return;
      }
      if (!notesLoaded) loadNotes();
    }
  }, [activeTab, record.record_id, session?.user?.role]);

  const loadComments = async () => {
    setLoading(true);
    const data = await fetchCommentsAction(record.record_id);
    setComments(data);
    setCommentsLoaded(true);
    setLoading(false);
  };

  const loadNotes = async () => {
    if (session?.user?.role !== 'Jefe_Campana') return;
    setLoading(true);
    try {
      const data = await fetchNotesAction(record.record_id);
      setNotes(data);
      setNotesLoaded(true);
    } catch (e) {
      console.error("Error loading notes", e);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveInteraction = async () => {
    if (!inputText.trim() || submitting) return;
    setSubmitting(true);
    try {
      if (activeTab === 'comments') {
        await saveCommentAction(record.record_id, inputText);
        await loadComments();
        toast.success("Comentario guardado exitosamente");
      } else {
        await savePrivateNoteAction(record.record_id, inputText);
        await loadNotes();
        toast.success("Nota cifrada guardada exitosamente");
      }
      setInputText("");
    } catch (e) {
      toast.error("Error al guardar: " + (e instanceof Error ? e.message : "Desconocido"));
    } finally {
      setSubmitting(false);
    }
  };

  const analyzeWithAI = async () => {
    if (aiLoading) return;
    // E2: Abort any pending AI request
    if (aiAbortRef.current) aiAbortRef.current.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;
    setAiLoading(true);
    setAiAnalysis("");
    try {
      const prompt = `Analiza al siguiente actor politico de forma concisa y estrategica:\n\nNombre: ${record.name}\nDepartamento: ${record.department}\nPartido: ${record.party || "Sin partido"}\nModulo: ${record.module}\nVotos: ${record.votes}\nEstado: ${record.status}\n${record.review ? `Resena existente: ${record.review}` : ""}\n\nGenera un analisis breve con: perfil politico, posible alineacion, relevancia estrategica para la campana, y recomendaciones de acercamiento.`;

      const res = await fetch(apiUrl("/api/chat"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agent_id: "cultural_intelligence_strategist",
          message: prompt,
          history: [],
        }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error("Error en la respuesta del agente");
      const data = await res.json();
      setAiAnalysis(data.response || "Sin respuesta del agente.");
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      setAiAnalysis("Error al conectar con Condor AI. Verifica que el servicio este activo.");
    } finally {
      setAiLoading(false);
      aiAbortRef.current = null;
    }
  };

  const isImage = record.photoUrl && record.photoUrl.length > 5 && record.photoUrl.includes('http');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      {/* Backdrop */}
      <motion.div
        initial={prefersReduced ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.15 }}
        className="absolute inset-0 bg-campaign-dark/70"
        onClick={closeModal}
      />

      {/* Modal Content */}
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, scale: 0.97, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
        className="relative bg-white dark:bg-[#162036] rounded-[40px] shadow-2xl w-full max-w-5xl max-h-[92vh] overflow-hidden flex flex-col border border-white/20 dark:border-[#1e3054] ring-1 ring-black/5"
      >

        {/* Header Ribbon */}
        <div className="absolute top-0 left-0 w-full h-40 bg-gradient-to-br from-campaign-primary/20 via-campaign-dark/5 to-transparent dark:from-[#4A7AE5]/15 dark:via-[#162036]/5 pointer-events-none"></div>

        {/* Close Button */}
        <button
          onClick={closeModal}
          className="absolute top-6 right-6 p-4 bg-white dark:bg-[#1c2a47] hover:bg-campaign-red text-campaign-text-sec dark:text-slate-400 hover:text-white rounded-2xl transition-all z-[60] shadow-xl border border-gray-100 dark:border-[#1e3054] hover:scale-110 active:scale-95 group"
          title="Cerrar modal (Esc)"
        >
          <X size={24} className="group-hover:rotate-90 transition-transform duration-300" />
        </button>

        <div className="flex-1 overflow-y-auto no-scrollbar relative z-10">

          {/* Top Profile Section */}
          <div className="p-4 sm:p-10 pb-0">
             <div className="flex flex-col md:flex-row gap-8 items-start">

               {/* Photo */}
               <div className="w-24 h-24 sm:w-40 sm:h-40 rounded-[28px] sm:rounded-[38px] bg-campaign-bg dark:bg-[#0f1729] shadow-2xl border-4 border-white dark:border-[#162036] ring-1 ring-gray-100 dark:ring-[#1e3054] flex-shrink-0 flex items-center justify-center font-black text-5xl text-campaign-primary overflow-hidden group">
                 {isImage ? (
                   <img src={record.photoUrl} alt={record.name} className="w-full h-full object-cover transition-transform group-hover:scale-110 duration-500" loading="lazy" />
                 ) : (
                   record.name.split(' ').map(n=>n[0]).slice(0,2).join('')
                 )}
               </div>

               {/* Core Info */}
               <div className="flex-1 pt-4">
                 <div className="flex flex-wrap gap-2.5 mb-3">
                    <span className={`text-[11px] font-black uppercase px-4 py-1.5 rounded-full tracking-widest border shadow-sm ${
                      record.status === 'Electo' ? 'bg-green-100 text-green-700 border-green-200' :
                      record.status === 'Actual' ? 'bg-campaign-primary text-white border-campaign-primary/20 shadow-campaign-primary/20' :
                      'bg-gray-100 dark:bg-[#1c2a47] text-gray-500 border-gray-200 dark:border-[#1e3054]'
                    }`}>
                      {record.status}
                    </span>
                    {record.marks?.electo && (
                      <span className="text-[11px] bg-green-500 text-white font-black uppercase px-4 py-1.5 rounded-full tracking-widest shadow-lg shadow-green-500/20">
                         MARCADO ELECTO X
                      </span>
                    )}
                    <span className="text-[11px] bg-campaign-dark text-white font-black uppercase px-4 py-1.5 rounded-full tracking-widest shadow-md">
                       {record.party || 'Sin Partido'}
                    </span>
                 </div>
                 <h2 className="text-2xl sm:text-4xl font-black text-campaign-dark dark:text-[#f1f5f9] tracking-tight leading-tight mb-3">{record.name}</h2>
                 <p className="text-base text-campaign-text-sec font-bold flex items-center opacity-80">
                    <MapPin size={18} className="mr-2 text-campaign-primary" />
                    {record.department} <span className="mx-3 opacity-30">|</span> {record.module}
                 </p>
               </div>

               {/* Key Stats Block */}
               <div className="bg-gradient-to-br from-white to-campaign-bg dark:from-[#162036] dark:to-[#1c2a47] border border-campaign-primary/10 dark:border-[#2a4170] rounded-3xl p-6 min-w-0 w-full sm:min-w-[200px] text-center shadow-xl shadow-campaign-primary/5 relative overflow-hidden">
                  <div className="absolute top-0 right-0 w-12 h-12 bg-campaign-primary/5 rounded-full -mr-6 -mt-6"></div>
                  <p className="text-[11px] font-black uppercase tracking-[0.2em] text-campaign-text-sec mb-2 opacity-60">Votacion Consolidada</p>
                  <p className="text-5xl font-black text-campaign-primary dark:text-[#4A7AE5] tabular-nums tracking-tighter drop-shadow-sm">{record.votes}</p>
               </div>
             </div>
          </div>

          {/* Module Navigation */}
          <div className="px-4 sm:px-10 mt-12 border-b border-gray-100 dark:border-[#1e3054] flex space-x-10 overflow-x-auto no-scrollbar">
            <TabButton active={activeTab === 'info'} onClick={() => setActiveTab('info')} icon={<FileText size={18}/>} label="Ficha Tecnica" />
            <TabButton active={activeTab === 'comments'} onClick={() => setActiveTab('comments')} icon={<MessageSquare size={18}/>} label="Comentarios" />
            {session?.user?.role === 'Jefe_Campana' && (
              <TabButton active={activeTab === 'notes'} onClick={() => setActiveTab('notes')} icon={<Lock size={18}/>} label="Privado (Jefe)" isLock />
            )}
          </div>

          {/* Tab Contents with animated transitions */}
          <div className="p-4 sm:p-10">
            <AnimatePresence mode="wait">
              {activeTab === 'info' && (
                <motion.div
                  key="info"
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-10"
                >
                   {/* Top Row: Indicators and Socials + Phone */}
                   <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                      <div className="space-y-6">
                         <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 flex items-center">
                           <span className="w-8 h-[2px] bg-campaign-yellow mr-3 rounded-full"></span>
                           Estatus Operativo
                         </h3>
                         <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                            <StatusBadge active={!!record.marks?.electo} label="Electo" color="green" />
                            <StatusBadge active={!!record.marks?.noElecto} label="No Electo" color="red" />
                            <StatusBadge active={!!record.marks?.actual} label="Actual" color="campaign" />
                         </div>
                      </div>

                      <div className="space-y-6">
                         <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 flex items-center">
                           <span className="w-8 h-[2px] bg-campaign-primary mr-3 rounded-full"></span>
                           Ecosistema y Contacto
                         </h3>
                         <div className="flex flex-wrap items-center gap-3">
                             {record.socials.facebook && <SocialIconButton icon={<Facebook size={18}/>} url={record.socials.facebook} />}
                             {record.socials.x && <SocialIconButton icon={<Twitter size={18}/>} url={record.socials.x} />}
                             {record.socials.instagram && <SocialIconButton icon={<Instagram size={18}/>} url={record.socials.instagram} />}

                             {record.contact?.phone && (
                               <>
                                 <a
                                   href={`tel:${record.contact.phone}`}
                                   className="flex items-center bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 border border-green-100 dark:border-green-900/30 px-5 py-3.5 rounded-2xl hover:bg-green-100 dark:hover:bg-green-900/30 hover:shadow-md transition-all group shrink-0"
                                 >
                                    <div className="w-8 h-8 rounded-xl bg-white dark:bg-[#162036] shadow-sm flex items-center justify-center mr-3 text-green-500 group-hover:scale-110 transition-transform">
                                       <Phone size={16} />
                                    </div>
                                    <span className="text-sm font-black tracking-tight">{record.contact.phone}</span>
                                 </a>
                                 <Link
                                   href={`/whatsapp/canal-directo?phone=${encodeURIComponent(record.contact.phone)}&name=${encodeURIComponent(record.name)}`}
                                   className="flex items-center bg-[#25D366]/10 dark:bg-[#25D366]/15 text-[#25D366] border border-[#25D366]/20 px-5 py-3.5 rounded-2xl hover:bg-[#25D366]/20 hover:shadow-md transition-all group shrink-0"
                                 >
                                    <div className="w-8 h-8 rounded-xl bg-white dark:bg-[#162036] shadow-sm flex items-center justify-center mr-3 text-[#25D366] group-hover:scale-110 transition-transform">
                                       <MessageCircle size={16} />
                                    </div>
                                    <span className="text-sm font-black tracking-tight">WhatsApp</span>
                                 </Link>
                               </>
                             )}
                         </div>
                      </div>
                   </div>

                   {/* Middle Row: Resena and IA */}
                   <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                      <div className="group relative">
                         <div className="absolute -inset-1 bg-gradient-to-r from-campaign-primary/20 to-campaign-yellow/20 rounded-[42px] blur opacity-25 group-hover:opacity-40 transition duration-1000"></div>
                         <div className="relative bg-white dark:bg-[#1c2a47] p-8 rounded-[40px] border border-gray-100 dark:border-[#1e3054] shadow-sm flex flex-col h-full">
                            <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 mb-6 flex items-center">
                              <span className="w-8 h-[2px] bg-campaign-primary mr-3 rounded-full"></span>
                              Resena Estrategica
                            </h3>
                            <div className="flex-1 min-w-0">
                               {record.contact?.email ? (
                                 <p className="text-lg font-bold leading-relaxed text-campaign-dark dark:text-[#f1f5f9] whitespace-pre-wrap break-words">
                                    &ldquo;{record.contact.email}&rdquo;
                                 </p>
                               ) : (
                                 <div className="bg-gray-50 dark:bg-[#1c2a47] h-32 rounded-3xl flex items-center justify-center border border-dashed border-gray-200 dark:border-[#1e3054]">
                                    <p className="text-xs font-black text-gray-300 uppercase tracking-widest text-center px-6">Sin resena operativa registrada</p>
                                 </div>
                               )}
                            </div>
                         </div>
                      </div>

                      <div className="group relative">
                         <div className="absolute -inset-1 bg-gradient-to-r from-campaign-red/20 to-orange-500/20 rounded-[42px] blur opacity-25 group-hover:opacity-40 transition duration-1000"></div>
                         <div className="relative bg-campaign-dark dark:bg-gradient-to-br dark:from-[#1c2a47] dark:to-[#162036] p-8 rounded-[40px] border border-campaign-primary/10 dark:border-[#2a4170] shadow-xl flex flex-col h-full">
                            <div className="absolute -top-10 -right-10 w-40 h-40 bg-campaign-primary/10 rounded-full blur-3xl"></div>
                            <h3 className="text-xs font-black uppercase tracking-[0.25em] text-white/40 mb-6 flex items-center">
                              <span className="w-8 h-[2px] bg-campaign-red mr-3 rounded-full"></span>
                              Analisis Inteligencia (IA)
                            </h3>
                            <div className="flex-1 relative z-10 min-w-0">
                               {record.review ? (
                                 <div className="space-y-4">
                                    <div className="w-10 h-10 rounded-xl bg-campaign-primary/20 flex items-center justify-center text-campaign-primary mb-4">
                                       <TrendingUp size={20} />
                                    </div>
                                    <p className="text-lg font-medium leading-[1.6] text-white/90 whitespace-pre-wrap break-words">
                                       {record.review}
                                    </p>
                                 </div>
                               ) : (
                                 <div className="bg-white/5 h-32 rounded-3xl flex items-center justify-center border border-dashed border-white/10">
                                    <p className="text-xs font-black text-white/20 uppercase tracking-widest text-center px-6">Analisis en proceso...</p>
                                 </div>
                               )}
                            </div>
                            {/* AI Analysis Result */}
                            {aiAnalysis && (
                              <div className="mt-4 p-4 bg-white/5 rounded-2xl border border-white/10 max-h-48 overflow-y-auto">
                                <p className="text-[10px] font-black uppercase tracking-widest text-campaign-accent mb-2 flex items-center gap-1.5">
                                  <Bot size={12} /> Condor AI - Analisis en Vivo
                                </p>
                                <p className="text-sm text-white/80 leading-relaxed whitespace-pre-wrap">{aiAnalysis}</p>
                              </div>
                            )}
                            <div className="mt-8 pt-6 border-t border-white/5 flex items-center justify-between">
                               <span className="text-[10px] font-black uppercase tracking-widest text-white/30">Motor de Analisis v2.1</span>
                               <button
                                 onClick={analyzeWithAI}
                                 disabled={aiLoading}
                                 className="flex items-center gap-1.5 px-3 py-1.5 bg-campaign-primary/20 hover:bg-campaign-primary/40 text-campaign-accent text-[10px] font-black uppercase tracking-widest rounded-lg transition-all disabled:opacity-50"
                               >
                                 {aiLoading ? (
                                   <><Loader2 size={12} className="animate-spin" /> Analizando...</>
                                 ) : (
                                   <><Bot size={12} /> Analizar con IA</>
                                 )}
                               </button>
                            </div>
                         </div>
                      </div>
                   </div>

                   {/* Bottom Row: Territory */}
                   <div className="bg-campaign-bg/30 dark:bg-[#0f1729]/50 p-8 rounded-[40px] border border-campaign-primary/5 dark:border-[#1e3054] flex flex-col md:flex-row items-center justify-between gap-6">
                      <div className="flex items-center">
                         <div className="w-14 h-14 rounded-2xl bg-white dark:bg-[#162036] shadow-sm flex items-center justify-center text-campaign-primary mr-5 shrink-0">
                            <MapPin size={24} />
                         </div>
                         <div>
                            <p className="text-2xl font-black text-campaign-dark dark:text-[#f1f5f9] tracking-tight">{record.department}</p>
                            <p className="text-xs text-campaign-text-sec font-bold uppercase tracking-widest">Jurisdiccion Territorial Principal</p>
                         </div>
                      </div>
                      <div className="h-[2px] w-full md:w-20 bg-gray-100 dark:bg-[#1e3054] hidden md:block"></div>
                      <div className="flex items-center text-right">
                         <div>
                            <p className="text-2xl font-black text-campaign-primary tracking-tight">{record.votes}</p>
                            <p className="text-xs text-campaign-text-sec font-bold uppercase tracking-widest">Capital Votos Verificados</p>
                         </div>
                         <div className="w-14 h-14 rounded-2xl bg-white dark:bg-[#162036] shadow-sm flex items-center justify-center text-campaign-primary ml-5 shrink-0">
                            <TrendingUp size={24} />
                         </div>
                      </div>
                   </div>
                </motion.div>
              )}

              {activeTab === 'comments' && (
                <motion.div key="comments" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }} transition={{ duration: 0.2 }}>
                  <InteractionList interactions={comments} loading={loading} emptyText="No hay comentarios compartidos." submitting={submitting} inputText={inputText} onInputChange={setInputText} onSave={handleSaveInteraction} placeholder="Escribe un comentario para el equipo..." isPrivate={false} />
                </motion.div>
              )}

              {activeTab === 'notes' && (
                <motion.div key="notes" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }} transition={{ duration: 0.2 }}>
                  <InteractionList interactions={notes} loading={loading} emptyText="No hay apuntes privados registrados." submitting={submitting} inputText={inputText} onInputChange={setInputText} onSave={handleSaveInteraction} placeholder="Escribe un apunte de inteligencia electoral..." isPrivate={true} warning="Esta seccion guarda informacion CIFRADA. Solo el Jefe de Campana puede leer estos apuntes." />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

function InteractionList({ interactions, loading, emptyText, submitting, inputText, onInputChange, onSave, placeholder, isPrivate, warning }: any) {
  return (
    <div className="flex flex-col h-[500px]">
       {warning && (
          <div className="bg-red-50/50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/30 p-4 rounded-2xl mb-6 flex items-start animate-fade-in">
            <AlertCircle size={18} className="text-campaign-red mr-3 mt-0.5 flex-shrink-0" />
            <p className="text-xs font-bold text-campaign-text-sec leading-relaxed">
              <strong className="text-campaign-red uppercase tracking-wider block mb-0.5">Entorno Cifrado:</strong>
              {warning}
            </p>
          </div>
       )}

       <div className="flex-1 overflow-y-auto mb-6 p-6 bg-gray-50/50 dark:bg-[#0f1729] rounded-[32px] border border-gray-100/50 dark:border-[#1e3054] scroll-smooth">
          {loading ? (
            <div className="h-full flex flex-col items-center justify-center text-gray-300">
               <Loader2 size={32} className="animate-spin mb-3 text-campaign-primary/30" />
               <p className="text-xs font-black uppercase tracking-[0.2em]">Sincronizando...</p>
            </div>
          ) : interactions.length > 0 ? (
            <div className="space-y-4">
              {interactions.map((i: any) => (
                <motion.div key={i.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="bg-white dark:bg-[#1c2a47] p-5 rounded-2xl shadow-sm border border-gray-100/50 dark:border-[#1e3054]">
                  <div className="flex justify-between items-start mb-2">
                    <p className="text-xs font-black text-campaign-primary uppercase tracking-wider">{i.user}</p>
                    <p className="text-[10px] text-gray-400 font-bold">{new Date(i.date).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}</p>
                  </div>
                  <p className="text-sm text-campaign-text dark:text-foreground font-medium leading-relaxed">{i.text}</p>
                </motion.div>
              ))}
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-gray-300">
              {isPrivate ? <Lock size={48} className="mb-4 opacity-10" /> : <MessageSquare size={48} className="mb-4 opacity-10" />}
              <p className="text-xs font-black uppercase tracking-[0.2em]">{emptyText}</p>
            </div>
          )}
       </div>

       <div className="bg-white dark:bg-[#1c2a47] p-3 rounded-2xl border border-gray-100 dark:border-[#1e3054] shadow-xl flex items-center gap-3">
         <input
            type="text"
            value={inputText}
            onChange={(e: any) => onInputChange(e.target.value)}
            onKeyDown={(e: any) => e.key === 'Enter' && onSave()}
            placeholder={placeholder}
            className="flex-1 bg-transparent px-4 py-3 text-sm font-semibold text-campaign-dark dark:text-foreground placeholder:text-gray-300 focus:outline-none"
            disabled={submitting}
         />
         <button
           onClick={onSave}
           disabled={submitting || !inputText.trim()}
           className={`group flex items-center justify-center px-6 py-3 rounded-xl font-black text-xs uppercase tracking-widest transition-all ${
             isPrivate
               ? 'bg-campaign-red text-white hover:bg-red-800 disabled:bg-gray-200 dark:disabled:bg-[#1c2a47]'
               : 'bg-campaign-primary text-white hover:bg-campaign-dark disabled:bg-gray-200 dark:disabled:bg-[#1c2a47]'
           } shadow-lg active:scale-95`}
         >
           {submitting ? <Loader2 size={16} className="animate-spin" /> : (
             <>
               <span className="hidden sm:inline mr-2">{isPrivate ? 'Cifrar y Guardar' : 'Enviar Comentario'}</span>
               {isPrivate ? <Lock size={16} /> : <Send size={16} />}
             </>
           )}
         </button>
       </div>
    </div>
  );
}

function TabButton({ active, onClick, icon, label, isLock }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; isLock?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center pb-5 text-[11px] font-black uppercase tracking-[0.2em] border-b-[3px] transition-all relative ${
        active
          ? (isLock ? 'border-campaign-red dark:border-[#EF4444] text-campaign-red dark:text-[#F87171]' : 'border-campaign-primary dark:border-[#4A7AE5] text-campaign-primary dark:text-[#4A7AE5]')
          : 'border-transparent text-gray-400 hover:text-campaign-text dark:hover:text-foreground'
      }`}
    >
      <span className={`mr-3 transition-transform ${active ? 'scale-110' : 'opacity-50'}`}>{icon}</span>
      {label}
      {active && <span className="absolute -bottom-[3px] left-0 w-full h-[3px] bg-current blur-[2px] opacity-40"></span>}
    </button>
  );
}

function StatusBadge({ active, label, color }: { active: boolean; label: string; color: 'green' | 'red' | 'campaign' }) {
  const colors = {
    green: active ? 'bg-green-100 dark:bg-[#22C55E20] text-green-700 dark:text-[#4ADE80] border-green-200 dark:border-[#22C55E40] shadow-green-100' : 'bg-gray-50 dark:bg-[#1c2a47] text-gray-300 border-gray-100 dark:border-[#1e3054] opacity-40',
    red: active ? 'bg-red-100 dark:bg-[#EF444420] text-red-700 dark:text-[#F87171] border-red-200 dark:border-[#EF444440] shadow-red-100' : 'bg-gray-50 dark:bg-[#1c2a47] text-gray-300 border-gray-100 dark:border-[#1e3054] opacity-40',
    campaign: active ? 'bg-campaign-primary text-white border-campaign-primary shadow-campaign-primary/20' : 'bg-gray-50 dark:bg-[#1c2a47] text-gray-300 border-gray-100 dark:border-[#1e3054] opacity-40'
  };

  return (
    <div className={`p-4 border-2 flex items-center justify-between transition-all duration-500 rounded-2xl ${colors[color]} ${active ? 'shadow-lg scale-[1.02]' : ''}`}>
       <span className="text-[10px] font-black uppercase tracking-widest">{label}</span>
       <div className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center font-black transition-colors ${active ? 'bg-white/20 border-white' : 'border-gray-200 dark:border-[#1e3054]'}`}>
          {active ? '\u2713' : ''}
       </div>
    </div>
  );
}

function SocialIconButton({ icon, url }: { icon: React.ReactNode; url: string }) {
  return (
    <a
      href={url.startsWith('http') ? url : `https://${url}`}
      target="_blank"
      rel="noopener noreferrer"
      className="w-14 h-14 bg-white dark:bg-[#1c2a47] border border-gray-100 dark:border-[#1e3054] rounded-2xl flex items-center justify-center text-campaign-primary hover:bg-campaign-primary dark:hover:bg-[#4A7AE5] hover:text-white hover:shadow-xl hover:-translate-y-1.5 transition-all duration-300 shadow-sm"
    >
      {icon}
    </a>
  );
}
