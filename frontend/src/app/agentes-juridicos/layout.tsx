"use client";

import { useState } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { BottomNav } from "@/components/layout/BottomNav";
import { AgentesJuridicosTabNav } from "@/components/agentes-juridicos/AgentesJuridicosTabNav";

export default function AgentesJuridicosLayout({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  return (
    <div className="min-h-screen bg-campaign-bg dark:bg-[#080E1A] flex font-sans relative">
      <Sidebar isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} collapsed={sidebarCollapsed} />
      <div className={`flex flex-col flex-1 min-h-screen relative w-full overflow-hidden ${sidebarCollapsed ? "lg:ml-0" : "lg:ml-64"}`}>
        <Topbar onMenuToggle={() => setIsSidebarOpen(true)} sidebarCollapsed={sidebarCollapsed} onSidebarToggle={() => setSidebarCollapsed(!sidebarCollapsed)} />
        {/* Tab navigation */}
        <AgentesJuridicosTabNav />
        {/* Content */}
        <main className="flex-1 overflow-y-auto pb-28 lg:pb-0 p-4 md:p-6">
          {children}
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
