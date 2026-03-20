"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Smartphone, Send, AlertTriangle, Bot, Shield, Eye, BarChart3,
} from "lucide-react";

const tabs = [
  { href: "/whatsapp", icon: Smartphone, label: "Conexion", exact: true },
  { href: "/whatsapp/canal-directo", icon: Send, label: "Canal Directo" },
  { href: "/whatsapp/war-room", icon: AlertTriangle, label: "War Room" },
  { href: "/whatsapp/chatbot", icon: Bot, label: "Chatbot" },
  { href: "/whatsapp/compliance", icon: Shield, label: "Legal" },
  { href: "/whatsapp/monitoreo", icon: Eye, label: "Monitoreo" },
  { href: "/whatsapp/encuestas", icon: BarChart3, label: "Encuestas" },
];

export function WhatsAppTabNav() {
  const pathname = usePathname();

  return (
    <div className="px-4 pt-4 pb-2">
      <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide bg-white/60 dark:bg-[#0f1729] p-1.5 rounded-2xl border border-gray-100 dark:border-[#1e3054]">
        {tabs.map((tab) => {
          const isActive = tab.exact
            ? pathname === tab.href
            : pathname.startsWith(tab.href);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all duration-200 ${
                isActive
                  ? "bg-gradient-to-r from-campaign-primary to-campaign-medium text-white shadow-sm"
                  : "text-campaign-text-sec dark:text-slate-400 hover:text-campaign-primary dark:hover:text-white hover:bg-white dark:hover:bg-[#162036]"
              }`}
            >
              <Icon size={14} className={isActive ? "text-campaign-yellow" : ""} />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
