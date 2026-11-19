import { NextResponse } from "next/server";
import { z } from "zod";
import { runAgentMessage } from "@/lib/agent-turn";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const bodySchema = z.object({
  message: z.string().min(1).max(200_000),
});

export async function POST(request: Request) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid body", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const reply = await runAgentMessage(parsed.data.message);
    return NextResponse.json({ reply });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const isConfig =
      /LLM API key|API key not set|Waterfall LLM gateway is enabled but gatewayUrl is empty/i.test(
        msg,
      );
    return NextResponse.json(
      { error: msg },
      { status: isConfig ? 503 : 500 },
    );
  }
}
