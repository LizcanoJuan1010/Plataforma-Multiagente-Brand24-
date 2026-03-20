import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { checkNumber } from "@/lib/evolutionClient";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const instanceName = `paloma_${session.user.id}`;
  const { phone } = await req.json();

  if (!phone) {
    return NextResponse.json({ error: "Se requiere phone" }, { status: 400 });
  }

  try {
    const result = await checkNumber(instanceName, phone);
    return NextResponse.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
