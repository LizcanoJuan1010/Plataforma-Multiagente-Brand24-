import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { createInstance, getConnectionState, logoutInstance, connectInstance } from "@/lib/evolutionClient";

async function getInstanceName() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  return `paloma_${session.user.id}`;
}

export async function POST() {
  const instanceName = await getInstanceName();
  if (!instanceName) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  try {
    const result = await createInstance(instanceName);
    return NextResponse.json(result);
  } catch {
    // Instance may already exist, try connecting
    try {
      const result = await connectInstance(instanceName);
      return NextResponse.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error";
      return NextResponse.json({ error: msg }, { status: 500 });
    }
  }
}

export async function GET() {
  const instanceName = await getInstanceName();
  if (!instanceName) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  try {
    const state = await getConnectionState(instanceName);
    return NextResponse.json(state);
  } catch {
    return NextResponse.json({ state: "disconnected" });
  }
}

export async function DELETE() {
  const instanceName = await getInstanceName();
  if (!instanceName) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  try {
    const result = await logoutInstance(instanceName);
    return NextResponse.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
