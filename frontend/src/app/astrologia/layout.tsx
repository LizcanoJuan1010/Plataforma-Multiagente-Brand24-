"use client";

import { useState } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { AstrologyAgentSidebar } from "@/components/astrologia/AstrologyAgentSidebar";
import { Menu, Sparkles } from "lucide-react";

export default function AstrologiaLayout({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#080E1A] flex font-sans relative">
      <Sidebar isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} />
      <div className="flex flex-col flex-1 min-h-screen relative w-full overflow-hidden lg:ml-64">
        {/* Mobile header */}
        <header className="lg:hidden p-4 bg-[#0a1228] text-white flex items-center justify-between sticky top-0 z-30 shadow-md">
          <button onClick={() => setIsSidebarOpen(true)} className="p-2 hover:bg-white/10 rounded-lg">
            <Menu size={24} />
          </button>
          <h2 className="font-black text-sm tracking-tighter uppercase flex items-center gap-2">
            <Sparkles size={16} className="text-purple-400" />
            Astrologia <span className="text-purple-400">AI</span>
          </h2>
          <div className="w-10" />
        </header>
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
    </div>
  );
}
