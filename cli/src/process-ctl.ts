import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import type { HaathConfigFile } from "./config-file.js";
import {
  asmpLogPath,
  asmpPidPath,
  gatewayDir,
  gatewayLogPath,
  gatewayPidPath,
  ensureRunDir,
  repoRoot,
} from "./paths.js";
import { resolveAsmpStartCommand, resolveAsmpStartCwd } from "./config-file.js";

export function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function readPidFile(path: string): number | undefined {
  try {
    const raw = fs.readFileSync(path, "utf8").trim();
    const n = Number.parseInt(raw, 10);
    return Number.isFinite(n) ? n : undefined;
  } catch {
    return undefined;
  }
}

export function writePidFile(path: string, pid: number): void {
  fs.writeFileSync(path, `${pid}\n`, "utf8");
}

export function removePidFile(path: string): void {
  try {
    fs.unlinkSync(path);
  } catch {
    /* ignore */
  }
}

function nextExecutable(gd: string): string | undefined {
  const base = `${gd}/node_modules/.bin/next`;
  if (fs.existsSync(base)) {
    return base;
  }
  if (fs.existsSync(`${base}.cmd`)) {
    return `${base}.cmd`;
  }
  return undefined;
}

export function stopByPidFile(
  pidPath: string,
  label: string,
): { stopped: boolean; message: string } {
  const pid = readPidFile(pidPath);
  if (pid === undefined) {
    return { stopped: false, message: `No PID file for ${label}` };
  }
  if (!isPidAlive(pid)) {
    removePidFile(pidPath);
    return { stopped: false, message: `${label} PID ${pid} not running (cleaned stale PID file)` };
  }
  try {
    process.kill(pid, "SIGTERM");
  } catch (e) {
    return {
      stopped: false,
      message: `Failed to signal ${label} (${pid}): ${e instanceof Error ? e.message : e}`,
    };
  }
  removePidFile(pidPath);
  return { stopped: true, message: `Sent SIGTERM to ${label} (pid ${pid})` };
}

export function startGateway(options: { prod: boolean; port: number }): { ok: boolean; message: string } {
  const gd = gatewayDir();
  const nextBin = nextExecutable(gd);
  if (!nextBin) {
    return {
      ok: false,
      message: `Next.js not found in ${gd}. Run: haath init   (or cd gateway && npm install)`,
    };
  }

  const existing = readPidFile(gatewayPidPath());
  if (existing !== undefined && isPidAlive(existing)) {
    return {
      ok: false,
      message: `Gateway already running (pid ${existing}). Stop first or use gateway restart.`,
    };
  }
  if (existing !== undefined) {
    removePidFile(gatewayPidPath());
  }

  ensureRunDir();
  const logFd = fs.openSync(gatewayLogPath(), "a");
  const sub = options.prod ? "start" : "dev";
  const args = [sub, "-p", String(options.port)];

  const child = spawn(nextBin, args, {
    cwd: gd,
    detached: true,
    stdio: ["ignore", logFd, logFd],
    env: { ...process.env },
  });
  child.unref();
  fs.closeSync(logFd);

  if (!child.pid) {
    return { ok: false, message: "Failed to spawn gateway process" };
  }

  writePidFile(gatewayPidPath(), child.pid);
  return {
    ok: true,
    message: `Gateway starting (pid ${child.pid}) on port ${options.port}. Logs: ${gatewayLogPath()}`,
  };
}

/** Start the bundled \`asmp-server/dist/index.js\` from this repo / npm package (uses REDIS_URL). */
export function startBundledAsmp(): { ok: boolean; message: string } {
  const repo = repoRoot();
  const dist = path.join(repo, "asmp-server", "dist", "index.js");
  if (!fs.existsSync(dist)) {
    return {
      ok: false,
      message: `asmp-server not built: missing ${dist}`,
    };
  }

  const existing = readPidFile(asmpPidPath());
  if (existing !== undefined && isPidAlive(existing)) {
    return {
      ok: false,
      message: `Main ASMP already running (pid ${existing}). Stop first: haath stop`,
    };
  }
  if (existing !== undefined) {
    removePidFile(asmpPidPath());
  }

  ensureRunDir();
  const cwd = path.join(repo, "asmp-server");
  const logFd = fs.openSync(asmpLogPath(), "a");

  const child = spawn(process.execPath, [dist], {
    cwd,
    detached: true,
    stdio: ["ignore", logFd, logFd],
    env: { ...process.env },
  });
  child.unref();
  fs.closeSync(logFd);

  if (!child.pid) {
    return { ok: false, message: "Failed to spawn bundled asmp-server" };
  }

  writePidFile(asmpPidPath(), child.pid);
  return {
    ok: true,
    message: `Bundled asmp-server starting (pid ${child.pid}). Logs: ${asmpLogPath()}`,
  };
}

export function startMainAsmp(cfg: HaathConfigFile): { ok: boolean; message: string } {
  const cmd = resolveAsmpStartCommand(cfg);
  if (!cmd) {
    return {
      ok: false,
      message:
        "No start command. Set asmpServer.startCommand in haath.json or HAATH_ASMP_START_COMMAND in the environment.",
    };
  }

  const existing = readPidFile(asmpPidPath());
  if (existing !== undefined && isPidAlive(existing)) {
    return {
      ok: false,
      message: `Main ASMP already running (pid ${existing}). Stop first or use asmp restart.`,
    };
  }
  if (existing !== undefined) {
    removePidFile(asmpPidPath());
  }

  ensureRunDir();
  const cwd = resolveAsmpStartCwd(cfg);
  const logFd = fs.openSync(asmpLogPath(), "a");

  const child = spawn(process.platform === "win32" ? process.env.ComSpec || "cmd.exe" : "sh", process.platform === "win32" ? ["/c", cmd] : ["-c", cmd], {
    cwd,
    detached: true,
    stdio: ["ignore", logFd, logFd],
    env: { ...process.env },
  });
  child.unref();
  fs.closeSync(logFd);

  if (!child.pid) {
    return { ok: false, message: "Failed to spawn main ASMP process" };
  }

  writePidFile(asmpPidPath(), child.pid);
  return {
    ok: true,
    message: `Main ASMP starting (pid ${child.pid}). Logs: ${asmpLogPath()}`,
  };
}
