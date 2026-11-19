import fs from "fs";
import path from "path";
import {
  buildAsmpRuntimeHint,
  CLRUN_ONLY_INSTRUCTIONS,
  runChatWithClrunTools,
} from "@/lib/clrun-agent";
import { buildAgentSystemContext } from "@/lib/agent-context";
import { resolveLlmEndpoint } from "@/lib/llm-endpoint";
import { readHaathConfig, resolveHaathPaths } from "@/lib/haath-store";

const G = globalThis as typeof globalThis & { __haathAgentLoopStarted?: boolean };

function ensureRunDir(): string {
  const { haathDir } = resolveHaathPaths();
  const run = path.join(haathDir, "run");
  fs.mkdirSync(run, { recursive: true });
  return run;
}

function logPath(): string {
  return path.join(ensureRunDir(), "agent-loop.log");
}

function appendAgentLog(line: string): void {
  const stamp = new Date().toISOString();
  try {
    fs.appendFileSync(logPath(), `[${stamp}] ${line}\n`, "utf8");
  } catch {
    /* ignore */
  }
}

function workspaceRoot(): string {
  const w = process.env.HAATH_AGENT_WORKSPACE?.trim();
  if (w) return path.resolve(w);
  return process.cwd();
}

function intervalMs(): number {
  const n = Number.parseInt(process.env.HAATH_AGENT_INTERVAL_MS ?? "120000", 10);
  return Number.isFinite(n) && n >= 10_000 ? n : 120_000;
}

const TICK_USER_PROMPT = `Scheduled Haath tick. You must use the clrun tool for any command or ASMP inspection.

Briefly:
1) Anything in heartbeat.md due soon? (infer from system context; do not re-read files via cat unless you use clrun.)
2) Relevant skills for the next hour?
3) One concrete next action — use clrun if it requires the shell or ASMP.

Stay under ~300 words in your final reply after any clrun calls you need.`;

/**
 * Long-running loop (Node only). Enable with HAATH_AGENT_LOOP=1 when starting the gateway.
 * Uses the same OpenRouter / Waterfall + clrun-only tool path as POST /api/v1/agent/message.
 */
export function startHaathAgentLoop(): void {
  if (G.__haathAgentLoopStarted) return;
  G.__haathAgentLoopStarted = true;

  const ms = intervalMs();
  appendAgentLog(
    `Agent loop starting (interval ${ms}ms, workspace ${workspaceRoot()}, log ${logPath()})`,
  );
  console.log(
    `[haath-agent] Loop active every ${ms}ms — log: ${logPath()} (configure model in dashboard; key via model.apiKeyEnvVar)`,
  );

  void (async function loop() {
    for (;;) {
      try {
        const config = await readHaathConfig();
        let endpoint;
        try {
          endpoint = resolveLlmEndpoint(config);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          appendAgentLog(`CONFIG: ${msg}`);
          await new Promise((r) => setTimeout(r, ms));
          continue;
        }

        if (!endpoint.apiKey) {
          appendAgentLog(
            `SKIP: no API key (${endpoint.apiKeyHint})`,
          );
          await new Promise((r) => setTimeout(r, ms));
          continue;
        }

        const ws = workspaceRoot();
        const system = [
          buildAgentSystemContext(ws),
          buildAsmpRuntimeHint(config),
          CLRUN_ONLY_INSTRUCTIONS,
        ].join("\n\n");

        const text = await runChatWithClrunTools({
          endpoint,
          system,
          user: TICK_USER_PROMPT,
          maxToolRounds: 12,
        });
        appendAgentLog(text.replace(/\n/g, " "));
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        appendAgentLog(`ERROR: ${msg}`);
        console.error("[haath-agent]", msg);
      }
      await new Promise((r) => setTimeout(r, ms));
    }
  })();
}
