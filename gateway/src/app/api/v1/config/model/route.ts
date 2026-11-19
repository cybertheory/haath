import { NextResponse } from "next/server";
import {
  readHaathConfig,
  writeHaathConfig,
  haathModelPatchSchema,
  modelSchema,
} from "@/lib/haath-store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const config = await readHaathConfig();
    return NextResponse.json(config.model ?? modelSchema.parse({}));
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to read model config";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body: unknown = await request.json();
    const parsed = haathModelPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid model patch", details: parsed.error.flatten() },
        { status: 400 },
      );
    }
    const cur = await readHaathConfig();
    const mergedModel = { ...(cur.model ?? modelSchema.parse({})), ...parsed.data };
    const saved = await writeHaathConfig({
      ...cur,
      model: mergedModel,
    });
    return NextResponse.json(saved.model ?? modelSchema.parse({}));
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to patch model";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
