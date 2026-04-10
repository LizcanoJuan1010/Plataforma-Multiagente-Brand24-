"use client";

import { AuthProvider } from "@/contexts/AuthContext";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { ExamIngestionQueueProvider } from "@/contexts/ExamIngestionQueueContext";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <ThemeProvider>
        <ExamIngestionQueueProvider>
          {children}
        </ExamIngestionQueueProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}
