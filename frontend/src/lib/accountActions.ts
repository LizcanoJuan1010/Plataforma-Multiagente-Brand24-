/**
 * Account management — client-side version.
 *
 * Previously a "use server" module; rewritten so it runs in the browser for
 * the Capacitor build. All calls go to the FastAPI backend (`/api/accounts`).
 *
 * AUTH NOTE: userId is read from localStorage — see getWhatsAppInstanceName()
 * in apiBase.ts for the same pattern. Will be replaced by a proper token once
 * auth is migrated.
 */

import type { PlatformAccount, PlatformType } from "@/types/accounts";
import { apiFetch } from "@/lib/apiBase";

function getUserId(): string {
  if (typeof window !== "undefined") {
    const id = window.localStorage.getItem("paloma_user_id");
    if (id) return id;
  }
  return "default";
}

export async function getAccountsAction(): Promise<{
  accounts: PlatformAccount[];
  fields: Record<string, { key: string; label: string; sensitive: boolean }[]>;
}> {
  const userId = getUserId();
  const res = await apiFetch(`/api/accounts?user_id=${userId}`);
  if (!res.ok) throw new Error("Error al obtener cuentas");
  return res.json();
}

export async function upsertAccountAction(
  platform: PlatformType,
  config: Record<string, string>,
): Promise<PlatformAccount> {
  const userId = getUserId();
  const res = await apiFetch("/api/accounts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id: userId, platform, config }),
  });
  if (!res.ok) throw new Error("Error al guardar cuenta");
  return res.json();
}

export async function deleteAccountAction(platform: PlatformType): Promise<void> {
  const userId = getUserId();
  const res = await apiFetch(`/api/accounts/${platform}?user_id=${userId}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("Error al eliminar cuenta");
}

export async function testAccountAction(
  platform: PlatformType,
): Promise<{ ok: boolean; message: string }> {
  const userId = getUserId();
  const res = await apiFetch(`/api/accounts/${platform}/test`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id: userId }),
  });
  if (!res.ok) throw new Error("Error al probar conexion");
  return res.json();
}
