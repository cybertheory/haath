import { NextResponse } from "next/server";
import { getGatewayEmbeddedMermaid } from "@/lib/gateway-asmp";
import {
  GATEWAY_ASMP_INITIAL_STATE,
  GATEWAY_ASMP_WORKFLOW_ID,
} from "@/lib/gateway-workflow-spec";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Same payload as `GET /api/v1/fsm/gateway` — useful next to the embedded ASMP app. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const runId = url.searchParams.get("run_id") ?? url.searchParams.get("runId");
  const download =
    url.searchParams.get("download") === "1" ||
    url.searchParams.get("download") === "true";

  const mermaid = getGatewayEmbeddedMermaid(runId);

  if (download) {
    const safeName = `${GATEWAY_ASMP_WORKFLOW_ID.replace(/[^a-zA-Z0-9_-]/g, "_")}.mmd`;
    return new NextResponse(mermaid, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeName}"`,
      },
    });
  }

  return NextResponse.json({
    workflowId: GATEWAY_ASMP_WORKFLOW_ID,
    initialState: GATEWAY_ASMP_INITIAL_STATE,
    runId: runId || null,
    mermaid,
  });
}
