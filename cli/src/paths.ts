import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";

export const DEFAULT_GATEWAY_PORT = 28657;

export function resolveHaathDataDir(): string {
  if (process.env.HAATH_DATA_DIR) {
    return path.resolve(process.env.HAATH_DATA_DIR);
  }
  return path.join(os.homedir(), ".haath");
}

export function haathJsonPath(): string {
  return path.join(resolveHaathDataDir(), "haath.json");
}

export function soulMdPath(): string {
  return path.join(resolveHaathDataDir(), "soul.md");
}

export function heartbeatMdPath(): string {
  return path.join(resolveHaathDataDir(), "heartbeat.md");
}

/** Standalone workflow server config (read at process start; not hot-reloaded). */
export function asmpServerJsonPath(): string {
  return path.join(resolveHaathDataDir(), "asmp-server.json");
}

export function runDir(): string {
  return path.join(resolveHaathDataDir(), "run");
}

export function gatewayPidPath(): string {
  return path.join(runDir(), "gateway.pid");
}

export function gatewayLogPath(): string {
  return path.join(runDir(), "gateway.log");
}

export function asmpPidPath(): string {
  return path.join(runDir(), "asmp.pid");
}

export function asmpLogPath(): string {
  return path.join(runDir(), "asmp.log");
}

/** Repository root (parent of cli/), works for both src/ and dist/ layouts. */
export function repoRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "..", "..");
}

export function gatewayDir(): string {
  if (process.env.HAATH_GATEWAY_DIR) {
    return path.resolve(process.env.HAATH_GATEWAY_DIR);
  }
  return path.join(repoRoot(), "gateway");
}

export function ensureRunDir(): void {
  fs.mkdirSync(runDir(), { recursive: true });
}
