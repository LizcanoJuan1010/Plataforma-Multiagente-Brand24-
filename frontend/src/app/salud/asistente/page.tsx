"use client";
import React, { useState, useEffect, useRef } from "react";
import { Card } from "@/components/ui/card";
import { Send, Bot, User, FileText, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { apiUrl } from "@/lib/apiBase";

export default function AsistenteSalud() {
  const [messages, setMessages] = useState<{role: 'user' | 'assistant', content: string}[]>([
    { role: "assistant", content: "👋 Hola. Soy SALUD360, tu mesa de consulta médica virtual y orquestador integral. ¿Con quién tengo el gusto hoy y qué síntomas o consultas de salud deseas revisar?" }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const endOfMessagesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const handleSend = async () => {
    if(!input.trim()) return;
    const userMsg = input.trim();
    setInput("");
    setMessages(prev => [...prev, {role: "user", content: userMsg}]);
    setLoading(true);

    try {
      const res = await fetch(apiUrl("/api/chat"), {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({
          agent_id: "salud_360",
          message: userMsg,
          history: messages.slice(-10) // Mandamos historial corto
        })
      });
      const data = await res.json();
      if(data.response) {
        setMessages(prev => [...prev, {role: "assistant", content: data.response}]);
      } else {
        setMessages(prev => [...prev, {role: "assistant", content: "Error procesando la solicitud."}]);
      }
    } catch(err) {
      console.error(err);
      setMessages(prev => [...prev, {role: "assistant", content: "Hubo un error de conexión con SALUD360."}]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 max-w-5xl mx-auto h-[calc(100vh-80px)] flex flex-col">
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-emerald-400 flex items-center gap-3">
          <Bot className="w-8 h-8" /> Mesa de Consulta Virtual: Salud360
        </h1>
        <p className="text-slate-400">Orquestador de agentes médicos especialistas y guía en el sistema de salud.</p>
      </div>

      <Card className="flex-1 overflow-hidden flex flex-col bg-slate-900 border-slate-800">
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((msg, idx) => (
            <div key={idx} className={`flex gap-3 max-w-[85%] ${msg.role === 'user' ? 'ml-auto flex-row-reverse' : ''}`}>
              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${msg.role === 'user' ? 'bg-blue-600' : 'bg-emerald-600'}`}>
                {msg.role === 'user' ? <User size={16}/> : <Bot size={16}/>}
              </div>
              <div className={`p-4 rounded-2xl whitespace-pre-wrap ${msg.role === 'user' ? 'bg-blue-600/20 text-blue-50' : 'bg-slate-800 text-slate-200'}`}>
                {msg.content}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex gap-3 max-w-[85%]">
               <div className="w-8 h-8 rounded-full bg-emerald-600 flex items-center justify-center shrink-0">
                <Bot size={16}/>
              </div>
              <div className="p-4 rounded-2xl bg-slate-800 flex items-center gap-2 text-emerald-400">
                <Loader2 className="w-4 h-4 animate-spin" /> Consultando panel médico...
              </div>
            </div>
          )}
          <div ref={endOfMessagesRef} />
        </div>

        <div className="p-4 bg-slate-950 border-t border-slate-800">
          <div className="flex gap-2 relative">
            <input 
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSend()}
              placeholder="Describe tus síntomas, pregunta sobre medicamentos o usa /comandos..."
              className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-slate-200 focus:outline-none focus:border-emerald-500"
            />
            <button 
              onClick={handleSend}
              disabled={loading || !input.trim()}
              className="bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl px-6 py-3 transition-colors disabled:opacity-50 flex items-center justify-center"
            >
              <Send size={20} />
            </button>
          </div>
        </div>
      </Card>
    </div>
  );
}
