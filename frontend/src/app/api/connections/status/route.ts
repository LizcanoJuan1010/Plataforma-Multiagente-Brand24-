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

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "Jefe_Campana") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const results: ConnectionResult[] = [];
  const palomaUrl = process.env.PALOMA_OS_URL || "http://localhost:8000";

  // ── Backend Services ──────────────────────────────────

  const paloma = await checkConnection(`${palomaUrl}/docs`);
  results.push({
    id: "paloma-os",
    name: "PalomaOS Backend",
    description: "Motor de inteligencia artificial y agentes",
    category: "backend",
    status: paloma.ok ? "connected" : "error",
    latency: paloma.latency,
    error: paloma.error,
  });

  results.push({
    id: "nextauth",
    name: "NextAuth.js",
    description: "Sistema de autenticacion y sesiones",
    category: "security",
    status: process.env.NEXTAUTH_SECRET ? "connected" : "not_configured",
    ...(!process.env.NEXTAUTH_SECRET ? { error: "NEXTAUTH_SECRET no configurada" } : {}),
  });

  const saludUrl = process.env.NEXT_PUBLIC_API_URL || `${palomaUrl}/api/salud`;
  const salud = await checkConnection(`${saludUrl}/patients?skip=0&limit=1`);
  results.push({
    id: "salud-api",
    name: "API Salud 360",
    description: "Modulo de gestion de pacientes y examenes",
    category: "backend",
    status: salud.ok ? "connected" : "error",
    latency: salud.latency,
    error: salud.error,
  });

  // ── Databases ─────────────────────────────────────────

  const mongoUri = process.env.MONGODB_URI;
  results.push({
    id: "mongodb",
    name: "MongoDB Atlas",
    description: "Base de datos para usuarios y configuracion",
    category: "database",
    status: mongoUri ? "connected" : "not_configured",
    ...(!mongoUri ? { error: "MONGODB_URI no configurada" } : {}),
  });

  // ── Google Sheets ─────────────────────────────────────

  const sheetsOk = !!(process.env.PALOMA_KEY && process.env.PALOMA_MAIL);
  results.push({
    id: "google-sheets",
    name: "Google Sheets API",
    description: "Fuente de datos para registros politicos y usuarios",
    category: "sheets",
    status: sheetsOk ? "connected" : "not_configured",
    ...(!sheetsOk ? { error: "PALOMA_KEY o PALOMA_MAIL no configuradas" } : {}),
  });

  const territorialId = process.env.TERRITORIAL_SHEETS_ID;
  results.push({
    id: "territorial-sheets",
    name: "Google Sheets Territorial",
    description: "Datos de analisis territorial y demografico",
    category: "sheets",
    status: territorialId ? "connected" : "not_configured",
    ...(!territorialId ? { error: "TERRITORIAL_SHEETS_ID no configurada" } : {}),
  });

  // ── Messaging ─────────────────────────────────────────

  const evoUrl = process.env.EVOLUTION_API_URL || "";
  const evoKey = process.env.EVOLUTION_API_KEY || "";
  if (evoUrl && evoKey) {
    const evo = await checkConnection(`${evoUrl}/instance/fetchInstances`, { headers: { apikey: evoKey } });
    results.push({
      id: "evolution-api",
      name: "Evolution API (WhatsApp)",
      description: "Servicio de mensajeria WhatsApp",
      category: "messaging",
      status: evo.ok ? "connected" : "error",
      latency: evo.latency,
      error: evo.error,
    });
  } else {
    results.push({
      id: "evolution-api",
      name: "Evolution API (WhatsApp)",
      description: "Servicio de mensajeria WhatsApp",
      category: "messaging",
      status: "not_configured",
      error: "EVOLUTION_API_URL o EVOLUTION_API_KEY no configuradas",
    });
  }

  // ── AI Services ───────────────────────────────────────

  const openaiKey = process.env.OPENAI_API_KEY;
  results.push({
    id: "openai",
    name: "OpenAI API",
    description: "Modelos GPT para generacion de texto y embeddings",
    category: "ai",
    status: openaiKey ? "connected" : "not_configured",
    ...(!openaiKey ? { error: "OPENAI_API_KEY no configurada" } : {}),
  });

  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  results.push({
    id: "anthropic",
    name: "Anthropic API",
    description: "Modelos Claude para analisis e inteligencia",
    category: "ai",
    status: anthropicKey ? "connected" : "not_configured",
    ...(!anthropicKey ? { error: "ANTHROPIC_API_KEY no configurada" } : {}),
  });

  // ── Social Media ──────────────────────────────────────

  const socialCheck = await checkConnection(`${palomaUrl}/api/social/settings`);
  results.push({
    id: "social-media",
    name: "Monitor Redes Sociales",
    description: "Monitoreo de menciones y sentimiento en redes",
    category: "media",
    status: socialCheck.ok ? "connected" : "error",
    latency: socialCheck.latency,
    error: socialCheck.error,
  });

  const twitterKey = process.env.TWITTER_API_KEY;
  results.push({
    id: "twitter-api",
    name: "Twitter / X API",
    description: "Publicacion y monitoreo en Twitter/X",
    category: "media",
    status: twitterKey ? "connected" : "not_configured",
    ...(!twitterKey ? { error: "TWITTER_API_KEY no configurada" } : {}),
  });

  const ytKey = process.env.YOUTUBE_API_KEY;
  results.push({
    id: "youtube-api",
    name: "YouTube Data API",
    description: "Analisis de videos y canal de YouTube",
    category: "media",
    status: ytKey ? "connected" : "not_configured",
    ...(!ytKey ? { error: "YOUTUBE_API_KEY no configurada" } : {}),
  });

  const metaId = process.env.META_APP_ID;
  results.push({
    id: "meta-api",
    name: "Meta / Instagram API",
    description: "Publicacion y analiticas de Instagram y Facebook",
    category: "media",
    status: metaId ? "connected" : "not_configured",
    ...(!metaId ? { error: "META_APP_ID no configurada" } : {}),
  });

  // ── Email / Notifications ─────────────────────────────

  const resendKey = process.env.RESEND_API_KEY;
  results.push({
    id: "resend",
    name: "Resend (Email)",
    description: "Servicio de envio de emails transaccionales",
    category: "email",
    status: resendKey ? "connected" : "not_configured",
    ...(!resendKey ? { error: "RESEND_API_KEY no configurada" } : {}),
  });

  // ── Tools ─────────────────────────────────────────────

  const firecrawlUrl = process.env.FIRECRAWL_URL;
  if (firecrawlUrl) {
    const fc = await checkConnection(firecrawlUrl);
    results.push({
      id: "firecrawl",
      name: "Firecrawl",
      description: "Web scraping y extraccion de contenido",
      category: "tools",
      status: fc.ok ? "connected" : "error",
      latency: fc.latency,
      error: fc.error,
    });
  } else {
    results.push({
      id: "firecrawl",
      name: "Firecrawl",
      description: "Web scraping y extraccion de contenido",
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

  // ── Custom connections ────────────────────────────────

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
