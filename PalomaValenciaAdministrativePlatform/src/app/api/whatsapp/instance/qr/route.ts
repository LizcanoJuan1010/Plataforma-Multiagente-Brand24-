import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectInstance } from "@/lib/evolutionClient";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const instanceName = `paloma_${session.user.id}`;
  try {
    const result = await connectInstance(instanceName);
    return NextResponse.json({
      qr: result?.base64 || result?.qrcode?.base64 || "",
      state: result?.state || "qr_pending",
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error";
    return NextResponse.json({ error: msg, qr: "", state: "error" }, { status: 500 });
  }
}
