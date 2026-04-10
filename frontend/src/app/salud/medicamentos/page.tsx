"use client";
import React, { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Pill, Filter, CheckCircle2, Clock } from "lucide-react";
import { apiUrl } from "@/lib/apiBase";

export default function MedicamentosDashboard() {
  const [meds, setMeds] = useState<any[]>([]);

  useEffect(() => {
    fetch(apiUrl("/api/salud/medications"))
      .then(r => r.json())
      .then(data => {
        if(Array.isArray(data)) setMeds(data);
      })
      .catch(console.error);
  }, []);

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-red-400 to-rose-300">
            Control de Medicamentos
          </h1>
          <p className="text-slate-400 mt-2">Seguimiento de adherencia, recetas activas e interacciones clínicas.</p>
        </div>
        <button className="bg-red-600 hover:bg-red-500 px-4 py-2 rounded-lg text-white font-medium flex items-center gap-2 transition-colors">
          <Pill size={20} />
          Agregar Tratamiento
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
         {meds.length === 0 ? (
           <div className="col-span-full p-12 text-center text-slate-500 border border-slate-800 border-dashed rounded-2xl">
             <Pill className="w-12 h-12 opacity-50 mx-auto mb-4" />
             No hay medicamentos registrados actualmente.
           </div>
         ) : (
           meds.map((med, i) => (
             <Card key={i} className={`bg-slate-900 border ${med.active ? 'border-red-500/30' : 'border-slate-800 opacity-70'} relative overflow-hidden transition-all hover:shadow-lg hover:shadow-red-500/10`}>
                {med.active && <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-red-500 to-rose-400"></div>}
                <CardContent className="p-6">
                   <div className="flex justify-between items-start">
                     <div>
                       <h3 className="text-xl font-bold text-slate-200">{med.medication}</h3>
                       <p className="text-sm text-slate-400 mt-1">Dosis: {med.dosage}</p>
                     </div>
                     {med.active ? (
                       <span className="flex items-center gap-1 text-xs text-emerald-400 bg-emerald-400/10 px-2 py-1 rounded-full border border-emerald-400/20">
                         <CheckCircle2 size={12}/> Activo
                       </span>
                     ) : (
                       <span className="flex items-center gap-1 text-xs text-slate-400 bg-slate-800 px-2 py-1 rounded-full">
                         <Filter size={12}/> Suspendido
                       </span>
                     )}
                   </div>
                   
                   <div className="mt-6 bg-slate-950 rounded-xl p-4 border border-slate-800 flex items-center justify-between">
                     <div className="flex items-center gap-3">
                       <Clock className="text-red-400 w-5 h-5"/>
                       <div>
                         <p className="text-xs text-slate-500 font-medium">Frecuencia</p>
                         <p className="text-sm text-slate-300">{med.frequency}</p>
                       </div>
                     </div>
                     <div className="text-right">
                        <p className="text-xs text-slate-500 font-medium">Paciente</p>
                        <p className="text-sm text-slate-300 uppercase truncate max-w-[80px]">{med.patient_id}</p>
                     </div>
                   </div>
                </CardContent>
             </Card>
           ))
         )}
      </div>
    </div>
  );
}
