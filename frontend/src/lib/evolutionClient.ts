/**
 * Server-side HTTP client for Evolution API.
 * Only use in server actions and API route handlers — never import from client components.
 */

const EVOLUTION_API_URL = process.env.EVOLUTION_API_URL || "http://localhost:8080";
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY || "";

async function evoFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const url = `${EVOLUTION_API_URL}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      apikey: EVOLUTION_API_KEY,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Evolution API ${res.status}: ${body}`);
  }
  return res;
}

// ---- Instance Management ----

export async function createInstance(instanceName: string) {
  const res = await evoFetch("/instance/create", {
    method: "POST",
    body: JSON.stringify({
      instanceName,
      integration: "WHATSAPP-BAILEYS",
      qrcode: true,
      rejectCall: false,
      groupsIgnore: false,
      alwaysOnline: false,
      readMessages: false,
      readStatus: false,
      syncFullHistory: false,
    }),
  });
  return res.json();
}

export async function connectInstance(instanceName: string) {
  const res = await evoFetch(`/instance/connect/${instanceName}`);
  return res.json();
}

export async function getConnectionState(instanceName: string) {
  const res = await evoFetch(`/instance/connectionState/${instanceName}`);
  return res.json();
}

export async function logoutInstance(instanceName: string) {
  const res = await evoFetch(`/instance/logout/${instanceName}`, { method: "DELETE" });
  return res.json();
}

export async function deleteInstance(instanceName: string) {
  const res = await evoFetch(`/instance/delete/${instanceName}`, { method: "DELETE" });
  return res.json();
}

export async function fetchInstances() {
  const res = await evoFetch("/instance/fetchInstances");
  return res.json();
}

// ---- Messaging ----

export async function sendText(instanceName: string, phone: string, message: string) {
  const res = await evoFetch(`/message/sendText/${instanceName}`, {
    method: "POST",
    body: JSON.stringify({ number: phone, text: message }),
  });
  return res.json();
}

export async function sendMedia(instanceName: string, phone: string, mediaUrl: string,
  caption: string = "", mediaType: string = "image") {
  const res = await evoFetch(`/message/sendMedia/${instanceName}`, {
    method: "POST",
    body: JSON.stringify({ number: phone, mediatype: mediaType, media: mediaUrl, caption }),
  });
  return res.json();
}

export async function sendPoll(instanceName: string, recipient: string, question: string,
  options: string[], selectableCount: number = 1) {
  const res = await evoFetch(`/message/sendPoll/${instanceName}`, {
    method: "POST",
    body: JSON.stringify({ number: recipient, name: question, values: options, selectableCount }),
  });
  return res.json();
}

// ---- Contacts ----

export async function checkNumber(instanceName: string, phone: string) {
  const res = await evoFetch(`/chat/whatsappNumbers/${instanceName}`, {
    method: "POST",
    body: JSON.stringify({ numbers: [phone] }),
  });
  return res.json();
}

// ---- Groups ----

export async function getGroups(instanceName: string) {
  const res = await evoFetch(`/group/fetchAllGroups/${instanceName}`);
  return res.json();
}

export async function joinGroup(instanceName: string, inviteCode: string) {
  const res = await evoFetch(`/group/acceptInviteCode/${instanceName}`, {
    method: "POST",
    body: JSON.stringify({ inviteCode }),
  });
  return res.json();
}

// ---- Chat History ----

export async function findMessages(instanceName: string, remoteJid: string, limit: number = 50) {
  const res = await evoFetch(`/chat/findMessages/${instanceName}`, {
    method: "POST",
    body: JSON.stringify({ where: { key: { remoteJid } }, limit }),
  });
  return res.json();
}
