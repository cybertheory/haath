import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function decodeMermaidHtmlFragment(raw: string): string {
  return raw
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .trim();
}

/** Try machine JSON first (`/fsm/mermaid.json`), then HTML from Hono `GET /visualize`. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const baseRaw = url.searchParams.get("baseUrl") ?? url.searchParams.get("url");
  const runId = url.searchParams.get("run_id") ?? url.searchParams.get("runId");
  const download =
    url.searchParams.get("download") === "1" ||
    url.searchParams.get("download") === "true";

  if (!baseRaw?.trim()) {
    return NextResponse.json(
      { error: "Missing baseUrl (or url) query parameter" },
      { status: 400 },
    );
  }

  let base: string;
  try {
    const u = new URL(baseRaw.trim());
    base = `${u.protocol}//${u.host}${u.pathname.replace(/\/$/, "")}`;
  } catch {
    return NextResponse.json({ error: "Invalid baseUrl" }, { status: 400 });
  }

  const runQ = runId ? `?run_id=${encodeURIComponent(runId)}` : "";

  try {
    const jsonRes = await fetch(`${base}/fsm/mermaid.json${runQ}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (jsonRes.ok) {
      const body = (await jsonRes.json()) as {
        mermaid?: string;
        workflowId?: string;
        initialState?: string;
        runId?: string | null;
      };
      if (typeof body.mermaid === "string") {
        if (download) {
          const id = (body.workflowId ?? "remote-fsm").replace(/[^a-zA-Z0-9_-]/g, "_");
          return new NextResponse(body.mermaid, {
            status: 200,
            headers: {
              "Content-Type": "text/plain; charset=utf-8",
              "Content-Disposition": `attachment; filename="${id}.mmd"`,
            },
          });
        }
        return NextResponse.json(body);
      }
    }
  } catch {
    /* fall through */
  }

  try {
    const vizUrl = `${base}/visualize${runQ}`;
    const htmlRes = await fetch(vizUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: { Accept: "text/html" },
    });
    if (!htmlRes.ok) {
      return NextResponse.json(
        {
          error: "Could not load FSM from remote",
          detail: `GET /fsm/mermaid.json and GET /visualize failed (last status ${htmlRes.status})`,
        },
        { status: 502 },
      );
    }
    const html = await htmlRes.text();
    const m = html.match(
      /<pre[^>]*class="[^"]*mermaid[^"]*"[^>]*>([\s\S]*?)<\/pre>/i,
    );
    if (!m?.[1]) {
      return NextResponse.json(
        { error: "No mermaid block in /visualize HTML" },
        { status: 502 },
      );
    }
    const mermaid = decodeMermaidHtmlFragment(m[1]);
    const payload = {
      workflowId: "remote",
      initialState: null as string | null,
      runId: runId ?? null,
      mermaid,
      source: "visualize_html",
    };
    if (download) {
      return new NextResponse(mermaid, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Disposition": 'attachment; filename="remote-fsm.mmd"',
        },
      });
    }
    return NextResponse.json(payload);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json(
      { error: "Remote FSM fetch failed", detail: message },
      { status: 502 },
    );
  }
}
