import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getGroups, joinGroup } from "@/lib/evolutionClient";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const instanceName = `paloma_${session.user.id}`;
  try {
    const groups = await getGroups(instanceName);
    return NextResponse.json(groups || []);
  } catch {
    return NextResponse.json([]);
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (session.user.role !== "Jefe_Campana") {
    return NextResponse.json({ error: "Solo Jefe de Campana puede unirse a grupos" }, { status: 403 });
  }

  const instanceName = `paloma_${session.user.id}`;
  const { inviteCode } = await req.json();

  if (!inviteCode) {
    return NextResponse.json({ error: "Se requiere inviteCode" }, { status: 400 });
  }

  const code = inviteCode.includes("/") ? inviteCode.split("/").pop() || inviteCode : inviteCode;

  try {
    const result = await joinGroup(instanceName, code);
    return NextResponse.json({ success: true, result });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
