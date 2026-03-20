"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavbarTabs() {
  const pathname = usePathname();

  const tabs = [
    { name: 'General', href: '/dashboard' },
    { name: 'Senado', href: '/dashboard/senado' },
    { name: 'Camara', href: '/dashboard/camara' },
    { name: 'Diputados', href: '/dashboard/diputados' },
    { name: 'Concejales', href: '/dashboard/concejales' },
    { name: 'Ediles', href: '/dashboard/ediles' },
  ];

  return (
    <div className="w-full flex items-center space-x-2 p-1.5 bg-white/60 dark:bg-[#0f1729] rounded-2xl border border-gray-200/60 dark:border-[#1e3054] shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] mb-8 overflow-x-auto no-scrollbar">
      {tabs.map((tab) => {
        const isActive = pathname === tab.href;
        return (
          <Link
            key={tab.name}
            href={tab.href}
            className={`relative px-6 py-3 rounded-xl text-sm font-black transition-all duration-200 whitespace-nowrap ${
              isActive
                ? 'text-campaign-primary dark:text-[#4A7AE5] bg-white dark:bg-[#162036] shadow-md ring-1 ring-black/5 dark:ring-[#2a4170]'
                : 'text-campaign-text-sec dark:text-slate-400 hover:text-campaign-primary dark:hover:text-[#4A7AE5] active:scale-95'
            }`}
          >
            {tab.name}
          </Link>
        );
      })}
    </div>
  );
}
