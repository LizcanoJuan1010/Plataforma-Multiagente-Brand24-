"use client";

import { useState, useCallback } from "react";
import { useSSE } from "./useSSE";
import type { FiscalContract, FiscalAlert } from "@/types/fiscal";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

export function useFiscalStream(enabled = true) {
  const [contracts, setContracts] = useState<FiscalContract[]>([]);
  const [alerts, setAlerts] = useState<FiscalAlert[]>([]);

  const handleContracts = useCallback((data: string) => {
    try {
      const newContracts: FiscalContract[] = JSON.parse(data);
      setContracts((prev) => {
        const updated = [...newContracts, ...prev];
        return updated.slice(0, 500);
      });
    } catch {
      // Ignorar mensajes malformados
    }
  }, []);

  const handleAlert = useCallback((data: string) => {
    try {
      const alert: FiscalAlert = JSON.parse(data);
      setAlerts((prev) => {
        const updated = [alert, ...prev];
        return updated.slice(0, 100);
      });
    } catch {
      // Ignorar mensajes malformados
    }
  }, []);

  const { connected: contractsConnected } = useSSE({
    url: `${PALOMA_OS_URL}/api/fiscal/contracts/stream`,
    events: { contracts: handleContracts },
    enabled,
  });

  const { connected: alertsConnected } = useSSE({
    url: `${PALOMA_OS_URL}/api/fiscal/alerts/stream`,
    events: { fiscal_alert: handleAlert },
    enabled,
  });

  return {
    contracts,
    alerts,
    connected: contractsConnected || alertsConnected,
  };
}
