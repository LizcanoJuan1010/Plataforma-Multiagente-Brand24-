"use server";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import type { PlatformAccount, PlatformType } from "@/types/accounts";

const PALOMA_OS_URL = process.env.PALOMA_OS_URL || "http://localhost:8000";

async function getUserId(): Promise<string> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new Error("No autorizado");
  return session.user.id;
}

export async function getAccountsAction(): Promise<{
  accounts: PlatformAccount[];
  fields: Record<string, { key: string; label: string; sensitive: boolean }[]>;
}> {
  const userId = await getUserId();
  const res = await fetch(`${PALOMA_OS_URL}/api/accounts?user_id=${userId}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error("Error al obtener cuentas");
  return res.json();
}

export async function upsertAccountAction(
  platform: PlatformType,
  config: Record<string, string>
): Promise<PlatformAccount> {
  const userId = await getUserId();
  const res = await fetch(`${PALOMA_OS_URL}/api/accounts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id: userId, platform, config }),
  });
  if (!res.ok) throw new Error("Error al guardar cuenta");
  return res.json();
}

export async function deleteAccountAction(platform: PlatformType): Promise<void> {
  const userId = await getUserId();
  const res = await fetch(
    `${PALOMA_OS_URL}/api/accounts/${platform}?user_id=${userId}`,
    { method: "DELETE" }
  );
  if (!res.ok) throw new Error("Error al eliminar cuenta");
}

export async function testAccountAction(
  platform: PlatformType
): Promise<{ ok: boolean; message: string }> {
  const userId = await getUserId();
  const res = await fetch(`${PALOMA_OS_URL}/api/accounts/${platform}/test`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id: userId }),
  });
  if (!res.ok) throw new Error("Error al probar conexion");
  return res.json();
}
