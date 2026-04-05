import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "Jefe_Campana") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { command, args = [] } = await req.json();

  if (!command) {
    return NextResponse.json({ error: "command is required" }, { status: 400 });
  }

  // Only allow known MCP commands for safety
  const allowedPrefixes = ["npx", "node", "python", "python3", "uvx", "pip", "npm"];
  const baseCmd = command.split(/[\\/]/).pop()?.split(" ")[0] || "";
  if (!allowedPrefixes.some((p) => baseCmd.startsWith(p))) {
    return NextResponse.json(
      { error: `Comando no permitido. Prefijos validos: ${allowedPrefixes.join(", ")}` },
      { status: 400 }
    );
  }

  try {
    const fullCommand = [command, ...args].join(" ");
    const { stdout, stderr } = await execAsync(`${fullCommand} --help`, {
      timeout: 10000,
      env: { ...process.env },
    });
    return NextResponse.json({
      ok: true,
      output: stdout || stderr || "Comando encontrado correctamente",
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Error desconocido";
    return NextResponse.json({ ok: false, error: msg });
  }
}
