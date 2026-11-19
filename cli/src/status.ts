import type { HaathConfigFile } from "./config-file.js";
import { checkHttpOk, fetchJson, joinUrl } from "./http-check.js";
import { isPidAlive, readPidFile } from "./process-ctl.js";
import { asmpPidPath, gatewayPidPath } from "./paths.js";

export interface ServiceRow {
  name: string;
  state: "up" | "down" | "unknown" | "skipped";
  detail: string;
}

export async function collectStatus(
  cfg: HaathConfigFile,
  port: number,
): Promise<ServiceRow[]> {
  const base = `http://127.0.0.1:${port}`;
  const rows: ServiceRow[] = [];

  const gwHealth = await checkHttpOk(`${base}/api/v1/health`);
  rows.push({
    name: `Gateway (${port})`,
    state: gwHealth.ok ? "up" : "down",
    detail: gwHealth.ok ? "haath-gateway healthy" : gwHealth.error,
  });

  try {
    const meta = await fetchJson(`${base}/api/v1/meta`);
    rows.push({
      name: "Gateway ASMP (/asmp)",
      state: meta.ok && meta.status === 200 ? "up" : "down",
      detail:
        meta.ok && meta.status === 200
          ? "meta OK (embedded ASMP mounted with gateway)"
          : `HTTP ${meta.status}`,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    rows.push({
      name: "Gateway ASMP (/asmp)",
      state: "down",
      detail: msg,
    });
  }

  const mainUrl = cfg.agent?.asmpBaseUrl?.trim();
  if (!mainUrl) {
    rows.push({
      name: "Main ASMP (workflow)",
      state: "skipped",
      detail: "agent.asmpBaseUrl not set in haath.json",
    });
  } else {
    const healthPath = cfg.asmpServer?.healthPath?.trim() ?? "";
    const probe = healthPath ? joinUrl(mainUrl, healthPath) : mainUrl;
    const mainCheck = await checkHttpOk(probe);
    rows.push({
      name: "Main ASMP (workflow)",
      state: mainCheck.ok ? "up" : "down",
      detail: mainCheck.ok ? `GET ${probe}` : mainCheck.error,
    });
  }

  const wf = cfg.waterfall;
  if (!wf?.enabled || !wf.gatewayUrl?.trim()) {
    rows.push({
      name: "Waterfall LLM gateway",
      state: "skipped",
      detail: wf?.enabled ? "gatewayUrl empty" : "disabled in config",
    });
  } else {
    const u = wf.gatewayUrl.trim();
    const w = await checkHttpOk(u);
    rows.push({
      name: "Waterfall LLM gateway",
      state: w.ok ? "up" : "down",
      detail: w.ok ? u : w.error,
    });
  }

  const gPid = readPidFile(gatewayPidPath());
  rows.push({
    name: "Gateway process (PID file)",
    state:
      gPid === undefined ? "skipped" : isPidAlive(gPid) ? "up" : "down",
    detail:
      gPid === undefined
        ? "no ~/.haath/run/gateway.pid (started outside haath CLI?)"
        : isPidAlive(gPid)
          ? `pid ${gPid}`
          : `stale pid ${gPid}`,
  });

  const aPid = readPidFile(asmpPidPath());
  rows.push({
    name: "Main ASMP process (PID file)",
    state:
      aPid === undefined ? "skipped" : isPidAlive(aPid) ? "up" : "down",
    detail:
      aPid === undefined
        ? "no ~/.haath/run/asmp.pid"
        : isPidAlive(aPid)
          ? `pid ${aPid}`
          : `stale pid ${aPid}`,
  });

  return rows;
}
