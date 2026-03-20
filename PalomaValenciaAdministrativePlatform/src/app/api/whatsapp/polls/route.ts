import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { sendPoll } from "@/lib/evolutionClient";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const instanceName = `paloma_${session.user.id}`;
  const { question, options, recipients } = await req.json();

  if (!question || !options || options.length < 2 || !recipients?.length) {
    return NextResponse.json(
      { error: "Se requiere question, options (min 2) y recipients" },
      { status: 400 }
    );
  }

  const results = [];
  for (const recipient of recipients) {
    try {
      const result = await sendPoll(instanceName, recipient, question, options);
      results.push({ recipient, success: true, messageId: result?.key?.id });
      // Rate limiting
      if (recipients.length > 1) {
        await new Promise(r => setTimeout(r, 3000));
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error";
      results.push({ recipient, success: false, error: msg });
    }
  }

  return NextResponse.json({ success: true, results });
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const palomaOsUrl = process.env.PALOMA_OS_URL || "http://localhost:8000";
  try {
    const res = await fetch(`${palomaOsUrl}/api/whatsapp/polls`);
    if (res.ok) return NextResponse.json(await res.json());
    return NextResponse.json([]);
  } catch {
    return NextResponse.json([]);
  }
}
