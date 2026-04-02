"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AtSign, BarChart2, Search, Users, MessageSquare, Settings, TrendingUp, Newspaper, Mic, Target } from "lucide-react";

const tabs = [
  { href: "/redes-sociales", icon: AtSign, label: "Dashboard", exact: true },
  { href: "/redes-sociales/vision-general", icon: BarChart2, label: "Vision General" },
  { href: "/redes-sociales/menciones", icon: Search, label: "Menciones" },
  { href: "/redes-sociales/influencers", icon: Users, label: "Influencers" },
  { href: "/redes-sociales/engagement", icon: TrendingUp, label: "Engagement" },
  { href: "/redes-sociales/medios", icon: Newspaper, label: "Medios" },
  { href: "/redes-sociales/entrevistas", icon: Mic, label: "Entrevistas" },
  { href: "/redes-sociales/prediccion", icon: Target, label: "Predicción" },
  { href: "/redes-sociales/respuestas", icon: MessageSquare, label: "Respuestas" },
  { href: "/redes-sociales/configuracion", icon: Settings, label: "Config" },
];

interface RedesSocialesTabNavProps {
  pendingCount?: number;
}

export function RedesSocialesTabNav({ pendingCount = 0 }: RedesSocialesTabNavProps) {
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
              {tab.label === "Respuestas" && pendingCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-red-500 text-white text-[9px] flex items-center justify-center font-bold">
                  {pendingCount}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
