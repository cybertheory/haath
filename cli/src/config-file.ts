import fs from "fs";
import os from "os";
import path from "path";
import { haathJsonPath } from "./paths.js";

export interface HaathConfigFile {
  agent?: {
    asmpBaseUrl?: string;
    name?: string;
    notes?: string;
  };
  asmpServer?: {
    startCommand?: string;
    cwd?: string;
    healthPath?: string;
  };
  waterfall?: {
    enabled?: boolean;
    gatewayUrl?: string;
  };
  model?: {
    apiKey?: string;
  };
}

function expandHome(p: string): string {
  if (p.startsWith("~/")) {
    return path.join(os.homedir(), p.slice(2));
  }
  return path.resolve(p);
}

export function readHaathConfigFile(): HaathConfigFile {
  const jsonPath = haathJsonPath();
  try {
    const raw = fs.readFileSync(jsonPath, "utf8");
    return JSON.parse(raw) as HaathConfigFile;
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code === "ENOENT") {
      return {};
    }
    throw e;
  }
}

export function resolveAsmpStartCommand(cfg: HaathConfigFile): string | undefined {
  return process.env.HAATH_ASMP_START_COMMAND?.trim() || cfg.asmpServer?.startCommand?.trim();
}

export function resolveAsmpStartCwd(cfg: HaathConfigFile): string {
  if (process.env.HAATH_ASMP_START_CWD) {
    return expandHome(process.env.HAATH_ASMP_START_CWD);
  }
  if (cfg.asmpServer?.cwd) {
    return expandHome(cfg.asmpServer.cwd);
  }
  return process.cwd();
}
