import { readFile } from "fs/promises";
import { serve } from "@hono/node-server";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { createApp, SCPWorkflow, visualizeFsm } from "scp-sdk";
import { z } from "zod";
import {
  createRedisRunStore,
  disconnectRedisRunStore,
} from "./redis-run-store.js";
import {
  applyStandaloneWorkflowPreset,
  HAATH_STANDALONE_INITIAL_STATE,
  HAATH_STANDALONE_TRANSITIONS,
  HAATH_STANDALONE_WORKFLOW_ID,
} from "./workflow-preset.js";

const transitionSchema = z.object({
  from_state: z.string(),
  action: z.string(),
  to_state: z.string(),
  is_critical: z.boolean().optional().default(false),
});

const configSchema = z.object({
  port: z.number().int().min(1).max(65535).default(28658),
  host: z.string().default("127.0.0.1"),
  redis: z
    .object({
      /** e.g. redis://127.0.0.1:6379 — also accepted via REDIS_URL if omitted */
      url: z.string().min(1).optional(),
      /** Keys are `{keyPrefix}{runId}` (colon appended if missing). Default includes workflow id. */
      keyPrefix: z.string().optional(),
    })
    .optional(),
  workflow: z.object({
    id: z.string().min(1),
    initialState: z.string().min(1),
    baseUrl: z.string().url().optional(),
    transitions: z.array(transitionSchema).min(1),
  }),
});

type Config = z.infer<typeof configSchema>;

function configPath(): string {
  const dir = process.env.HAATH_DATA_DIR
    ? path.resolve(process.env.HAATH_DATA_DIR)
    : path.join(os.homedir(), ".haath");
  return path.join(dir, "asmp-server.json");
}

/** Packaged default next to dist/ (and resolvable from src/ during tsx). */
function bundledDefaultsConfigPath(): string {
  return path.join(
    fileURLToPath(new URL(".", import.meta.url)),
    "..",
    "defaults",
    "asmp-server.json",
  );
}

function inlineFallbackConfig(): unknown {
  return {
    port: 28658,
    host: "127.0.0.1",
    workflow: {
      id: HAATH_STANDALONE_WORKFLOW_ID,
      initialState: HAATH_STANDALONE_INITIAL_STATE,
      transitions: HAATH_STANDALONE_TRANSITIONS.map((t) => ({ ...t })),
    },
  };
}

async function loadConfig(): Promise<Config> {
  const p = configPath();
  let fromFile: unknown;
  try {
    fromFile = JSON.parse(await readFile(p, "utf8")) as unknown;
  } catch {
    try {
      fromFile = JSON.parse(
        await readFile(bundledDefaultsConfigPath(), "utf8"),
      ) as unknown;
    } catch {
      fromFile = inlineFallbackConfig();
    }
  }

  const merged = {
    ...(fromFile as Record<string, unknown>),
    redis: {
      ...((fromFile as { redis?: Record<string, unknown> }).redis ?? {}),
      url:
        (fromFile as { redis?: { url?: string } }).redis?.url ??
        process.env.REDIS_URL,
    },
  };

  return configSchema.parse(merged);
}

function resolveRedisUrl(cfg: Config): string {
  const url = cfg.redis?.url?.trim();
  if (url) return url;
  throw new Error(
    "Redis is required: set redis.url in asmp-server.json or REDIS_URL in the environment.",
  );
}

function resolveKeyPrefix(cfg: Config): string {
  const custom = cfg.redis?.keyPrefix?.trim();
  if (custom) return custom;
  return `haath:asmp:run:${cfg.workflow.id}`;
}

async function main(): Promise<void> {
  const cfg = await loadConfig();
  const redisUrl = resolveRedisUrl(cfg);
  const keyPrefix = resolveKeyPrefix(cfg);

  const store = createRedisRunStore(redisUrl, keyPrefix);
  const port = cfg.port;
  const host = cfg.host;
  const publicBase =
    cfg.workflow.baseUrl?.replace(/\/$/, "") ??
    `http://${host}:${port}`;

  const wf = new SCPWorkflow(
    cfg.workflow.id,
    cfg.workflow.initialState,
    cfg.workflow.transitions.map((t) => ({
      from_state: t.from_state,
      action: t.action,
      to_state: t.to_state,
      is_critical: t.is_critical ?? false,
    })),
    publicBase,
  );

  applyStandaloneWorkflowPreset(wf);

  const app = createApp(wf, store, { redisUrl });

  app.get("/fsm/mermaid.json", (c) => {
    const run_id = c.req.query("run_id") ?? undefined;
    let current: string | null = null;
    if (run_id) {
      const r = store.get(run_id);
      if (r) current = r.state;
    }
    const mermaid = visualizeFsm(
      wf.workflow_id,
      wf.initial_state,
      wf.transitions,
      current,
    );
    return c.json({
      workflowId: wf.workflow_id,
      initialState: wf.initial_state,
      runId: run_id ?? null,
      mermaid,
    });
  });

  const shutdown = () => {
    disconnectRedisRunStore(redisUrl);
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  serve(
    {
      fetch: app.fetch,
      port,
      hostname: host,
    },
    (info) => {
      const addr =
        info.address === "::" ? "127.0.0.1" : String(info.address);
      console.log(
        `ASMP server ${cfg.workflow.id} → http://${addr}:${info.port} (Redis runs under prefix "${keyPrefix}:", config ${configPath()})`,
      );
    },
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
