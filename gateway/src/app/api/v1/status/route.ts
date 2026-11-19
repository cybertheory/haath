import { spawnSync } from "child_process";
import { NextResponse } from "next/server";
import { HAATH_ASMP_BASE_PATH, HAATH_GATEWAY_PORT } from "@/lib/constants";
import { readHaathConfig } from "@/lib/haath-store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function clrunAvailable(): boolean {
  const r = spawnSync("clrun", ["--version"], {
    encoding: "utf8",
    timeout: 4000,
    shell: false,
  });
  return r.status === 0;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = url.origin;

  const api = { ok: true as boolean, port: HAATH_GATEWAY_PORT };

  let embeddedAsmp: { ok: boolean; status: number; error?: string } = {
    ok: false,
    status: 0,
  };
  try {
    const r = await fetch(`${origin}${HAATH_ASMP_BASE_PATH}`, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    embeddedAsmp = { ok: r.ok, status: r.status };
  } catch (e) {
    embeddedAsmp = {
      ok: false,
      status: 0,
      error: e instanceof Error ? e.message : String(e),
    };
  }

  let standaloneAsmp:
    | { configured: false }
    | {
        configured: true;
        baseUrl: string;
        ok: boolean;
        status?: number;
        error?: string;
      } = { configured: false };

  try {
    const cfg = await readHaathConfig();
    const base = cfg.agent.asmpBaseUrl?.replace(/\/$/, "").trim() ?? "";
    if (base) {
      const healthPath = cfg.asmpServer?.healthPath ?? "";
      const probeUrl = `${base}${healthPath || "/"}`;
      try {
        const r = await fetch(probeUrl, {
          method: "GET",
          cache: "no-store",
          signal: AbortSignal.timeout(6000),
        });
        standaloneAsmp = {
          configured: true,
          baseUrl: base,
          ok: r.ok,
          status: r.status,
        };
      } catch (e) {
        standaloneAsmp = {
          configured: true,
          baseUrl: base,
          ok: false,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    }
  } catch {
    /* config unreadable — leave standaloneAsmp as configured: false */
  }

  return NextResponse.json({
    ok: true,
    service: "haath-gateway",
    api,
    embeddedAsmp: { path: HAATH_ASMP_BASE_PATH, ...embeddedAsmp },
    standaloneAsmp,
    clrun: { installed: clrunAvailable() },
  });
}
