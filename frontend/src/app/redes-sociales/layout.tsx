"use client";

import { useState, useEffect } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { RedesSocialesTabNav } from "@/components/redes-sociales/RedesSocialesTabNav";
import { Menu, AtSign } from "lucide-react";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

export default function RedesSocialesLayout({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  // Fetch pending count on mount + listen to SSE for real-time updates
  useEffect(() => {
    fetch(`${PALOMA_OS_URL}/api/social/pending`)
      .then((r) => r.json())
      .then((data) => setPendingCount(Array.isArray(data) ? data.length : 0))
      .catch(() => {});

    const url = `${PALOMA_OS_URL}/api/social/pending/stream`;
    if (!url) return;
    let count = 0;
    const es = new EventSource(url);
    es.addEventListener("pending", () => {
      count++;
      setPendingCount(count);
    });
    es.onerror = () => { es.close(); };
    return () => es.close();
  }, []);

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
            <AtSign size={16} className="text-[#1DA1F2]" />
            Redes Sociales <span className="text-[#F2C94C]">PV</span>
          </h2>
          <div className="w-10" />
        </header>
        {/* Tab navigation */}
        <RedesSocialesTabNav pendingCount={pendingCount} />
        {/* Content */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
