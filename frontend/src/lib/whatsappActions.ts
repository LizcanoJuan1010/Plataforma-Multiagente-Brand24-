/**
 * WhatsApp client-side actions.
 *
 * IMPORTANT: This file used to be a Next.js "use server" module that called
 * Evolution API directly via server-only code (`evolutionClient.ts`). It was
 * rewritten to run **client-side** so the Capacitor / iOS bundle can use it
 * without a Node server. All operations now hit the FastAPI backend
 * (services/paloma-os/app.py — `/api/whatsapp/*` proxy endpoints), which in
 * turn talks to Evolution API server-to-server.
 *
 * The exported function names and signatures are unchanged so existing
 * callers in pages and components keep working.
 *
 * AUTH NOTE: instance name is derived from `getWhatsAppInstanceName()` which
 * currently reads from localStorage. Once the auth migration lands the
 * backend should derive it from the validated JWT instead — see
 * CAPACITOR_MIGRATION.md.
 */

import { apiFetch, getWhatsAppInstanceName } from "@/lib/apiBase";
import type { ComplianceResult, ConnectionState } from "@/types/whatsapp";

// ---- Helpers ----

async function safeJson<T>(res: Response, fallback: T): Promise<T> {
  try {
    if (!res.ok) return fallback;
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}

// ---- Instance Management ----

export async function connectWhatsAppAction(): Promise<{ qrCode?: string; status: string }> {
  const instanceName = getWhatsAppInstanceName();

  // Try to get current state first
  try {
    const stateRes = await apiFetch(`/api/whatsapp/instance/${instanceName}/state`);
    if (stateRes.ok) {
      const state = await stateRes.json();
      if (state?.instance?.state === "open") {
        return { status: "connected" };
      }
    }
  } catch {
    // fall through
  }

  // Trigger create-or-reconnect
  try {
    const res = await apiFetch(`/api/whatsapp/instance/${instanceName}/create`, { method: "POST" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const result = await res.json();
    return {
      qrCode: result?.qrcode?.base64 || result?.base64 || "",
      status: "qr_pending",
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error desconocido";
    throw new Error(`Error creando instancia WhatsApp: ${msg}`);
  }
}

export async function disconnectWhatsAppAction(): Promise<{ success: boolean }> {
  const instanceName = getWhatsAppInstanceName();
  try {
    const res = await apiFetch(`/api/whatsapp/instance/${instanceName}`, { method: "DELETE" });
    return { success: res.ok };
  } catch {
    return { success: false };
  }
}

/**
 * Note: the FastAPI backend doesn't currently expose a hard-delete endpoint
 * for instances (only logout). Calling this just logs out the instance —
 * recreating it on next connect.
 */
export async function unlinkWhatsAppAction(): Promise<{ success: boolean }> {
  return disconnectWhatsAppAction();
}

export async function getConnectionStatusAction(): Promise<ConnectionState> {
  const instanceName = getWhatsAppInstanceName();
  try {
    const res = await apiFetch(`/api/whatsapp/instance/${instanceName}/state`);
    if (!res.ok) return { state: "disconnected" };
    const state = await res.json();
    return {
      state: state?.instance?.state || "disconnected",
      phone: state?.instance?.owner || "",
    };
  } catch {
    return { state: "disconnected" };
  }
}

// ---- Messaging ----

export async function sendWhatsAppMessageAction(
  phone: string,
  message: string,
): Promise<{ success: boolean; complianceStatus?: string }> {
  const instanceName = getWhatsAppInstanceName();

  // Compliance gate
  try {
    const complianceRes = await apiFetch("/api/whatsapp/compliance-check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message_text: message, context: "canal_directo" }),
    });
    if (complianceRes.ok) {
      const compliance = await complianceRes.json();
      if (compliance?.verdict === "RECHAZADO") {
        return { success: false, complianceStatus: "RECHAZADO" };
      }
    }
  } catch {
    return { success: false, complianceStatus: "ERROR_COMPLIANCE" };
  }

  // Send
  try {
    const res = await apiFetch("/api/whatsapp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ instance_name: instanceName, phone, message }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { success: true, complianceStatus: "APROBADO" };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error desconocido";
    throw new Error(`Error enviando mensaje: ${msg}`);
  }
}

// ---- Groups ----

export async function getMonitoredGroupsAction() {
  const instanceName = getWhatsAppInstanceName();
  try {
    const res = await apiFetch(`/api/whatsapp/groups/${instanceName}`);
    return await safeJson<unknown[]>(res, []);
  } catch {
    return [];
  }
}

export async function joinGroupAction(inviteCode: string): Promise<{ success: boolean }> {
  const instanceName = getWhatsAppInstanceName();
  const code = inviteCode.includes("/") ? inviteCode.split("/").pop() || inviteCode : inviteCode;
  try {
    const res = await apiFetch("/api/whatsapp/groups/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ instance_name: instanceName, invite_code: code }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error desconocido";
    throw new Error(`Error uniendose al grupo: ${msg}`);
  }
}

// ---- Polls ----

export async function createPollAction(
  question: string,
  options: string[],
  recipients: string[],
): Promise<{ success: boolean; pollId: string }> {
  const instanceName = getWhatsAppInstanceName();
  try {
    const res = await apiFetch("/api/whatsapp/polls/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        instance_name: instanceName,
        question,
        options,
        recipients,
      }),
    });
    if (!res.ok) return { success: false, pollId: "" };
    const data = await res.json();
    const lastSuccess = (data?.results || [])
      .filter((r: { success?: boolean }) => r.success)
      .pop();
    return { success: true, pollId: lastSuccess?.messageId || "" };
  } catch {
    return { success: false, pollId: "" };
  }
}

export async function getPollResultsAction(pollId: string) {
  try {
    const res = await apiFetch(`/api/whatsapp/polls/results/${pollId}`);
    if (res.ok) return res.json();
    return null;
  } catch {
    return null;
  }
}

// ---- Chatbot ----

export async function getInboundMessagesAction() {
  try {
    const res = await apiFetch("/api/whatsapp/chatbot/conversations");
    return await safeJson<Record<string, unknown>>(res, {});
  } catch {
    return {};
  }
}

export async function takeOverConversationAction(phone: string): Promise<{ success: boolean }> {
  try {
    await apiFetch("/api/whatsapp/chatbot/takeover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, active: true }),
    });
    return { success: true };
  } catch {
    return { success: false };
  }
}

export async function releaseConversationAction(phone: string): Promise<{ success: boolean }> {
  try {
    await apiFetch("/api/whatsapp/chatbot/takeover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, active: false }),
    });
    return { success: true };
  } catch {
    return { success: false };
  }
}

// ---- Compliance ----

export async function checkComplianceAction(messageText: string): Promise<ComplianceResult> {
  try {
    const res = await apiFetch("/api/whatsapp/compliance-check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message_text: messageText, context: "manual_check" }),
    });
    if (res.ok) return res.json();
  } catch {
    // fallthrough
  }
  return { verdict: "APROBADO", reason: "Check no disponible", suggestions: "" };
}

export async function getAuditLogAction() {
  try {
    const res = await apiFetch("/api/whatsapp/audit");
    return await safeJson<unknown[]>(res, []);
  } catch {
    return [];
  }
}

// ---- Contact History ----

/**
 * TODO: backend doesn't yet expose `findMessages`. Returns empty until that
 * endpoint is added. The page that uses this (`whatsapp/canal-directo`) just
 * shows the message history above the composer — degrades gracefully.
 */
export async function getMessageHistoryAction(_phone: string): Promise<unknown[]> {
  return [];
}
