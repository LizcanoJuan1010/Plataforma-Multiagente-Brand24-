"use client";

import { CommandCenter } from "@/components/command-center/CommandCenter";

/**
 * Centro de Comando — producto configurable de monitoreo.
 * Centrado en un SUJETO PRINCIPAL (dinámico desde /api/subjects), con
 * comparación secundaria, objetivo/evento configurable, insights, alertas,
 * gráficas y narrativa. Ver components/command-center/.
 */
export default function DashboardPage() {
  return <CommandCenter />;
}
