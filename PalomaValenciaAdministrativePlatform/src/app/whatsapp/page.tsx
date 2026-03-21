"use client";

import { QRConnector } from "@/components/whatsapp/QRConnector";
import { Send, AlertTriangle, Bot, Shield, Eye, BarChart3 } from "lucide-react";
import Link from "next/link";

const quickActions = [
  { href: "/whatsapp/canal-directo", icon: Send, label: "Canal Directo", description: "Mensajeria directa con actores politicos", color: "#3B82F6" },
  { href: "/alertas", icon: AlertTriangle, label: "Centro de Alertas", description: "Centro de inteligencia y alertas en tiempo real", color: "#EF4444" },
  { href: "/whatsapp/chatbot", icon: Bot, label: "Chatbot", description: "Chatbot ciudadano con IA", color: "#25D366" },
  { href: "/whatsapp/compliance", icon: Shield, label: "Legal", description: "Cumplimiento normativo Ley 996", color: "#7C3AED" },
  { href: "/whatsapp/monitoreo", icon: Eye, label: "Monitoreo", description: "Monitoreo de grupos politicos", color: "#F59E0B" },
  { href: "/whatsapp/encuestas", icon: BarChart3, label: "Encuestas", description: "Encuestas por WhatsApp", color: "#10B981" },
];

export default function WhatsAppDashboardPage() {
  return (
    <div className="max-w-6xl mx-auto space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl md:text-3xl font-black text-campaign-text dark:text-white tracking-tight">
          WhatsApp Hub
        </h1>
        <p className="text-sm text-campaign-text-sec dark:text-slate-400 mt-1">
          Conecta tu WhatsApp y accede a todas las herramientas de comunicacion
        </p>
      </div>

      {/* QR Connection */}
      <div className="max-w-md">
        <QRConnector />
      </div>

      {/* Quick Actions Grid */}
      <div>
        <h2 className="text-sm font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 flex items-center mb-4">
          <span className="w-8 h-[2px] bg-campaign-primary dark:bg-[#4A7AE5] mr-3 rounded-full"></span>
          Herramientas
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.href}
                href={action.href}
                className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6 hover:shadow-xl hover:scale-[1.02] transition-all group"
              >
                <div className="flex items-center gap-3 mb-3">
                  <div
                    className="w-10 h-10 rounded-2xl flex items-center justify-center"
                    style={{ backgroundColor: `${action.color}15` }}
                  >
                    <Icon size={20} style={{ color: action.color }} />
                  </div>
                  <h3 className="font-black text-campaign-text dark:text-white group-hover:text-campaign-primary dark:group-hover:text-[#4A7AE5] transition-colors">
                    {action.label}
                  </h3>
                </div>
                <p className="text-xs text-campaign-text-sec dark:text-slate-400">
                  {action.description}
                </p>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
