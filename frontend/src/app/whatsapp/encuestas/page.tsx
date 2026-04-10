"use client";

import { useState, useEffect } from "react";
import { BarChart3, Plus, Send, Users, Clock, CheckCircle2, X } from "lucide-react";
import { createPollAction, getPollResultsAction } from "@/lib/whatsappActions";
import { toast } from "sonner";
import type { PollResult } from "@/types/whatsapp";
import { apiUrl } from "@/lib/apiBase";

export default function EncuestasPage() {
  const [showCreator, setShowCreator] = useState(false);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [recipients, setRecipients] = useState("");
  const [sending, setSending] = useState(false);
  const [polls, setPolls] = useState<Array<{ pollId: string; question: string; options: string[]; createdAt: string; status: string }>>([]);
  const [selectedPollId, setSelectedPollId] = useState("");
  const [pollResults, setPollResults] = useState<PollResult | null>(null);

  useEffect(() => {
    loadPolls();
  }, []);

  useEffect(() => {
    if (!selectedPollId) return;
    loadResults(selectedPollId);
  }, [selectedPollId]);

  const loadPolls = async () => {
    try {
      const res = await fetch(apiUrl("/api/whatsapp/polls"));
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) setPolls(data);
      }
    } catch {
      // ignore
    }
  };

  const loadResults = async (pollId: string) => {
    const data = await getPollResultsAction(pollId);
    if (data) setPollResults(data as PollResult);
  };

  const addOption = () => {
    if (options.length < 12) setOptions([...options, ""]);
  };

  const removeOption = (index: number) => {
    if (options.length > 2) setOptions(options.filter((_, i) => i !== index));
  };

  const updateOption = (index: number, value: string) => {
    const updated = [...options];
    updated[index] = value;
    setOptions(updated);
  };

  const handleSend = async () => {
    if (!question.trim()) { toast.error("Ingresa una pregunta"); return; }
    const validOptions = options.filter(o => o.trim());
    if (validOptions.length < 2) { toast.error("Minimo 2 opciones"); return; }
    const recipientList = recipients.split(/[\n,;]+/).map(r => r.trim()).filter(Boolean);
    if (recipientList.length === 0) { toast.error("Agrega al menos un destinatario"); return; }

    setSending(true);
    try {
      const result = await createPollAction(question.trim(), validOptions, recipientList);
      if (result.success) {
        toast.success(`Encuesta enviada a ${recipientList.length} destinatario(s)`);
        setShowCreator(false);
        setQuestion("");
        setOptions(["", ""]);
        setRecipients("");
        loadPolls();
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Error enviando encuesta");
    } finally {
      setSending(false);
    }
  };

  const maxVotes = pollResults ? Math.max(...Object.values(pollResults.results || {}), 1) : 1;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black text-campaign-text dark:text-white flex items-center gap-2">
            <BarChart3 size={20} className="text-campaign-primary dark:text-[#4A7AE5]" />
            Encuestas WhatsApp
          </h1>
          <p className="text-xs text-campaign-text-sec dark:text-slate-400 mt-1">
            Crear y distribuir encuestas nativas de WhatsApp
          </p>
        </div>
        <button
          onClick={() => setShowCreator(!showCreator)}
          className="flex items-center gap-2 px-4 py-2 bg-campaign-primary dark:bg-[#4A7AE5] text-white rounded-xl text-xs font-bold hover:opacity-90 transition-opacity"
        >
          <Plus size={14} />
          Nueva Encuesta
        </button>
      </div>

      {/* Poll Creator */}
      {showCreator && (
        <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6 space-y-5">
          <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 flex items-center">
            <span className="w-8 h-[2px] bg-campaign-primary dark:bg-[#4A7AE5] mr-3 rounded-full"></span>
            Crear Encuesta
          </h3>

          {/* Question */}
          <div>
            <label className="text-xs font-bold text-campaign-text dark:text-white mb-2 block">Pregunta</label>
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value.slice(0, 256))}
              placeholder="Escribe la pregunta de tu encuesta..."
              className="w-full px-4 py-3 bg-gray-50/50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] rounded-2xl text-sm text-campaign-text dark:text-white placeholder-campaign-text-sec/50 dark:placeholder-slate-500 focus:ring-4 focus:ring-campaign-primary/10 dark:focus:ring-[#4A7AE5]/20 transition-all"
            />
            <p className="text-[10px] text-campaign-text-sec/50 mt-1 text-right">{question.length}/256</p>
          </div>

          {/* Options */}
          <div>
            <label className="text-xs font-bold text-campaign-text dark:text-white mb-2 block">Opciones ({options.length}/12)</label>
            <div className="space-y-2">
              {options.map((opt, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-xs font-bold text-campaign-text-sec w-6 text-center">{i + 1}.</span>
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) => updateOption(i, e.target.value.slice(0, 100))}
                    placeholder={`Opcion ${i + 1}`}
                    className="flex-1 px-4 py-2.5 bg-gray-50/50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] rounded-xl text-sm text-campaign-text dark:text-white placeholder-campaign-text-sec/50 dark:placeholder-slate-500"
                  />
                  {options.length > 2 && (
                    <button onClick={() => removeOption(i)} className="p-2 text-campaign-text-sec/50 hover:text-campaign-red transition-colors">
                      <X size={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {options.length < 12 && (
              <button onClick={addOption} className="mt-2 text-xs font-bold text-campaign-primary dark:text-[#4A7AE5] hover:underline flex items-center gap-1">
                <Plus size={12} /> Agregar opcion
              </button>
            )}
          </div>

          {/* Recipients */}
          <div>
            <label className="text-xs font-bold text-campaign-text dark:text-white mb-2 block">
              <Users size={12} className="inline mr-1" />
              Destinatarios (numeros separados por coma o nueva linea)
            </label>
            <textarea
              value={recipients}
              onChange={(e) => setRecipients(e.target.value)}
              placeholder="573001234567&#10;573009876543&#10;573005551234"
              rows={4}
              className="w-full px-4 py-3 bg-gray-50/50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] rounded-2xl text-sm text-campaign-text dark:text-white placeholder-campaign-text-sec/50 dark:placeholder-slate-500 focus:ring-4 focus:ring-campaign-primary/10 dark:focus:ring-[#4A7AE5]/20 transition-all resize-none"
            />
            <p className="text-[10px] text-campaign-text-sec/50 mt-1">
              {recipients.split(/[\n,;]+/).filter(r => r.trim()).length} destinatario(s) · Delay de 3s entre envios
            </p>
          </div>

          {/* Preview */}
          <div className="bg-[#25D366]/5 dark:bg-[#25D366]/10 border border-[#25D366]/20 rounded-2xl p-4">
            <p className="text-[10px] font-black uppercase tracking-wider text-[#25D366] mb-2">Vista previa WhatsApp</p>
            <p className="text-sm font-bold text-campaign-text dark:text-white mb-2">{question || "Tu pregunta aqui..."}</p>
            <div className="space-y-1">
              {options.filter(o => o.trim()).map((opt, i) => (
                <div key={i} className="flex items-center gap-2 text-xs text-campaign-text-sec dark:text-slate-400">
                  <div className="w-4 h-4 rounded-full border-2 border-[#25D366]/40" />
                  {opt}
                </div>
              ))}
            </div>
          </div>

          {/* Send */}
          <div className="flex justify-end">
            <button
              onClick={handleSend}
              disabled={sending}
              className="flex items-center gap-2 px-6 py-3 bg-[#25D366] text-white rounded-2xl text-sm font-bold hover:bg-[#20bd5a] transition-colors disabled:opacity-50"
            >
              <Send size={14} />
              {sending ? "Enviando..." : "Enviar Encuesta"}
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Poll List */}
        <div className="lg:col-span-2 bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] overflow-hidden">
          <div className="p-4 border-b border-gray-100 dark:border-[#1e3054]">
            <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500">
              Encuestas ({polls.length})
            </h3>
          </div>
          <div className="max-h-[500px] overflow-y-auto divide-y divide-gray-50 dark:divide-[#1e3054]">
            {polls.length === 0 ? (
              <div className="p-8 text-center">
                <BarChart3 size={32} className="mx-auto text-campaign-text-sec/30 mb-3" />
                <p className="text-sm text-campaign-text-sec dark:text-slate-400">Sin encuestas</p>
                <p className="text-xs text-campaign-text-sec/50 dark:text-slate-500 mt-1">
                  Crea tu primera encuesta para comenzar
                </p>
              </div>
            ) : polls.map((poll) => (
              <button
                key={poll.pollId}
                onClick={() => setSelectedPollId(poll.pollId)}
                className={`w-full text-left p-4 hover:bg-gray-50 dark:hover:bg-[#1c2a47] transition-colors ${
                  selectedPollId === poll.pollId ? "bg-gray-50 dark:bg-[#1c2a47]" : ""
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-bold text-campaign-text dark:text-white line-clamp-1">{poll.question}</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                    poll.status === "active"
                      ? "bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400"
                      : "bg-gray-100 dark:bg-[#1c2a47] text-campaign-text-sec dark:text-slate-400"
                  }`}>
                    {poll.status === "active" ? "Activa" : "Cerrada"}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[10px] text-campaign-text-sec/50 dark:text-slate-500">
                  <span className="flex items-center gap-1">
                    <Clock size={10} />
                    {poll.createdAt ? new Date(poll.createdAt).toLocaleDateString("es-CO") : "—"}
                  </span>
                  <span>{poll.options?.length || 0} opciones</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Results Detail */}
        <div className="lg:col-span-3 bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
          {selectedPollId && pollResults ? (
            <div className="space-y-6">
              <div>
                <h3 className="text-lg font-black text-campaign-text dark:text-white mb-2">
                  {pollResults.meta?.question || "Encuesta"}
                </h3>
                <div className="flex items-center gap-4 text-xs text-campaign-text-sec dark:text-slate-400">
                  <span className="flex items-center gap-1">
                    <CheckCircle2 size={12} className="text-[#25D366]" />
                    {pollResults.totalVotes || 0} votos
                  </span>
                  <span className="flex items-center gap-1">
                    <Users size={12} />
                    {pollResults.totalRecipients || 0} destinatarios
                  </span>
                  {pollResults.totalRecipients > 0 && (
                    <span className="text-campaign-primary dark:text-[#4A7AE5] font-bold">
                      {Math.round(((pollResults.totalVotes || 0) / pollResults.totalRecipients) * 100)}% respuesta
                    </span>
                  )}
                </div>
              </div>

              {/* Results bars */}
              <div className="space-y-3">
                {Object.entries(pollResults.results || {}).map(([option, count]) => {
                  const percent = pollResults.totalVotes > 0 ? Math.round((count / pollResults.totalVotes) * 100) : 0;
                  return (
                    <div key={option}>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm font-bold text-campaign-text dark:text-white">{option}</span>
                        <span className="text-xs font-bold text-campaign-text-sec dark:text-slate-400">
                          {count} ({percent}%)
                        </span>
                      </div>
                      <div className="h-8 bg-gray-100 dark:bg-[#0f1729] rounded-xl overflow-hidden relative">
                        <div
                          className="h-full bg-gradient-to-r from-campaign-primary to-campaign-medium dark:from-[#4A7AE5] dark:to-[#6B9AFF] rounded-xl transition-all duration-500"
                          style={{ width: `${(count / maxVotes) * 100}%` }}
                        />
                        <span className="absolute inset-0 flex items-center px-3 text-xs font-bold text-white mix-blend-difference">
                          {option}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Recent votes */}
              {pollResults.votes && pollResults.votes.length > 0 && (
                <div>
                  <h4 className="text-xs font-black uppercase tracking-wider text-campaign-text-sec/60 dark:text-slate-500 mb-3">
                    Ultimos votos
                  </h4>
                  <div className="space-y-2 max-h-40 overflow-y-auto">
                    {pollResults.votes.slice(-10).reverse().map((vote, i) => (
                      <div key={i} className="flex items-center justify-between text-xs bg-gray-50 dark:bg-[#0f1729] px-3 py-2 rounded-xl border border-gray-100 dark:border-[#1e3054]">
                        <span className="text-campaign-text-sec dark:text-slate-400">{vote.voter}</span>
                        <span className="font-bold text-campaign-primary dark:text-[#4A7AE5]">{vote.selected?.join(", ")}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-center h-full min-h-[400px]">
              <div className="text-center">
                <BarChart3 size={48} className="mx-auto text-campaign-text-sec/20 mb-4" />
                <p className="text-campaign-text-sec dark:text-slate-400 font-bold">Selecciona una encuesta</p>
                <p className="text-xs text-campaign-text-sec/50 dark:text-slate-500 mt-1">para ver los resultados</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
