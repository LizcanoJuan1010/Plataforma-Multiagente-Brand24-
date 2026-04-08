"use client";

import { SessionProvider } from "next-auth/react";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { ExamIngestionQueueProvider } from "@/contexts/ExamIngestionQueueContext";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <ThemeProvider>
        <ExamIngestionQueueProvider>
          {children}
        </ExamIngestionQueueProvider>
      </ThemeProvider>
    </SessionProvider>
  );
}
