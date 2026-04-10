import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/serverAuth";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || session.user.role !== "Jefe_Campana") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { url, method = "GET", headers = {} } = await req.json();

  if (!url) {
    return NextResponse.json({ error: "url is required" }, { status: 400 });
  }

  const start = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, {
      method,
      headers,
      signal: controller.signal,
    });
    clearTimeout(timer);
    const latency = Date.now() - start;

    return NextResponse.json({
      ok: res.ok || res.status < 500,
      status: res.status,
      statusText: res.statusText,
      latency,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Error desconocido";
    return NextResponse.json({
      ok: false,
      error: msg,
      latency: Date.now() - start,
    });
  }
}
