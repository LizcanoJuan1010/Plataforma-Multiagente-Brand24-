import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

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

function getAll(): CustomConnection[] {
  const g = globalThis as unknown as Record<string, CustomConnection[]>;
  return g[CUSTOM_STORAGE_KEY] || [];
}

function saveAll(connections: CustomConnection[]) {
  const g = globalThis as unknown as Record<string, CustomConnection[]>;
  g[CUSTOM_STORAGE_KEY] = connections;
}

async function requireAdmin() {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "Jefe_Campana") return null;
  return session;
}

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ connections: getAll() });
}

export async function POST(req: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { name, description, category, url, method, headers } = body;

  if (!name || !url) {
    return NextResponse.json({ error: "name and url are required" }, { status: 400 });
  }

  const connections = getAll();
  const newConn: CustomConnection = {
    id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    name,
    description: description || "",
    category: category || "backend",
    url,
    method: method || "GET",
    headers: headers || {},
  };

  connections.push(newConn);
  saveAll(connections);

  return NextResponse.json({ connection: newConn }, { status: 201 });
}

export async function PUT(req: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { id, ...updates } = body;

  if (!id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }

  const connections = getAll();
  const idx = connections.findIndex((c) => c.id === id);
  if (idx === -1) {
    return NextResponse.json({ error: "Connection not found" }, { status: 404 });
  }

  connections[idx] = { ...connections[idx], ...updates };
  saveAll(connections);

  return NextResponse.json({ connection: connections[idx] });
}

export async function DELETE(req: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");

  if (!id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }

  let connections = getAll();
  connections = connections.filter((c) => c.id !== id);
  saveAll(connections);

  return NextResponse.json({ ok: true });
}
