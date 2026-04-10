"use client";
import React, { useState } from "react";
import { useSession } from "next-auth/react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import {
  Activity, Pill, CalendarDays, Stethoscope, Users,
  MessageSquareText, Heart, Clock, FileWarning,
  Utensils, Droplets, Flame, Watch
} from "lucide-react";
import Link from "next/link";
import { useWearableStream } from "@/hooks/useWearableStream";
import { AlertsPanel } from "@/components/salud/AlertsPanel";

export default function SaludDashboard() {
  const { data: session } = useSession();
  const userId = session?.user?.email || "";
  const { samples, alerts, status, setAlerts } = useWearableStream(userId);
  const hr = samples["heart_rate"]?.value ?? samples["heart_rate_resting"]?.value ?? null;
  const bpSys = samples["blood_pressure_systolic"]?.value ?? null;
  const bpDia = samples["blood_pressure_diastolic"]?.value ?? null;

  // Rich Mock Data for the Dashboard Landing
  const upcomingAppointments = [
    { id: 1, doc: "Dr. Carlos G. (Cardiología)", date: "Mañana, 09:00 AM", status: "Confirmada", color: "border-blue-500/50" },
    { id: 2, doc: "Dra. Elvira M. (Endocrinología)", date: "Jueves 14, 11:30 AM", status: "Por confirmar", color: "border-orange-500/50" }
  ];

  const pendingExams = [
    { id: 1, title: "Perfil Lipídico Completo", date: "Ayer", status: "Resultados listos", urgency: "Normal" },
    { id: 2, title: "Ecocardiograma Transtorácico", date: "Hace 3 días", status: "Pendiente revisión médica", urgency: "Alta" }
  ];

  const nutritionLog = {
    calories: 1450,
    goal: 2100,
    meals: [
      { name: "Desayuno", desc: "Avena con chía y frutos rojos", kcal: 320 },
      { name: "Almuerzo", desc: "Salmón a la plancha c/ quinoa", kcal: 540 },
      { name: "Cena", desc: "Pendiente...", kcal: 0 }
    ],
    waterMl: 1200,
    waterGoalMl: 2500
  };

  const navCards = [
    { title: "Pacientes", icon: Users, href: "/salud/pacientes", color: "text-blue-500", bg: "bg-blue-500/10 hover:bg-blue-500/20" },
    { title: "IA Médica", icon: MessageSquareText, href: "/salud/asistente", color: "text-emerald-500", bg: "bg-emerald-500/10 hover:bg-emerald-500/20" },
    { title: "Wearables", icon: Watch, href: "/salud/wearables", color: "text-teal-400", bg: "bg-teal-500/10 hover:bg-teal-500/20" },
    { title: "Exámenes", icon: Activity, href: "/salud/examenes", color: "text-purple-500", bg: "bg-purple-500/10 hover:bg-purple-500/20" },
    { title: "Citas", icon: CalendarDays, href: "/salud/citas", color: "text-orange-500", bg: "bg-orange-500/10 hover:bg-orange-500/20" },
    { title: "Medicinas", icon: Pill, href: "/salud/medicamentos", color: "text-red-500", bg: "bg-red-500/10 hover:bg-red-500/20" },
  ];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* HEADER HERO */}
      <div className="flex justify-between items-start bg-gradient-to-tr from-slate-900 to-[#051f16] p-6 rounded-2xl border border-emerald-900/50 shadow-xl overflow-hidden relative">
        <div className="relative z-10">
          <h1 className="text-3xl font-black bg-clip-text text-transparent bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-300">
            Salud360 Integral
          </h1>
          <p className="text-emerald-200/70 mt-2 font-medium">Panel de control unificado: Clínico, Físico y Nutricional.</p>
          <div className="flex items-center gap-4 mt-4 text-xs font-semibold">
            <span className="flex items-center gap-1.5 bg-rose-500/20 text-rose-300 px-3 py-1.5 rounded-full border border-rose-500/30">
              <Heart size={14} className={status === "open" ? "animate-pulse" : ""} />
              Ritmo: {hr !== null ? `${Math.round(hr)} bpm` : "—"}
            </span>
            <span className="flex items-center gap-1.5 bg-blue-500/20 text-blue-300 px-3 py-1.5 rounded-full border border-blue-500/30">
              <Activity size={14} />
              Presión: {bpSys !== null && bpDia !== null ? `${Math.round(bpSys)}/${Math.round(bpDia)}` : "—"}
            </span>
            {status === "open" && (
              <span className="flex items-center gap-1.5 text-[10px] text-emerald-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /> live
              </span>
            )}
          </div>
        </div>
        <div className="relative z-10 flex items-center gap-3">
          {userId && (
            <AlertsPanel userId={userId} liveAlerts={alerts} setLiveAlerts={setAlerts} />
          )}
        </div>
        <Stethoscope className="w-24 h-24 text-emerald-500/20 absolute -right-4 -bottom-4 transform rotate-12" />
      </div>

      {/* QUICK NAV HORIZONTAL */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
        {navCards.map((item, idx) => {
          const Icon = item.icon;
          return (
            <Link href={item.href} key={idx}>
              <div className={`flex flex-col items-center justify-center p-4 rounded-2xl border border-slate-800 transition-all cursor-pointer group ${item.bg}`}>
                <Icon className={`w-8 h-8 mb-2 group-hover:scale-110 transition-transform ${item.color}`} />
                <span className="text-sm font-semibold text-slate-300">{item.title}</span>
              </div>
            </Link>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* COLUMNA 1: CITAS Y RESULTADOS */}
        <div className="space-y-6 lg:col-span-2">
           <Card className="bg-slate-900/40 border-slate-800 backdrop-blur-md">
             <CardHeader className="pb-3 flex flex-row items-center justify-between">
                <CardTitle className="text-lg flex items-center gap-2 text-slate-200"><CalendarDays className="text-orange-400"/> Próximas Citas Médicas</CardTitle>
                <Link href="/salud/citas" className="text-xs text-emerald-400 hover:text-emerald-300 font-medium">Ver Agenda Completa &rarr;</Link>
             </CardHeader>
             <CardContent className="grid gap-4">
               {upcomingAppointments.map(appt => (
                 <div key={appt.id} className={`flex items-start justify-between p-4 rounded-xl bg-slate-950 border-l-[3px] ${appt.color} border-y border-r border-y-slate-800 border-r-slate-800`}>
                   <div>
                     <h4 className="font-bold text-slate-200">{appt.doc}</h4>
                     <p className="text-sm text-slate-400 mt-1 flex items-center gap-1.5"><Clock size={14}/> {appt.date}</p>
                   </div>
                   <span className="text-xs font-semibold px-2.5 py-1 bg-slate-800 rounded-md text-slate-300 flex items-center gap-1.5">
                     <span className={`w-2 h-2 rounded-full ${appt.status === 'Confirmada' ? 'bg-emerald-400' : 'bg-orange-400'}`}></span>
                     {appt.status}
                   </span>
                 </div>
               ))}
             </CardContent>
           </Card>

           <Card className="bg-slate-900/40 border-slate-800 backdrop-blur-md">
             <CardHeader className="pb-3 flex flex-row items-center justify-between">
                <CardTitle className="text-lg flex items-center gap-2 text-slate-200"><FileWarning className="text-purple-400"/> Resultados y Alertas</CardTitle>
                <Link href="/salud/examenes" className="text-xs text-purple-400 hover:text-purple-300 font-medium">Ver Historial Diagnóstico &rarr;</Link>
             </CardHeader>
             <CardContent className="grid gap-4">
               {pendingExams.map(exam => (
                 <div key={exam.id} className="flex justify-between items-center p-3.5 rounded-xl bg-slate-800/30 hover:bg-slate-800/50 transition-colors border border-slate-800/50">
                    <div className="flex items-center gap-3">
                       <div className={`p-2 rounded-lg ${exam.urgency === 'Alta' ? 'bg-rose-500/20 text-rose-400' : 'bg-blue-500/20 text-blue-400'}`}>
                         <Activity size={18} />
                       </div>
                       <div>
                         <h4 className="font-semibold text-slate-200 text-sm">{exam.title}</h4>
                         <p className="text-xs text-slate-400">{exam.status} • {exam.date}</p>
                       </div>
                    </div>
                    <button className="text-slate-400 hover:text-white px-3 border-l border-slate-700 font-medium text-sm">Visualizar</button>
                 </div>
               ))}
             </CardContent>
           </Card>
        </div>

        {/* COLUMNA 2: REGISTRO ALIMENTICIO / ESTILO DE VIDA */}
        <div className="space-y-6">
           <Card className="bg-slate-900/40 border-slate-800 backdrop-blur-md h-full">
             <CardHeader className="pb-3 border-b border-slate-800">
                <CardTitle className="text-lg flex items-center gap-2 text-slate-200"><Utensils className="text-green-400"/> Registro Alimenticio</CardTitle>
             </CardHeader>
             <CardContent className="pt-6">
               {/* Calorías Chart */}
               <div className="mb-6 relative">
                 <div className="flex justify-between items-end mb-2">
                    <span className="text-sm font-semibold text-slate-400">Calorías Consumidas</span>
                    <span className="text-lg font-black text-slate-200">{nutritionLog.calories} <span className="text-sm text-slate-500 font-medium">/ {nutritionLog.goal} kcal</span></span>
                 </div>
                 <div className="w-full bg-slate-800 rounded-full h-3 overflow-hidden border border-slate-700">
                    <div className="bg-gradient-to-r from-green-400 to-emerald-300 h-full rounded-full" style={{ width: `${(nutritionLog.calories / nutritionLog.goal) * 100}%` }}></div>
                 </div>
               </div>

               {/* Water Chart */}
               <div className="mb-8">
                 <div className="flex justify-between items-end mb-2">
                    <span className="text-sm font-semibold text-slate-400 flex items-center gap-1.5"><Droplets size={14} className="text-blue-400"/> Hidratación</span>
                    <span className="text-sm font-bold text-blue-300">{nutritionLog.waterMl}ml <span className="text-slate-500">/ {nutritionLog.waterGoalMl}ml</span></span>
                 </div>
                 <div className="w-full bg-slate-800 rounded-full h-2.5 overflow-hidden">
                    <div className="bg-blue-400 h-full rounded-full" style={{ width: `${(nutritionLog.waterMl / nutritionLog.waterGoalMl) * 100}%` }}></div>
                 </div>
               </div>

               {/* Meals list */}
               <div className="space-y-3">
                 <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-3">
                   <Flame size={14} className="text-orange-500"/> Registro del Día
                 </h4>
                 {nutritionLog.meals.map((meal, idx) => (
                   <div key={idx} className="flex justify-between items-center p-3 rounded-lg bg-slate-950/50 border border-slate-800">
                     <div className="max-w-[150px]">
                       <p className="text-xs font-bold text-slate-300">{meal.name}</p>
                       <p className="text-xs text-slate-500 truncate">{meal.desc}</p>
                     </div>
                     <span className={`text-xs font-black ${meal.kcal > 0 ? 'text-green-400' : 'text-slate-600'}`}>
                       {meal.kcal > 0 ? `${meal.kcal} kcal` : '--'}
                     </span>
                   </div>
                 ))}
               </div>

               <button className="w-full mt-6 py-2.5 bg-green-500/10 hover:bg-green-500/20 border border-green-500/20 text-green-400 rounded-xl font-semibold text-sm transition-colors">
                 + Añadir Comida / Bebida
               </button>
             </CardContent>
           </Card>
        </div>

      </div>
    </div>
  );
}
