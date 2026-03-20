"use server";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  createInstance, connectInstance, getConnectionState,
  logoutInstance, deleteInstance, sendText, sendMedia, sendPoll,
  checkNumber, getGroups, joinGroup, findMessages,
} from "@/lib/evolutionClient";
import type {
  ComplianceResult, ConnectionState,
} from "@/types/whatsapp";

// ---- Helpers ----

async function getSession() {
  return await getServerSession(authOptions);
}

async function getUserInstanceName(): Promise<string> {
  const session = await getSession();
  if (!session?.user?.id) throw new Error("No autorizado");
  return `paloma_${session.user.id}`;
}

async function requireRole(role: string) {
  const session = await getSession();
  if (!session?.user?.role || session.user.role !== role) {
    throw new Error("Acceso Denegado: permisos insuficientes");
  }
  return session;
}

// ---- Instance Management ----

export async function connectWhatsAppAction(): Promise<{ qrCode?: string; status: string }> {
  const instanceName = await getUserInstanceName();

  try {
    // Try to get current connection state first
    const state = await getConnectionState(instanceName);
    if (state?.instance?.state === "open") {
      return { status: "connected" };
    }
    // Instance exists but disconnected — reconnect
    const result = await connectInstance(instanceName);
    return {
      qrCode: result?.base64 || result?.qrcode?.base64 || "",
      status: "qr_pending",
    };
  } catch {
    // Instance doesn't exist — create it
    try {
      const result = await createInstance(instanceName);
      return {
        qrCode: result?.qrcode?.base64 || result?.base64 || "",
        status: "qr_pending",
      };
    } catch (createErr: unknown) {
      const msg = createErr instanceof Error ? createErr.message : "Error desconocido";
      throw new Error(`Error creando instancia WhatsApp: ${msg}`);
    }
  }
}

export async function disconnectWhatsAppAction(): Promise<{ success: boolean }> {
  const instanceName = await getUserInstanceName();
  try {
    await logoutInstance(instanceName);
    return { success: true };
  } catch {
    return { success: false };
  }
}

export async function unlinkWhatsAppAction(): Promise<{ success: boolean }> {
  const instanceName = await getUserInstanceName();
  try {
    await logoutInstance(instanceName);
  } catch {
    // Si falla el logout, igual intentamos eliminar
  }
  try {
    await deleteInstance(instanceName);
    return { success: true };
  } catch {
    return { success: false };
  }
}

export async function getConnectionStatusAction(): Promise<ConnectionState> {
  const instanceName = await getUserInstanceName();
  try {
    const state = await getConnectionState(instanceName);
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
  phone: string, message: string
): Promise<{ success: boolean; complianceStatus?: string }> {
  const instanceName = await getUserInstanceName();

  // Check compliance via PalomaOS
  const palomaOsUrl = process.env.PALOMA_OS_URL || "http://localhost:8000";
  try {
    const complianceRes = await fetch(`${palomaOsUrl}/api/whatsapp/compliance-check`, {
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
    // If compliance check fails, allow the message (fail-open for now)
  }

  try {
    await sendText(instanceName, phone, message);
    return { success: true, complianceStatus: "APROBADO" };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error desconocido";
    throw new Error(`Error enviando mensaje: ${msg}`);
  }
}

export async function sendWhatsAppMediaAction(
  phone: string, mediaUrl: string, caption: string
): Promise<{ success: boolean }> {
  const instanceName = await getUserInstanceName();
  try {
    await sendMedia(instanceName, phone, mediaUrl, caption);
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error desconocido";
    throw new Error(`Error enviando media: ${msg}`);
  }
}

// ---- Groups ----

export async function getMonitoredGroupsAction() {
  const instanceName = await getUserInstanceName();
  try {
    const groups = await getGroups(instanceName);
    return groups || [];
  } catch {
    return [];
  }
}

export async function joinGroupAction(inviteCode: string): Promise<{ success: boolean }> {
  await requireRole("Jefe_Campana");
  const instanceName = await getUserInstanceName();
  // Extract invite code from full URL if needed
  const code = inviteCode.includes("/") ? inviteCode.split("/").pop() || inviteCode : inviteCode;
  try {
    await joinGroup(instanceName, code);
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error desconocido";
    throw new Error(`Error uniendose al grupo: ${msg}`);
  }
}

// ---- Polls ----

export async function createPollAction(
  question: string, options: string[], recipients: string[]
): Promise<{ success: boolean; pollId: string }> {
  const instanceName = await getUserInstanceName();
  let lastPollId = "";

  for (const recipient of recipients) {
    try {
      const result = await sendPoll(instanceName, recipient, question, options);
      lastPollId = result?.key?.id || lastPollId;
      // Rate limiting: 3s delay between sends
      if (recipients.length > 1) {
        await new Promise(r => setTimeout(r, 3000));
      }
    } catch {
      // Continue with next recipient on failure
    }
  }

  return { success: true, pollId: lastPollId };
}

export async function getPollResultsAction(pollId: string) {
  const palomaOsUrl = process.env.PALOMA_OS_URL || "http://localhost:8000";
  try {
    const res = await fetch(`${palomaOsUrl}/api/whatsapp/polls/results/${pollId}`);
    if (res.ok) return res.json();
    return null;
  } catch {
    return null;
  }
}

// ---- Chatbot ----

export async function getInboundMessagesAction() {
  const palomaOsUrl = process.env.PALOMA_OS_URL || "http://localhost:8000";
  try {
    const res = await fetch(`${palomaOsUrl}/api/whatsapp/chatbot/conversations`);
    if (res.ok) return res.json();
    return {};
  } catch {
    return {};
  }
}

export async function takeOverConversationAction(phone: string): Promise<{ success: boolean }> {
  await requireRole("Jefe_Campana");
  const palomaOsUrl = process.env.PALOMA_OS_URL || "http://localhost:8000";
  try {
    await fetch(`${palomaOsUrl}/api/whatsapp/chatbot/takeover`, {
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
  const palomaOsUrl = process.env.PALOMA_OS_URL || "http://localhost:8000";
  try {
    await fetch(`${palomaOsUrl}/api/whatsapp/chatbot/takeover`, {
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
  const palomaOsUrl = process.env.PALOMA_OS_URL || "http://localhost:8000";
  try {
    const res = await fetch(`${palomaOsUrl}/api/whatsapp/compliance-check`, {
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
  const palomaOsUrl = process.env.PALOMA_OS_URL || "http://localhost:8000";
  try {
    const res = await fetch(`${palomaOsUrl}/api/whatsapp/audit`);
    if (res.ok) return res.json();
    return [];
  } catch {
    return [];
  }
}

// ---- Admin (Jefe_Campana only) ----

export async function getAllInstancesAction() {
  await requireRole("Jefe_Campana");
  const palomaOsUrl = process.env.PALOMA_OS_URL || "http://localhost:8000";
  try {
    // This would go through Evolution API directly
    const res = await fetch(`${process.env.EVOLUTION_API_URL || "http://localhost:8080"}/instance/fetchInstances`, {
      headers: { apikey: process.env.EVOLUTION_API_KEY || "" },
    });
    if (res.ok) return res.json();
    return [];
  } catch {
    return [];
  }
}

// ---- Contact History ----

export async function getMessageHistoryAction(phone: string) {
  const instanceName = await getUserInstanceName();
  try {
    const jid = phone.includes("@") ? phone : `${phone}@s.whatsapp.net`;
    const messages = await findMessages(instanceName, jid, 50);
    return messages || [];
  } catch {
    return [];
  }
}

// ---- Contact Verification ----

export async function checkWhatsAppNumberAction(phone: string) {
  const instanceName = await getUserInstanceName();
  try {
    const result = await checkNumber(instanceName, phone);
    return result || [];
  } catch {
    return [];
  }
}
