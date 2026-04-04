"use client";

import { useState } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { BottomNav } from "@/components/layout/BottomNav";
import { AstrologyAgentSidebar } from "@/components/astrologia/AstrologyAgentSidebar";

export default function AstrologiaLayout({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  return (
    <div className="min-h-screen bg-[#080E1A] flex font-sans relative">
      <Sidebar isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} collapsed={sidebarCollapsed} />
      <div className={`flex flex-col flex-1 min-h-screen relative w-full overflow-hidden ${sidebarCollapsed ? "lg:ml-0" : "lg:ml-64"}`}>
        <Topbar onMenuToggle={() => setIsSidebarOpen(true)} sidebarCollapsed={sidebarCollapsed} onSidebarToggle={() => setSidebarCollapsed(!sidebarCollapsed)} />
        {/* Content area with agent sidebar */}
        <div className="flex flex-1 overflow-hidden">
          {/* Agent sidebar - hidden on mobile */}
          <div className="hidden lg:block">
            <AstrologyAgentSidebar />
          </div>
          {/* Main content */}
          <main className="flex-1 flex flex-col overflow-hidden">
            {children}
          </main>
        </div>
      </div>
      <BottomNav />
    </div>
  );
}
