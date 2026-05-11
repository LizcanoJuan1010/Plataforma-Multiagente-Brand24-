import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";
import { AuthGuard } from "@/components/layout/AuthGuard";
import { Toaster } from "sonner";
import MonitorToast from "@/components/monitor/MonitorToast";
import { FloatingActionMenu } from "@/components/FloatingActionMenu";
import { CommandPalette } from "@/components/inteligencia/CommandPalette";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "700", "800", "900"],
});

export const metadata: Metadata = {
  title: "Condor AI | Plataforma Estrategica",
  description: "Plataforma administrativa y seguimiento politico electoral",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body
        className={`${inter.variable} antialiased bg-campaign-bg text-campaign-text`}
      >
        <Providers>
          <AuthGuard>
            {children}
            <FloatingActionMenu />
            <CommandPalette />
          </AuthGuard>
        </Providers>
        <Toaster position="top-right" richColors closeButton />
        <MonitorToast />
      </body>
    </html>
  );
}
