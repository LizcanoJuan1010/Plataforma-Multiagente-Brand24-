"use client";

import { useState } from "react";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { BottomNav } from "./BottomNav";

export function MainLayout({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  return (
    <div className="min-h-screen bg-campaign-bg dark:bg-background flex font-sans relative">
      <Sidebar isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} collapsed={sidebarCollapsed} />
      <div className={`flex flex-col flex-1 min-h-screen relative w-full overflow-hidden transition-all duration-300 ${sidebarCollapsed ? "lg:ml-0" : "lg:ml-64"}`}>
        <Topbar onMenuToggle={() => setIsSidebarOpen(true)} sidebarCollapsed={sidebarCollapsed} onSidebarToggle={() => setSidebarCollapsed(!sidebarCollapsed)} />
        <main className="flex-1 p-4 md:p-8 overflow-y-auto lg:pb-8" style={{ paddingBottom: "var(--bottom-nav-h, 4rem)" }}>
          <div className="max-w-7xl mx-auto">
            {children}
          </div>
        </main>
      </div>

      {/* Bottom Navigation - Mobile only */}
      <BottomNav />
    </div>
  );
}
