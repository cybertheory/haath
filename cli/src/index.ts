#!/usr/bin/env node
import { spawn } from "child_process";
import fs from "fs";
import { Command } from "commander";
import { readHaathConfigFile } from "./config-file.js";
import {
  asmpPidPath,
  asmpServerJsonPath,
  DEFAULT_GATEWAY_PORT,
  gatewayPidPath,
  haathJsonPath,
  heartbeatMdPath,
  repoRoot,
  soulMdPath,
} from "./paths.js";
import { ensureHaathEnvironment } from "./setup.js";
import {
  startGateway,
  startMainAsmp,
  stopByPidFile,
} from "./process-ctl.js";
import { collectStatus, type ServiceRow } from "./status.js";

function gatewayPortFromEnv(): number {
  const n = Number.parseInt(process.env.HAATH_GATEWAY_PORT ?? "", 10);
  return Number.isFinite(n) ? n : DEFAULT_GATEWAY_PORT;
}

function printStatusTable(rows: ServiceRow[]): void {
  const w = Math.max(...rows.map((r) => r.name.length), 24);
  for (const r of rows) {
    const pad = r.name.padEnd(w);
    console.log(`${pad}  ${r.state.padEnd(8)}  ${r.detail}`);
  }
}

function openUrl(url: string): void {
  const platform = process.platform;
  if (platform === "darwin") {
    spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
  } else if (platform === "win32") {
    spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
  } else {
    spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
  }
}

function runEditor(file: string): void {
  const ed = process.env.VISUAL || process.env.EDITOR;
  if (!ed) {
    console.error("Set EDITOR or VISUAL to edit config (e.g. export EDITOR=vim).");
    process.exitCode = 1;
    return;
  }
  const child = spawn(ed, [file], { stdio: "inherit" });
  child.on("exit", (code) => {
    process.exitCode = code ?? 0;
  });
}

const program = new Command();
program
  .name("haath")
  .description("Haath control plane CLI — gateway, main ASMP, status, config, dashboard")
  .version("0.1.0");

program
  .command("init")
  .description(
    "Ensure ~/.haath/haath.json, soul.md, heartbeat.md exist and run npm install in gateway + asmp-server",
  )
  .option("--skip-install", "only create missing data files; do not run npm install", false)
  .action((opts: { skipInstall?: boolean }) => {
    const r = ensureHaathEnvironment({
      npmIfMissing: false,
      npmAlways: !opts.skipInstall,
    });
    if (!r.ok) {
      console.error(r.message);
      process.exitCode = 1;
      return;
    }
    if (r.message) {
      console.log(r.message);
    }
    if (r.created.length === 0 && opts.skipInstall) {
      console.log("Haath data files already present (nothing created).");
    }
    if (!opts.skipInstall) {
      console.log("Dependencies installed for gateway and asmp-server (when present).");
    }
    console.log(`Config: ${haathJsonPath()}`);
    console.log(`Soul:   ${soulMdPath()}`);
    console.log(`Heartbeat: ${heartbeatMdPath()}`);
  });

program
  .command("start")
  .description(
    "Start in-memory Redis (if REDIS_URL unset), bundled asmp-server, and gateway — then block until Ctrl+C",
  )
  .option("--prod", "run next start instead of dev (builds gateway if needed)", false)
  .option(
    "-p, --port <n>",
    "gateway port",
    (v) => Number.parseInt(v, 10),
    gatewayPortFromEnv(),
  )
  .action(async (opts: { prod: boolean; port: number }) => {
    const { startHaathSupervisor } = await import("./supervisor.js");
    const cfgFile = readHaathConfigFile();
    if (!cfgFile.model?.apiKey?.trim()) {
      console.log(
        "Tip: Set the LLM API key in the dashboard → LLM Gateway (saved to ~/.haath/haath.json) before using haath agent or POST /api/v1/agent/message.",
      );
    }
    await startHaathSupervisor({ prod: opts.prod, port: opts.port });
  });

program
  .command("stop")
  .description("Stop gateway and bundled/main ASMP (SIGTERM via PID files under ~/.haath/run/)")
  .action(() => {
    const g = stopByPidFile(gatewayPidPath(), "gateway");
    const a = stopByPidFile(asmpPidPath(), "main ASMP");
    console.log(g.message);
    console.log(a.message);
  });

program
  .command("agent")
  .description("Send one message to the gateway agent API (gateway must be running)")
  .requiredOption("-m, --message <text>", "message to send")
  .option(
    "-p, --port <n>",
    "gateway port",
    (v) => Number.parseInt(v, 10),
    gatewayPortFromEnv(),
  )
  .action(async (opts: { message: string; port: number }) => {
    const url = `http://127.0.0.1:${opts.port}/api/v1/agent/message`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: opts.message }),
      });
    } catch (e) {
      console.error(
        `Cannot reach gateway at ${url}. Is \`haath start\` running?`,
        e instanceof Error ? e.message : e,
      );
      process.exitCode = 1;
      return;
    }
    const text = await res.text();
    let json: { reply?: string; error?: string };
    try {
      json = JSON.parse(text) as { reply?: string; error?: string };
    } catch {
      console.error(text);
      process.exitCode = 1;
      return;
    }
    if (!res.ok) {
      console.error(json.error ?? text);
      process.exitCode = 1;
      return;
    }
    console.log(json.reply ?? "");
  });

program
  .command("status")
  .description("Check gateway, embedded ASMP, main ASMP, Waterfall URL, and PID files")
  .option("-p, --port <n>", "gateway port", (v) => Number.parseInt(v, 10), gatewayPortFromEnv())
  .option("--json", "print machine-readable JSON")
  .action(async (opts: { port: number; json?: boolean }) => {
    const cfg = readHaathConfigFile();
    const rows = await collectStatus(cfg, opts.port);
    if (opts.json) {
      console.log(JSON.stringify({ port: opts.port, services: rows }, null, 2));
    } else {
      console.log(`Haath status (gateway http://127.0.0.1:${opts.port})\n`);
      printStatusTable(rows);
    }
  });

const gw = program.command("gateway").description("Start or stop the Agent Gateway (Next.js)");

gw.command("start")
  .description("Start the gateway in the background (logs under ~/.haath/run/)")
  .option("--prod", "run production server (run `next build` in gateway/ first)", false)
  .option("-p, --port <n>", "listen port", (v) => Number.parseInt(v, 10), gatewayPortFromEnv())
  .action((opts: { prod: boolean; port: number }) => {
    const prep = ensureHaathEnvironment({ npmIfMissing: true });
    if (!prep.ok) {
      console.error(prep.message);
      process.exitCode = 1;
      return;
    }
    if (prep.message) {
      console.log(prep.message);
    }
    if (opts.prod) {
      const gd = `${repoRoot()}/gateway/.next`;
      if (!fs.existsSync(gd)) {
        console.error("No gateway/.next — run: cd gateway && npm run build");
        process.exitCode = 1;
        return;
      }
    }
    const r = startGateway({ prod: opts.prod, port: opts.port });
    console.log(r.message);
    process.exitCode = r.ok ? 0 : 1;
  });

gw.command("stop")
  .description("Stop the gateway process recorded in ~/.haath/run/gateway.pid")
  .action(() => {
    const r = stopByPidFile(gatewayPidPath(), "gateway");
    console.log(r.message);
    process.exitCode = r.stopped ? 0 : 0;
  });

gw.command("restart")
  .description("gateway stop then start")
  .option("--prod", "run production server", false)
  .option("-p, --port <n>", "listen port", (v) => Number.parseInt(v, 10), gatewayPortFromEnv())
  .action((opts: { prod: boolean; port: number }) => {
    stopByPidFile(gatewayPidPath(), "gateway");
    const prep = ensureHaathEnvironment({ npmIfMissing: true });
    if (!prep.ok) {
      console.error(prep.message);
      process.exitCode = 1;
      return;
    }
    if (prep.message) {
      console.log(prep.message);
    }
    if (opts.prod) {
      const gd = `${repoRoot()}/gateway/.next`;
      if (!fs.existsSync(gd)) {
        console.error("No gateway/.next — run: cd gateway && npm run build");
        process.exitCode = 1;
        return;
      }
    }
    const r = startGateway({ prod: opts.prod, port: opts.port });
    console.log(r.message);
    process.exitCode = r.ok ? 0 : 1;
  });

const asmp = program.command("asmp").description("Main workflow ASMP server (not the gateway /asmp app)");

function restartMainAsmpCycle(options: { configReloadHint: boolean }): void {
  stopByPidFile(asmpPidPath(), "main ASMP");
  const prep = ensureHaathEnvironment({ npmIfMissing: true });
  if (!prep.ok) {
    console.error(prep.message);
    process.exitCode = 1;
    return;
  }
  if (prep.message) {
    console.log(prep.message);
  }
  const cfg = readHaathConfigFile();
  const r = startMainAsmp(cfg);
  console.log(r.message);
  if (r.ok && options.configReloadHint) {
    console.log(
      `Reloaded from disk: ${asmpServerJsonPath()} (workflow is only read when the process starts).`,
    );
  }
  process.exitCode = r.ok ? 0 : 1;
}

asmp.command("start")
  .description("Run asmpServer.startCommand (or HAATH_ASMP_START_COMMAND) in the background")
  .action(() => {
    const prep = ensureHaathEnvironment({ npmIfMissing: true });
    if (!prep.ok) {
      console.error(prep.message);
      process.exitCode = 1;
      return;
    }
    if (prep.message) {
      console.log(prep.message);
    }
    const cfg = readHaathConfigFile();
    const r = startMainAsmp(cfg);
    console.log(r.message);
    process.exitCode = r.ok ? 0 : 1;
  });

asmp.command("stop")
  .description("Stop the process in ~/.haath/run/asmp.pid")
  .action(() => {
    const r = stopByPidFile(asmpPidPath(), "main ASMP");
    console.log(r.message);
    process.exitCode = 0;
  });

asmp
  .command("restart")
  .description("Stop then start main ASMP (uses haath.json asmpServer.startCommand)")
  .action(() => {
    restartMainAsmpCycle({ configReloadHint: false });
  });

asmp
  .command("reload")
  .description(
    "Same as restart: stop then start so a new process re-reads ~/.haath/asmp-server.json (no hot reload while running)",
  )
  .action(() => {
    restartMainAsmpCycle({ configReloadHint: true });
  });

asmp
  .command("apply-config")
  .description("Alias for haath asmp reload — use after editing ~/.haath/asmp-server.json")
  .action(() => {
    restartMainAsmpCycle({ configReloadHint: true });
  });

asmp
  .command("config-path")
  .description("Print absolute path to ~/.haath/asmp-server.json")
  .action(() => {
    console.log(asmpServerJsonPath());
  });

const cfgCmd = program.command("config").description("Haath JSON config (~/.haath/haath.json)");

cfgCmd
  .command("path")
  .description("Print absolute path to haath.json")
  .action(() => {
    console.log(haathJsonPath());
  });

cfgCmd
  .command("show")
  .description("Print haath.json (pretty-printed)")
  .action(() => {
    const p = haathJsonPath();
    try {
      const raw = fs.readFileSync(p, "utf8");
      console.log(JSON.stringify(JSON.parse(raw), null, 2));
    } catch (e) {
      const err = e as NodeJS.ErrnoException;
      if (err.code === "ENOENT") {
        console.log("{}");
        return;
      }
      throw e;
    }
  });

cfgCmd
  .command("edit")
  .description("Open haath.json in $VISUAL or $EDITOR")
  .action(() => {
    runEditor(haathJsonPath());
  });

program
  .command("dashboard")
  .description("Open the gateway dashboard in a browser")
  .option("-p, --port <n>", "gateway port", (v) => Number.parseInt(v, 10), gatewayPortFromEnv())
  .option("--print-only", "print the URL but do not open a browser")
  .action((opts: { port: number; printOnly?: boolean }) => {
    const url = `http://127.0.0.1:${opts.port}`;
    console.log(url);
    if (!opts.printOnly) {
      openUrl(url);
    }
  });

program.parse();
