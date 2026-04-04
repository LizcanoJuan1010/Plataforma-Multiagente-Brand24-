"use client";

import { useState, useEffect } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { BottomNav } from "@/components/layout/BottomNav";
import { RedesSocialesTabNav } from "@/components/redes-sociales/RedesSocialesTabNav";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

export default function RedesSocialesLayout({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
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
      <Sidebar isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} collapsed={sidebarCollapsed} />
      <div className={`flex flex-col flex-1 min-h-screen relative w-full overflow-hidden ${sidebarCollapsed ? "lg:ml-0" : "lg:ml-64"}`}>
        <Topbar onMenuToggle={() => setIsSidebarOpen(true)} sidebarCollapsed={sidebarCollapsed} onSidebarToggle={() => setSidebarCollapsed(!sidebarCollapsed)} />
        {/* Tab navigation */}
        <RedesSocialesTabNav pendingCount={pendingCount} />
        {/* Content */}
        <main className="flex-1 overflow-y-auto pb-28 lg:pb-0 p-4 md:p-6">
          {children}
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
