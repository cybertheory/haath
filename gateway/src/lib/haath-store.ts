import fs from "fs/promises";
import os from "os";
import path from "path";
import { z } from "zod";

/**
 * When set (e.g. in tests), config is read/written under this directory instead of ~/.haath
 */
export function resolveHaathPaths(): { haathDir: string; haathJsonPath: string } {
  const haathDir = process.env.HAATH_DATA_DIR
    ? path.resolve(process.env.HAATH_DATA_DIR)
    : path.join(os.homedir(), ".haath");
  return {
    haathDir,
    haathJsonPath: path.join(haathDir, "haath.json"),
  };
}

/** @deprecated Prefer resolveHaathPaths() — these reflect the default home location only */
export const HAATH_DIR = path.join(os.homedir(), ".haath");
/** @deprecated Prefer resolveHaathPaths().haathJsonPath */
export const HAATH_JSON_PATH = path.join(HAATH_DIR, "haath.json");

const urlOrEmpty = z.union([z.string().url(), z.literal("")]);

export const agentSchema = z.object({
  name: z.string().min(1).default("Haath"),
  asmpBaseUrl: urlOrEmpty.default(""),
  notes: z.string().default(""),
});

export const waterfallSchema = z.object({
  enabled: z.boolean().default(false),
  gatewayUrl: urlOrEmpty.default(""),
});

export const haathAgentPatchSchema = agentSchema.partial();
export const haathWaterfallPatchSchema = waterfallSchema.partial();

/**
 * LLM routing. API key is stored in haath.json as `model.apiKey` (set via dashboard).
 * `apiKeyEnvVar` is legacy and ignored for LLM auth (kept for older files / forward compat).
 */
export const modelSchema = z.object({
  provider: z.string().default(""),
  modelId: z.string().default(""),
  baseUrl: urlOrEmpty.default(""),
  /** @deprecated Ignored for authentication; use apiKey. */
  apiKeyEnvVar: z.string().default(""),
  /** OpenRouter / Waterfall bearer token; persisted in ~/.haath/haath.json */
  apiKey: z.string().default(""),
  notes: z.string().default(""),
});

/** PATCH: omit a field to leave unchanged; `apiKey: null` clears the stored key. */
export const haathModelPatchSchema = z.object({
  provider: z.string().optional(),
  modelId: z.string().optional(),
  baseUrl: urlOrEmpty.optional(),
  apiKeyEnvVar: z.string().optional(),
  apiKey: z.union([z.string(), z.null()]).optional(),
  notes: z.string().optional(),
});

/** Optional: how the CLI starts the main (workflow) ASMP server — not the gateway-embedded /asmp app. */
export const asmpServerSchema = z.object({
  startCommand: z.string().optional(),
  cwd: z.string().optional(),
  /** Path appended to agent.asmpBaseUrl for health checks (default: ""). */
  healthPath: z.string().optional(),
});

export const haathAsmpServerPatchSchema = asmpServerSchema.partial();

export const haathConfigPatchSchema = z.object({
  version: z.number().int().min(1).optional(),
  agent: haathAgentPatchSchema.optional(),
  waterfall: haathWaterfallPatchSchema.optional(),
  model: haathModelPatchSchema.optional(),
  asmpServer: haathAsmpServerPatchSchema.optional(),
});

export const haathConfigSchema = z.object({
  version: z.number().int().min(1).default(1),
  agent: agentSchema.default({
    name: "Haath",
    asmpBaseUrl: "",
    notes: "",
  }),
  waterfall: waterfallSchema.default({ enabled: false, gatewayUrl: "" }),
  model: modelSchema.optional(),
  asmpServer: asmpServerSchema.optional(),
  updatedAt: z.string().optional(),
});

export type HaathConfig = z.infer<typeof haathConfigSchema>;

export type SafeModelJson = Omit<z.infer<typeof modelSchema>, "apiKey"> & {
  hasApiKey: boolean;
};

/** Config as returned by HTTP API (never includes raw apiKey). */
export type HaathConfigSafeJson = Omit<HaathConfig, "model"> & {
  model?: SafeModelJson;
};

export function toSafeHaathConfigJson(config: HaathConfig): HaathConfigSafeJson {
  if (!config.model) {
    return { ...config, model: undefined };
  }
  const { apiKey, ...rest } = config.model;
  return {
    ...config,
    model: {
      ...rest,
      hasApiKey: !!(apiKey?.trim()),
    },
  };
}

export function mergeModelPatch(
  cur: z.infer<typeof modelSchema> | undefined,
  patch: z.infer<typeof haathModelPatchSchema>,
): z.infer<typeof modelSchema> {
  const base = modelSchema.parse({ ...{}, ...cur });
  const next: z.infer<typeof modelSchema> = { ...base };
  if (patch.provider !== undefined) next.provider = patch.provider;
  if (patch.modelId !== undefined) next.modelId = patch.modelId;
  if (patch.baseUrl !== undefined) next.baseUrl = patch.baseUrl;
  if (patch.apiKeyEnvVar !== undefined) next.apiKeyEnvVar = patch.apiKeyEnvVar;
  if (patch.notes !== undefined) next.notes = patch.notes;
  if (patch.apiKey !== undefined) {
    next.apiKey = patch.apiKey === null ? "" : patch.apiKey;
  }
  return modelSchema.parse(next);
}

export function defaultHaathConfig(): HaathConfig {
  return haathConfigSchema.parse({});
}

export async function readHaathConfig(): Promise<HaathConfig> {
  const { haathJsonPath } = resolveHaathPaths();
  try {
    const raw = await fs.readFile(haathJsonPath, "utf8");
    let json: unknown;
    try {
      json = JSON.parse(raw) as unknown;
    } catch {
      throw new Error(`Invalid JSON in ${haathJsonPath}`);
    }
    return haathConfigSchema.parse(json);
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code === "ENOENT") {
      return defaultHaathConfig();
    }
    throw e;
  }
}

export async function writeHaathConfig(config: HaathConfig): Promise<HaathConfig> {
  const { haathDir, haathJsonPath } = resolveHaathPaths();
  const withMeta: HaathConfig = {
    ...haathConfigSchema.parse(config),
    updatedAt: new Date().toISOString(),
  };
  await fs.mkdir(haathDir, { recursive: true });
  await fs.writeFile(
    haathJsonPath,
    `${JSON.stringify(withMeta, null, 2)}\n`,
    "utf8",
  );
  return withMeta;
}

export async function patchHaathConfig(
  patch: z.infer<typeof haathConfigPatchSchema>,
): Promise<HaathConfig> {
  const parsed = haathConfigPatchSchema.parse(patch);
  const cur = await readHaathConfig();
  const next: HaathConfig = haathConfigSchema.parse({
    ...cur,
    version: parsed.version ?? cur.version,
    agent: { ...cur.agent, ...parsed.agent },
    waterfall: { ...cur.waterfall, ...parsed.waterfall },
    model: parsed.model ? mergeModelPatch(cur.model, parsed.model) : cur.model,
    asmpServer: parsed.asmpServer
      ? { ...(cur.asmpServer ?? {}), ...parsed.asmpServer }
      : cur.asmpServer,
  });
  return writeHaathConfig(next);
}
