import fs from "fs";
import { spawnSync } from "child_process";
import path from "path";
import {
  asmpServerJsonPath,
  gatewayDir,
  haathJsonPath,
  heartbeatMdPath,
  repoRoot,
  resolveHaathDataDir,
  runDir,
  soulMdPath,
} from "./paths.js";

const DEFAULT_ASMP_PORT = 28658;

/** Matches gateway `defaultHaathConfig()` shape (JSON-serializable). */
export function defaultHaathJsonText(): string {
  const doc = {
    version: 1,
    agent: {
      name: "Haath",
      asmpBaseUrl: `http://127.0.0.1:${DEFAULT_ASMP_PORT}`,
      notes: "",
    },
    waterfall: {
      enabled: false,
      gatewayUrl: "",
    },
    model: {
      provider: "openrouter",
      modelId: "openai/gpt-4o-mini",
      baseUrl: "https://openrouter.ai/api/v1",
      apiKeyEnvVar: "",
      apiKey: "",
      notes: "",
    },
  };
  return `${JSON.stringify(doc, null, 2)}\n`;
}

export const INITIAL_SOUL_MD = `# Haath — soul

Core behavior and constraints for this Haath agent. Edit the **Custom instructions** section at the bottom. The sections above describe how Haath, clrun, ASMP, and Agent Skills fit together.

## Role

You are Haath, an autonomous agent operating through the Haath gateway. Follow operator intent, prefer verifiable steps, and keep sensitive data out of logs and config files.

## Operating principles

- Prefer reading \`~/.haath/haath.json\`, \`soul.md\`, and \`heartbeat.md\` before assuming defaults.
- LLM bearer tokens are stored in \`haath.json\` as \`model.apiKey\` (set via the gateway dashboard → LLM Gateway). Restrict file permissions on \`~/.haath/\`.
- Align recurring checks with schedules documented in \`~/.haath/heartbeat.md\` when applicable.

## clrun and ASMP connectivity

Haath exposes **two** ASMP surfaces. Both speak the same ASMP/SCP HTTP API (runs, transitions, tools, resources). Use **[clrun](https://github.com/cybertheory/clrun)** in *dynamic ASMP / remote CLI* mode with the correct **base URL** (no trailing slash for some clients—follow clrun docs).

### 1. Embedded ASMP on the gateway

- Served **on the same host and port as the dashboard**, under path \`/asmp\`.
- Default base URL: \`http://127.0.0.1:28657/asmp\` (gateway port **28657** unless changed).
- Drives **gateway configuration** (\`haath.json\`) via tools such as bootstrap, patch_agent, patch_waterfall, save_config.
- **FSM / Mermaid:** \`GET http://127.0.0.1:28657/api/v1/fsm/gateway\` (JSON) or \`GET http://127.0.0.1:28657/asmp/mermaid\` — add \`?download=1\` for a \`.mmd\` file; optional \`run_id=\` to highlight state.

### 2. Standalone ASMP server (workflow server)

- Separate process (repo \`asmp-server/\`), default **HTTP port 28658**. \`haath init\` copies a **circular default workflow** into \`~/.haath/asmp-server.json\` (plan → restart → reconnect → entry). The server **reads this file only at process start** (no hot reload).
- **After editing \`asmp-server.json\`**, you **must restart** the standalone process so it picks up changes. From a shell: \`haath asmp reload\` or \`haath asmp apply-config\` (same as \`haath asmp restart\`, with a reminder). Use \`haath asmp config-path\` to print the JSON path.
- URL is stored in \`haath.json\` → \`agent.asmpBaseUrl\` (e.g. \`http://127.0.0.1:28658\`). Ensure \`asmpServer.startCommand\` (or \`HAATH_ASMP_START_COMMAND\`) is set so \`haath asmp start|restart|reload\` can spawn the server.
- **FSM JSON:** \`GET {asmpBaseUrl}/fsm/mermaid.json\`; **HTML diagram:** \`GET {asmpBaseUrl}/visualize?run_id=...\`.
- Requires **Redis** for run persistence (see asmp-server docs).

### REST control plane (gateway)

On port **28657**: \`/api/v1/config\`, \`/api/v1/status\`, \`/api/v1/meta\`, \`/api/v1/health\`, etc. Use these for health and config without ASMP.

## Agent Skills (SKILL.md)

Haath loads **Agent Skills** from directories named \`skills/\`, each containing a \`SKILL.md\` with YAML frontmatter (\`name\`, \`description\`) and markdown instructions:

- **Global:** \`~/.haath/skills/<skill-id>/SKILL.md\`
- **Workspace (overrides same id):** \`<project>/.haath/skills/<skill-id>/SKILL.md\`

**HTTP agent** (\`POST /api/v1/agent/message\`, \`haath agent -m\`): uses **OpenRouter** (OpenAI-compatible) by default, configured in the dashboard → **LLM Gateway** (\`haath.json\` → \`model\`, \`waterfall\`). API keys stay in the environment (e.g. \`OPENROUTER_API_KEY\`). The model may only invoke the **clrun** tool to run shell commands or drive ASMP (remote-CLI mode).

**Agent loop** (optional): \`HAATH_AGENT_LOOP=1\` — same LLM + clrun path on an interval; logs \`~/.haath/run/agent-loop.log\`. Optional: \`HAATH_AGENT_WORKSPACE\`, \`HAATH_AGENT_INTERVAL_MS\`.

---

## Custom instructions

<!-- Operator-editable region: add tone, goals, allowed tools, and domain rules below. -->

`;

export const INITIAL_HEARTBEAT_MD = `# Haath — heartbeat

Scheduled and recurring work for this host. Entries use **cron** schedule syntax: \`minute hour day-of-month month day-of-week\`.

Haath does **not** execute these rows automatically — register them with **crontab**, **launchd**, **systemd timers**, or another runner that invokes the commands you list.

## Cron jobs

| Schedule (cron) | Label | Command |
|-----------------|-------|---------|
| | | |

*(No jobs configured yet — add a row for each schedule when you are ready.)*

## Examples (delete when not needed)

\`\`\`text
# m h dom mon dow   label           command
# */15 * * * *      gateway-ping    curl -sf http://127.0.0.1:28657/api/v1/health >/dev/null
# 0 * * * *         status-log      haath status --json >> ~/.haath/run/hourly-status.log
\`\`\`

## Notes

- Keep commands safe and idempotent when possible.
- Prefer \`haath status\` or \`GET /api/v1/health\` for liveness checks against the gateway.

`;

function gatewayDepsPresent(): boolean {
  const gd = gatewayDir();
  return fs.existsSync(path.join(gd, "node_modules", "next"));
}

function asmpServerDepsPresent(): boolean {
  const ad = path.join(repoRoot(), "asmp-server");
  return fs.existsSync(path.join(ad, "node_modules", "scp-sdk"));
}

function npmInstall(cwd: string): boolean {
  const shell = process.platform === "win32";
  const r = spawnSync("npm", ["install"], {
    cwd,
    stdio: "inherit",
    env: process.env,
    shell,
  });
  return (r.status ?? 1) === 0;
}

export type EnsureHaathOptions = {
  /** Run \`npm install\` in gateway/ and asmp-server/ when deps are missing. */
  npmIfMissing: boolean;
  /** Run \`npm install\` unconditionally (for \`haath init\`). */
  npmAlways?: boolean;
};

export type EnsureHaathResult = {
  ok: boolean;
  message: string;
  created: string[];
};

/**
 * Creates ~/.haath, run/, default haath.json, soul.md, heartbeat.md when missing.
 * Optionally installs npm dependencies for gateway and asmp-server.
 */
export function ensureHaathEnvironment(opts: EnsureHaathOptions): EnsureHaathResult {
  const created: string[] = [];
  const dataDir = resolveHaathDataDir();

  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(runDir(), { recursive: true });
    fs.mkdirSync(path.join(dataDir, "skills"), { recursive: true });
  } catch (e) {
    return {
      ok: false,
      message: `Failed to create ${dataDir}: ${e instanceof Error ? e.message : e}`,
      created,
    };
  }

  const hj = haathJsonPath();
  if (!fs.existsSync(hj)) {
    try {
      fs.writeFileSync(hj, defaultHaathJsonText(), "utf8");
      created.push(hj);
    } catch (e) {
      return {
        ok: false,
        message: `Failed to write ${hj}: ${e instanceof Error ? e.message : e}`,
        created,
      };
    }
  }

  const asmpTmpl = path.join(repoRoot(), "asmp-server", "defaults", "asmp-server.json");
  const asmpCfg = asmpServerJsonPath();
  if (!fs.existsSync(asmpCfg) && fs.existsSync(asmpTmpl)) {
    try {
      fs.copyFileSync(asmpTmpl, asmpCfg);
      created.push(asmpCfg);
    } catch (e) {
      return {
        ok: false,
        message: `Failed to copy default asmp-server.json: ${e instanceof Error ? e.message : e}`,
        created,
      };
    }
  }

  const soul = soulMdPath();
  if (!fs.existsSync(soul)) {
    try {
      fs.writeFileSync(soul, INITIAL_SOUL_MD, "utf8");
      created.push(soul);
    } catch (e) {
      return {
        ok: false,
        message: `Failed to write ${soul}: ${e instanceof Error ? e.message : e}`,
        created,
      };
    }
  }

  const hb = heartbeatMdPath();
  if (!fs.existsSync(hb)) {
    try {
      fs.writeFileSync(hb, INITIAL_HEARTBEAT_MD, "utf8");
      created.push(hb);
    } catch (e) {
      return {
        ok: false,
        message: `Failed to write ${hb}: ${e instanceof Error ? e.message : e}`,
        created,
      };
    }
  }

  const gd = gatewayDir();
  const asmpDir = path.join(repoRoot(), "asmp-server");

  if (!fs.existsSync(gd)) {
    return {
      ok: false,
      message: `Gateway directory missing: ${gd} (set HAATH_GATEWAY_DIR if the repo lives elsewhere)`,
      created,
    };
  }

  if (opts.npmAlways) {
    console.log(`npm install (gateway): ${gd}`);
    if (!npmInstall(gd)) {
      return { ok: false, message: "npm install failed in gateway/", created };
    }
    if (fs.existsSync(asmpDir)) {
      console.log(`npm install (asmp-server): ${asmpDir}`);
      if (!npmInstall(asmpDir)) {
        return { ok: false, message: "npm install failed in asmp-server/", created };
      }
    }
  } else if (opts.npmIfMissing) {
    if (!gatewayDepsPresent()) {
      console.log(`npm install (gateway): ${gd}`);
      if (!npmInstall(gd)) {
        return { ok: false, message: "npm install failed in gateway/", created };
      }
    }
    if (fs.existsSync(asmpDir) && !asmpServerDepsPresent()) {
      console.log(`npm install (asmp-server): ${asmpDir}`);
      if (!npmInstall(asmpDir)) {
        return { ok: false, message: "npm install failed in asmp-server/", created };
      }
    }
  }

  const message =
    created.length > 0
      ? `Created: ${created.map((p) => path.basename(p)).join(", ")}`
      : "";
  return { ok: true, message, created };
}
