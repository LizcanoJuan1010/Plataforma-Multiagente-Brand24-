"use client";

import { useState } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { AgentesJuridicosTabNav } from "@/components/agentes-juridicos/AgentesJuridicosTabNav";
import { Menu, Scale } from "lucide-react";

export default function AgentesJuridicosLayout({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-campaign-bg dark:bg-[#080E1A] flex font-sans relative">
      <Sidebar isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} />
      <div className="flex flex-col flex-1 min-h-screen relative w-full overflow-hidden lg:ml-64">
        {/* Mobile header */}
        <header className="lg:hidden p-4 bg-[#0a1228] text-white flex items-center justify-between sticky top-0 z-30 shadow-md">
          <button onClick={() => setIsSidebarOpen(true)} className="p-2 hover:bg-white/10 rounded-lg">
            <Menu size={24} />
          </button>
          <h2 className="font-black text-sm tracking-tighter uppercase flex items-center gap-2">
            <Scale size={16} className="text-campaign-yellow" />
            Agentes Juridicos <span className="text-[#F2C94C]">PV</span>
          </h2>
          <div className="w-10" />
        </header>
        {/* Tab navigation */}
        <AgentesJuridicosTabNav />
        {/* Content */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
