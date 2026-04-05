import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

export interface McpServerConfig {
  id: string;
  name: string;
  description: string;
  command: string;
  args: string[];
  env: Record<string, string>;
  status: "active" | "inactive" | "error";
  createdAt: string;
  lastPing?: string;
}

// In-memory store (in production this would be in MongoDB)
const MCP_STORAGE_KEY = "mcp_servers";

function getServersFromGlobal(): McpServerConfig[] {
  const g = globalThis as unknown as Record<string, McpServerConfig[]>;
  return g[MCP_STORAGE_KEY] || [];
}

function setServersToGlobal(servers: McpServerConfig[]) {
  const g = globalThis as unknown as Record<string, McpServerConfig[]>;
  g[MCP_STORAGE_KEY] = servers;
}

async function requireAdmin() {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "Jefe_Campana") {
    return null;
  }
  return session;
}

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ servers: getServersFromGlobal() });
}

export async function POST(req: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { name, description, command, args, env } = body;

  if (!name || !command) {
    return NextResponse.json({ error: "name and command are required" }, { status: 400 });
  }

  const servers = getServersFromGlobal();
  const newServer: McpServerConfig = {
    id: `mcp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    name,
    description: description || "",
    command,
    args: args || [],
    env: env || {},
    status: "inactive",
    createdAt: new Date().toISOString(),
  };

  servers.push(newServer);
  setServersToGlobal(servers);

  return NextResponse.json({ server: newServer }, { status: 201 });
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

  const servers = getServersFromGlobal();
  const idx = servers.findIndex((s) => s.id === id);
  if (idx === -1) {
    return NextResponse.json({ error: "Server not found" }, { status: 404 });
  }

  servers[idx] = { ...servers[idx], ...updates };
  setServersToGlobal(servers);

  return NextResponse.json({ server: servers[idx] });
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

  let servers = getServersFromGlobal();
  servers = servers.filter((s) => s.id !== id);
  setServersToGlobal(servers);

  return NextResponse.json({ ok: true });
}
