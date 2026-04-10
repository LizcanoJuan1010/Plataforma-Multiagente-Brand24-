"use client";
import React, { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { CalendarDays, Clock, MapPin, Plus } from "lucide-react";
import { apiUrl } from "@/lib/apiBase";

export default function CitasDashboard() {
  const [appointments, setAppointments] = useState<any[]>([]);

  useEffect(() => {
    fetch(apiUrl("/api/salud/appointments"))
      .then(r => r.json())
      .then(data => {
        if(Array.isArray(data)) setAppointments(data);
      })
      .catch(console.error);
  }, []);

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-orange-400 to-amber-300">
            Control de Citas Médicas
          </h1>
          <p className="text-slate-400 mt-2">Agenda, historial y recordatorios de atenciones médicas.</p>
        </div>
        <button className="bg-orange-600 hover:bg-orange-500 px-4 py-2 rounded-lg text-white font-medium flex items-center gap-2 transition-colors">
          <Plus size={20} />
          Agendar Cita
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {appointments.length === 0 ? (
          <div className="p-12 text-center text-slate-500 bg-slate-900 border border-slate-800 rounded-2xl">
             <CalendarDays className="w-12 h-12 opacity-50 mx-auto mb-4" />
             No hay citas médicas programadas.
           </div>
        ) : (
          appointments.map((appt, i) => (
            <Card key={i} className="bg-slate-900 border-slate-800 flex items-center p-4 gap-6 hover:bg-slate-800/50 transition-colors">
               <div className="flex flex-col items-center justify-center bg-slate-950 p-4 rounded-xl border border-slate-800 w-24 shrink-0">
                  <span className="text-orange-400 font-bold text-2xl">
                     {new Date(appt.date).getDate()}
                  </span>
                  <span className="text-slate-500 text-sm font-medium uppercase">
                     {new Date(appt.date).toLocaleString('es', { month: 'short' })}
                  </span>
               </div>
               
               <div className="flex-1">
                 <h3 className="text-lg font-bold text-slate-200">{appt.title}</h3>
                 <p className="text-slate-400 pt-1 font-medium">{appt.specialty} • Paciente: {appt.patient_id}</p>
                 <div className="flex items-center gap-4 mt-3 text-sm text-slate-500">
                    <div className="flex items-center gap-1"><Clock size={14}/> {new Date(appt.date).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</div>
                    <div className="flex items-center gap-1"><MapPin size={14}/> Centro Médico</div>
                 </div>
               </div>

               <div className="shrink-0 text-right">
                  <span className={`px-3 py-1 text-xs font-semibold rounded-full border ${appt.status === 'pending' ? 'bg-amber-500/10 text-amber-500 border-amber-500/20' : 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'}`}>
                    {appt.status.toUpperCase()}
                  </span>
               </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
