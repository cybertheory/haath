import type { HaathConfig } from "@/lib/haath-store";
import { modelSchema } from "@/lib/haath-store";

const OPENROUTER_DEFAULT_BASE = "https://openrouter.ai/api/v1";

const MODEL_FALLBACK = {
  provider: "openrouter",
  modelId: "openai/gpt-4o-mini",
  baseUrl: "",
  apiKeyEnvVar: "",
  apiKey: "",
  notes: "",
};

function stripTrailingSlash(s: string): string {
  return s.replace(/\/+$/, "");
}

/** Accepts API root or .../v1; returns full chat/completions URL. */
export function toChatCompletionsUrl(baseInput: string): string {
  const base = stripTrailingSlash(baseInput);
  if (base.endsWith("/chat/completions")) return base;
  if (base.endsWith("/v1")) return `${base}/chat/completions`;
  return `${base}/v1/chat/completions`;
}

export type ResolvedLlmEndpoint = {
  chatCompletionsUrl: string;
  model: string;
  apiKey: string | undefined;
  /** Shown in errors — key lives in haath.json, not env. */
  apiKeyHint: string;
  extraHeaders: Record<string, string>;
};

/**
 * LLM traffic: Waterfall gateway URL when waterfall.enabled, else model.baseUrl or OpenRouter.
 * Bearer token is read only from `model.apiKey` in haath.json (set via dashboard).
 */
export function resolveLlmEndpoint(config: HaathConfig): ResolvedLlmEndpoint {
  const m = modelSchema.parse({ ...MODEL_FALLBACK, ...config.model });
  const wf = config.waterfall;

  let baseRaw: string;
  if (wf.enabled) {
    const u = wf.gatewayUrl?.trim();
    if (!u) {
      throw new Error(
        "Waterfall LLM gateway is enabled but gatewayUrl is empty. Set it in the dashboard (LLM Gateway) or disable Waterfall.",
      );
    }
    baseRaw = stripTrailingSlash(u);
  } else {
    const b = m.baseUrl?.trim();
    baseRaw = b ? stripTrailingSlash(b) : OPENROUTER_DEFAULT_BASE;
  }

  const chatCompletionsUrl = toChatCompletionsUrl(baseRaw);
  const model = m.modelId.trim() || MODEL_FALLBACK.modelId;
  const apiKey = m.apiKey?.trim() || undefined;
  const apiKeyHint =
    "dashboard → LLM Gateway (API key field) or model.apiKey in ~/.haath/haath.json";

  const extraHeaders: Record<string, string> = {};
  if (chatCompletionsUrl.includes("openrouter.ai")) {
    extraHeaders["HTTP-Referer"] =
      process.env.HAATH_OPENROUTER_HTTP_REFERER?.trim() ||
      "https://github.com/cybertheory/haath";
    extraHeaders["X-Title"] =
      process.env.HAATH_OPENROUTER_TITLE?.trim() || "Haath";
  }

  return {
    chatCompletionsUrl,
    model,
    apiKey,
    apiKeyHint,
    extraHeaders,
  };
}
