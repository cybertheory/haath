import { spawnSync } from "child_process";
import fs from "fs";
import path from "path";
import { ensureHaathEnvironment } from "./setup.js";
import {
  startBundledAsmp,
  startGateway,
  stopByPidFile,
} from "./process-ctl.js";
import { asmpPidPath, gatewayPidPath, repoRoot } from "./paths.js";

export type SupervisorOpts = {
  prod: boolean;
  port: number;
};

export async function startHaathSupervisor(opts: SupervisorOpts): Promise<void> {
  const prep = ensureHaathEnvironment({ npmIfMissing: true });
  if (!prep.ok) {
    console.error(prep.message);
    process.exit(1);
  }
  if (prep.message) {
    console.log(prep.message);
  }

  const repo = repoRoot();
  const asmpDist = path.join(repo, "asmp-server", "dist", "index.js");
  if (!fs.existsSync(asmpDist)) {
    console.log("Building asmp-server…");
    const r = spawnSync("npm", ["run", "build"], {
      cwd: path.join(repo, "asmp-server"),
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    if (r.status !== 0) {
      console.error("asmp-server build failed");
      process.exit(1);
    }
  }

  if (opts.prod) {
    const nextDir = path.join(repo, "gateway", ".next");
    if (!fs.existsSync(nextDir)) {
      console.log("Building gateway for production…");
      const r = spawnSync("npm", ["run", "build"], {
        cwd: path.join(repo, "gateway"),
        stdio: "inherit",
        shell: process.platform === "win32",
      });
      if (r.status !== 0) {
        console.error("gateway build failed");
        process.exit(1);
      }
    }
  }

  let redisStop: (() => Promise<void>) | null = null;
  if (!process.env.REDIS_URL?.trim()) {
    console.log("Starting in-memory Redis (redis-memory-server)…");
    try {
      const { RedisMemoryServer } = await import("redis-memory-server");
      const server = await RedisMemoryServer.create();
      await server.start();
      const host = await server.getHost();
      const port = await server.getPort();
      process.env.REDIS_URL = `redis://${host}:${port}`;
      redisStop = async () => {
        await server.stop();
      };
      console.log(`Using ${process.env.REDIS_URL}`);
    } catch (e) {
      console.error(
        "Embedded Redis failed. Set REDIS_URL to a real Redis, or reinstall:",
        e instanceof Error ? e.message : e,
      );
      process.exit(1);
    }
  }

  const asmp = startBundledAsmp();
  if (!asmp.ok) {
    console.error(asmp.message);
    if (redisStop) await redisStop();
    process.exit(1);
  }
  console.log(asmp.message);

  const gw = startGateway({ prod: opts.prod, port: opts.port });
  if (!gw.ok) {
    console.error(gw.message);
    stopByPidFile(asmpPidPath(), "main ASMP");
    if (redisStop) await redisStop();
    process.exit(1);
  }
  console.log(gw.message);

  console.log(`
Haath is running.
  Dashboard & API:  http://127.0.0.1:${opts.port}
  Agent (HTTP):     POST http://127.0.0.1:${opts.port}/api/v1/agent/message
  Agent (CLI):      haath agent -m "your message"
Press Ctrl+C to stop gateway, ASMP, and embedded Redis.
`);

  const shutdown = async () => {
    stopByPidFile(gatewayPidPath(), "gateway");
    stopByPidFile(asmpPidPath(), "main ASMP");
    if (redisStop) {
      try {
        await redisStop();
      } catch {
        /* ignore */
      }
    }
    process.exit(0);
  };

  process.once("SIGINT", () => {
    void shutdown();
  });
  process.once("SIGTERM", () => {
    void shutdown();
  });

  await new Promise<void>(() => {});
}
