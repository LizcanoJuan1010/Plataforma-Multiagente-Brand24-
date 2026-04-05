"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { MainLayout } from "@/components/layout/MainLayout";
import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { BottomNav } from "@/components/layout/BottomNav";

export default function InteligenciaLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isChat = pathname === "/inteligencia/chat";

  // Chat needs a full-height layout without padding/scroll
  if (isChat) {
    return <ChatLayout>{children}</ChatLayout>;
  }

  return <MainLayout>{children}</MainLayout>;
}

function ChatLayout({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  return (
    <div className="h-[100dvh] bg-[#080E1A] flex font-sans relative overflow-hidden">
      <Sidebar isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} collapsed={sidebarCollapsed} />
      <div className={`flex flex-col flex-1 h-[100dvh] relative w-full overflow-hidden transition-all duration-300 ${sidebarCollapsed ? "lg:ml-0" : "lg:ml-64"}`}>
        <Topbar
          onMenuToggle={() => setIsSidebarOpen(true)}
          sidebarCollapsed={sidebarCollapsed}
          onSidebarToggle={() => setSidebarCollapsed(!sidebarCollapsed)}
        />
        <main className="flex-1 overflow-hidden pb-[var(--bottom-nav-h,0px)] lg:pb-0">
          {children}
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
