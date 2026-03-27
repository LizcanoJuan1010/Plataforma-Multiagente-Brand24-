import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { sendText, sendMedia } from "@/lib/evolutionClient";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const instanceName = `paloma_${session.user.id}`;
  const body = await req.json();
  const { phone, message, mediaUrl, caption, mediaType } = body;

  if (!phone) {
    return NextResponse.json({ error: "Se requiere phone" }, { status: 400 });
  }

  try {
    if (mediaUrl) {
      const result = await sendMedia(instanceName, phone, mediaUrl, caption || "", mediaType || "image");
      return NextResponse.json({ success: true, result });
    } else if (message) {
      const result = await sendText(instanceName, phone, message);
      return NextResponse.json({ success: true, result });
    } else {
      return NextResponse.json({ error: "Se requiere message o mediaUrl" }, { status: 400 });
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
