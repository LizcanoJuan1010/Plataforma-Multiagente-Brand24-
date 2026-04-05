import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

interface ConnectionResult {
  id: string;
  name: string;
  description: string;
  category: string;
  status: "connected" | "error" | "not_configured";
  latency?: number;
  error?: string;
  isCustom?: boolean;
}

interface CustomConnection {
  id: string;
  name: string;
  description: string;
  category: string;
  url: string;
  method: string;
  headers: Record<string, string>;
}

const CUSTOM_STORAGE_KEY = "custom_api_connections";

function getCustomConnections(): CustomConnection[] {
  const g = globalThis as unknown as Record<string, CustomConnection[]>;
  return g[CUSTOM_STORAGE_KEY] || [];
}

async function checkConnection(
  url: string,
  options?: RequestInit,
  timeout = 5000
): Promise<{ ok: boolean; latency: number; error?: string }> {
  const start = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timer);
    return { ok: res.ok || res.status < 500, latency: Date.now() - start };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Unknown error";
    return { ok: false, latency: Date.now() - start, error: msg };
  }
}

function envCheck(
  id: string,
  name: string,
  description: string,
  category: string,
  envVars: Record<string, string | undefined>,
): ConnectionResult {
  const allSet = Object.values(envVars).every((v) => !!v);
  const missing = Object.entries(envVars)
    .filter(([, v]) => !v)
    .map(([k]) => k);
  return {
    id,
    name,
    description,
    category,
    status: allSet ? "connected" : "not_configured",
    ...(!allSet ? { error: `Variables faltantes: ${missing.join(", ")}` } : {}),
  };
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "Jefe_Campana") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const results: ConnectionResult[] = [];
  const palomaUrl = process.env.PALOMA_OS_URL || "http://localhost:8000";

  // ═══════════════════════════════════════════════════════
  // BACKEND / INFRAESTRUCTURA
  // ═══════════════════════════════════════════════════════

  const paloma = await checkConnection(`${palomaUrl}/docs`);
  results.push({
    id: "paloma-os",
    name: "PalomaOS Backend",
    description: "Motor de IA, agentes y orquestador principal (FastAPI)",
    category: "backend",
    status: paloma.ok ? "connected" : "error",
    latency: paloma.latency,
    error: paloma.error,
  });

  const saludUrl = process.env.NEXT_PUBLIC_API_URL || `${palomaUrl}/api/salud`;
  const salud = await checkConnection(`${saludUrl}/patients?skip=0&limit=1`);
  results.push({
    id: "salud-api",
    name: "API Salud 360",
    description: "Gestion de pacientes, examenes y medicamentos",
    category: "backend",
    status: salud.ok ? "connected" : "error",
    latency: salud.latency,
    error: salud.error,
  });

  const socialCheck = await checkConnection(`${palomaUrl}/api/social/settings`);
  results.push({
    id: "social-engine",
    name: "Motor Redes Sociales",
    description: "Extraccion, analisis de sentimiento y monitoreo de menciones",
    category: "backend",
    status: socialCheck.ok ? "connected" : "error",
    latency: socialCheck.latency,
    error: socialCheck.error,
  });

  // ═══════════════════════════════════════════════════════
  // BASES DE DATOS
  // ═══════════════════════════════════════════════════════

  const mongoUri = process.env.MONGODB_URI;
  results.push({
    id: "mongodb",
    name: "MongoDB (Docker interno)",
    description: "Base de datos principal — usuarios, chat, configuracion",
    category: "database",
    status: mongoUri ? "connected" : "not_configured",
    ...(!mongoUri ? { error: "MONGODB_URI no configurada" } : {}),
  });

  // ═══════════════════════════════════════════════════════
  // GOOGLE SHEETS
  // ═══════════════════════════════════════════════════════

  results.push(envCheck(
    "google-sheets-main",
    "Google Sheets — Registros Politicos",
    `Hoja principal de datos politicos (${process.env.GOOGLE_SHEET_ID_MAIN?.slice(0, 12) || "N/A"}...)`,
    "sheets",
    { PALOMA_KEY: process.env.PALOMA_KEY, PALOMA_MAIL: process.env.PALOMA_MAIL, GOOGLE_SHEET_ID_MAIN: process.env.GOOGLE_SHEET_ID_MAIN },
  ));

  results.push(envCheck(
    "google-sheets-comments",
    "Google Sheets — Comentarios",
    "Hoja de comentarios publicos sobre registros",
    "sheets",
    { GOOGLE_SHEET_ID_COMMENTS: process.env.GOOGLE_SHEET_ID_COMMENTS },
  ));

  results.push(envCheck(
    "google-sheets-notes",
    "Google Sheets — Notas Privadas",
    "Hoja de notas privadas (solo Jefe de Campana)",
    "sheets",
    { GOOGLE_SHEET_ID_NOTES: process.env.GOOGLE_SHEET_ID_NOTES },
  ));

  results.push(envCheck(
    "google-sheets-territorial",
    "Google Sheets — Territorial",
    "Datos de analisis territorial y demografico",
    "sheets",
    { TERRITORIAL_SHEETS_ID: process.env.TERRITORIAL_SHEETS_ID, TERRITORIAL_SHEET_GID: process.env.TERRITORIAL_SHEET_GID },
  ));

  // ═══════════════════════════════════════════════════════
  // INTELIGENCIA ARTIFICIAL
  // ═══════════════════════════════════════════════════════

  const deepseekBase = process.env.OPENAI_API_BASE || "";
  const isDeepSeek = deepseekBase.includes("deepseek");
  const aiKey = process.env.OPENAI_API_KEY;
  if (aiKey && isDeepSeek) {
    const ds = await checkConnection(`${deepseekBase}/models`, {
      headers: { Authorization: `Bearer ${aiKey}` },
    });
    results.push({
      id: "deepseek",
      name: "DeepSeek API",
      description: `Modelo ${process.env.MODEL_NAME || "deepseek-chat"} — motor principal de IA`,
      category: "ai",
      status: ds.ok ? "connected" : "error",
      latency: ds.latency,
      error: ds.error,
    });
  } else if (aiKey) {
    results.push({
      id: "openai-compat",
      name: "OpenAI-Compatible API",
      description: `Modelo ${process.env.MODEL_NAME || "unknown"} en ${deepseekBase || "api.openai.com"}`,
      category: "ai",
      status: "connected",
    });
  } else {
    results.push({
      id: "deepseek",
      name: "DeepSeek / LLM API",
      description: "Motor principal de IA para agentes y analisis",
      category: "ai",
      status: "not_configured",
      error: "OPENAI_API_KEY no configurada",
    });
  }

  // ═══════════════════════════════════════════════════════
  // MENSAJERIA (WhatsApp / War Room)
  // ═══════════════════════════════════════════════════════

  const evoUrl = process.env.EVOLUTION_API_URL || "";
  const evoKey = process.env.EVOLUTION_API_KEY || "";
  if (evoUrl && evoKey) {
    const evo = await checkConnection(`${evoUrl}/instance/fetchInstances`, { headers: { apikey: evoKey } });
    results.push({
      id: "evolution-api",
      name: "Evolution API (WhatsApp)",
      description: "Baileys Bridge — mensajeria WhatsApp (Docker interno)",
      category: "messaging",
      status: evo.ok ? "connected" : "error",
      latency: evo.latency,
      error: evo.error,
    });
  } else {
    results.push({
      id: "evolution-api",
      name: "Evolution API (WhatsApp)",
      description: "Baileys Bridge — mensajeria WhatsApp",
      category: "messaging",
      status: "not_configured",
      error: "EVOLUTION_API_URL o EVOLUTION_API_KEY no configuradas",
    });
  }

  results.push(envCheck(
    "war-room",
    "War Room WhatsApp",
    `Alertas criticas al ${process.env.WAR_ROOM_PHONE || "N/A"}`,
    "messaging",
    { WAR_ROOM_PHONE: process.env.WAR_ROOM_PHONE },
  ));

  // ═══════════════════════════════════════════════════════
  // REDES SOCIALES
  // ═══════════════════════════════════════════════════════

  results.push(envCheck(
    "twitter-api",
    "Twitter / X API (OAuth)",
    "Publicacion y monitoreo oficial de Twitter/X",
    "media",
    {
      TWITTER_API_KEY: process.env.TWITTER_API_KEY,
      TWITTER_API_SECRET: process.env.TWITTER_API_SECRET,
      TWITTER_ACCESS_TOKEN: process.env.TWITTER_ACCESS_TOKEN,
      TWITTER_ACCESS_TOKEN_SECRET: process.env.TWITTER_ACCESS_TOKEN_SECRET,
    },
  ));

  results.push(envCheck(
    "twitter-api-io",
    "TwitterAPI.io",
    "Lectura masiva de tweets — API alternativa",
    "media",
    { TWITTER_API_IO_KEY: process.env.TWITTER_API_IO_KEY },
  ));

  results.push(envCheck(
    "youtube-api",
    "YouTube Data API v3",
    `Monitoreo de canales y analisis de videos`,
    "media",
    {
      YOUTUBE_API_KEY: process.env.YOUTUBE_API_KEY,
      GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    },
  ));

  results.push(envCheck(
    "meta-api",
    "Meta / Facebook + Instagram",
    "Monitoreo de paginas FB e Instagram Business",
    "media",
    {
      META_APP_ID: process.env.META_APP_ID,
      META_APP_SECRET: process.env.META_APP_SECRET,
    },
  ));

  // ═══════════════════════════════════════════════════════
  // EMAIL
  // ═══════════════════════════════════════════════════════

  results.push(envCheck(
    "resend",
    "Resend (Email)",
    `Briefings y correos desde ${process.env.RESEND_FROM_EMAIL || "N/A"}`,
    "email",
    { RESEND_API_KEY: process.env.RESEND_API_KEY },
  ));

  // ═══════════════════════════════════════════════════════
  // VIDEO / CONTENIDO
  // ═══════════════════════════════════════════════════════

  results.push(envCheck(
    "higgsfield",
    "Higgsfield AI (Video)",
    "Generacion de videos con IA para estrategia de contenido",
    "video",
    { HIGGSFIELD_API_KEY: process.env.HIGGSFIELD_API_KEY, HIGGSFIELD_API_SECRET: process.env.HIGGSFIELD_API_SECRET },
  ));

  // ═══════════════════════════════════════════════════════
  // FISCAL / DATOS ABIERTOS
  // ═══════════════════════════════════════════════════════

  results.push(envCheck(
    "datos-gov",
    "Datos.gov.co (SECOP / PACO)",
    "Contratos publicos, procesos SECOP I/II y PACO",
    "fiscal",
    { DATOS_GOV_APP_TOKEN: process.env.DATOS_GOV_APP_TOKEN },
  ));

  results.push(envCheck(
    "fiscal-monitor",
    "Monitor Fiscal",
    `Alertas fiscales cada ${Math.round((Number(process.env.FISCAL_MONITOR_INTERVAL) || 1800) / 60)}min al ${process.env.FISCAL_ALERT_WHATSAPP_PHONE || "N/A"}`,
    "fiscal",
    {
      FISCAL_MONITOR_INTERVAL: process.env.FISCAL_MONITOR_INTERVAL,
      FISCAL_ALERT_WHATSAPP_PHONE: process.env.FISCAL_ALERT_WHATSAPP_PHONE,
    },
  ));

  // ═══════════════════════════════════════════════════════
  // LEGAL
  // ═══════════════════════════════════════════════════════

  results.push(envCheck(
    "legal-scanner",
    "Scanner Legal",
    `Monitoreo de keywords legales cada ${Math.round((Number(process.env.LEGAL_SCAN_INTERVAL) || 1800) / 60)}min`,
    "legal",
    { LEGAL_SCAN_INTERVAL: process.env.LEGAL_SCAN_INTERVAL, LEGAL_KEYWORDS: process.env.LEGAL_KEYWORDS },
  ));

  // ═══════════════════════════════════════════════════════
  // SEGURIDAD / AUTH
  // ═══════════════════════════════════════════════════════

  results.push(envCheck(
    "nextauth",
    "NextAuth.js",
    `Autenticacion y sesiones — ${process.env.NEXTAUTH_URL || "N/A"}`,
    "security",
    { NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET, NEXTAUTH_URL: process.env.NEXTAUTH_URL },
  ));

  results.push(envCheck(
    "encryption",
    "Encriptacion AES",
    "Cifrado de datos sensibles en la plataforma",
    "security",
    { ENCRYPTION_KEY: process.env.ENCRYPTION_KEY },
  ));

  results.push(envCheck(
    "api-secret",
    "API Secret Key",
    "Autenticacion entre servicios backend",
    "security",
    { API_SECRET_KEY: process.env.API_SECRET_KEY },
  ));

  results.push(envCheck(
    "emergency-login",
    "Login de Emergencia",
    "Acceso de respaldo si Google Sheets falla",
    "security",
    { EMERGENCY_EMAIL: process.env.EMERGENCY_EMAIL, EMERGENCY_PASSWORD: process.env.EMERGENCY_PASSWORD },
  ));

  // ═══════════════════════════════════════════════════════
  // HERRAMIENTAS
  // ═══════════════════════════════════════════════════════

  const firecrawlUrl = process.env.FIRECRAWL_URL;
  const firecrawlKey = process.env.FIRECRAWL_API_KEY;
  if (firecrawlUrl) {
    const fc = await checkConnection(firecrawlUrl, {
      headers: firecrawlKey ? { Authorization: `Bearer ${firecrawlKey}` } : {},
    });
    results.push({
      id: "firecrawl",
      name: "Firecrawl",
      description: "Web scraping y extraccion de contenido web",
      category: "tools",
      status: fc.ok ? "connected" : "error",
      latency: fc.latency,
      error: fc.error,
    });
  } else {
    results.push({
      id: "firecrawl",
      name: "Firecrawl",
      description: "Web scraping y extraccion de contenido web",
      category: "tools",
      status: "not_configured",
      error: "FIRECRAWL_URL no configurada",
    });
  }

  const freshRssUrl = process.env.FRESHRSS_URL;
  if (freshRssUrl) {
    const rss = await checkConnection(freshRssUrl);
    results.push({
      id: "freshrss",
      name: "FreshRSS",
      description: "Agregador de fuentes RSS y noticias",
      category: "tools",
      status: rss.ok ? "connected" : "error",
      latency: rss.latency,
      error: rss.error,
    });
  } else {
    results.push({
      id: "freshrss",
      name: "FreshRSS",
      description: "Agregador de fuentes RSS y noticias",
      category: "tools",
      status: "not_configured",
      error: "FRESHRSS_URL no configurada",
    });
  }

  // ═══════════════════════════════════════════════════════
  // CUSTOM CONNECTIONS (creadas por el usuario)
  // ═══════════════════════════════════════════════════════

  const customs = getCustomConnections();
  for (const c of customs) {
    const check = await checkConnection(c.url, {
      method: c.method || "GET",
      headers: c.headers || {},
    });
    results.push({
      id: c.id,
      name: c.name,
      description: c.description,
      category: c.category,
      status: check.ok ? "connected" : "error",
      latency: check.latency,
      error: check.error,
      isCustom: true,
    });
  }

  return NextResponse.json({ connections: results, timestamp: new Date().toISOString() });
}
