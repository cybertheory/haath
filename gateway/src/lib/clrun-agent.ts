import type { HaathConfig } from "@/lib/haath-store";
import { HAATH_ASMP_BASE_PATH, HAATH_GATEWAY_PORT } from "@/lib/constants";
import { execClrun } from "@/lib/clrun-spawn";
import type { ResolvedLlmEndpoint } from "@/lib/llm-endpoint";
import {
  postChatCompletion,
  type ChatRequestMessage,
} from "@/lib/openai-chat";

const CLRUN_TOOL = {
  type: "function" as const,
  function: {
    name: "clrun",
    description:
      "ONLY execution surface: run the clrun CLI. Pass argv exactly as tokens after `clrun` (no shell). Use for every shell command, for tailing clrun sessions, sending keys to TUIs, and for ASMP dynamic/remote-CLI workflows (attach to the embedded or standalone ASMP base URL from the system prompt). Do not claim you ran a command without calling this tool.",
    parameters: {
      type: "object",
      properties: {
        argv: {
          type: "array",
          items: { type: "string" },
          description:
            'e.g. ["--version"], or a new session command per clrun docs, or ["tail","<id>","--lines","30"]',
        },
      },
      required: ["argv"],
    },
  },
};

export const CLRUN_ONLY_INSTRUCTIONS = `## Execution policy (mandatory)

- You have exactly **one** tool: **clrun**. Use it for **every** shell action, for **looking up or stepping through ASMP state machines**, and for any interactive CLI work.
- Do **not** pretend to have run a command or queried ASMP without a **clrun** tool call.
- For ASMP: use clrun in **dynamic ASMP / remote-CLI** mode against the base URLs in the previous section (see clrun documentation for flags and session flow).
- **argv** is the list of arguments **after** the word \`clrun\`, with **no shell** (no pipes unless clrun itself supports them as args).`;

export function buildAsmpRuntimeHint(config: HaathConfig): string {
  const port =
    process.env.PORT ??
    process.env.HAATH_GATEWAY_PORT ??
    String(HAATH_GATEWAY_PORT);
  const host = "127.0.0.1";
  const embedded = `http://${host}:${port}${HAATH_ASMP_BASE_PATH}`;
  const standalone =
    config.agent.asmpBaseUrl?.trim() ||
    "(set agent.asmpBaseUrl in haath.json / dashboard — standalone workflow ASMP)";
  return `## ASMP base URLs (for clrun)

- **Embedded gateway ASMP:** \`${embedded}\`
- **Standalone workflow ASMP:** \`${standalone}\`

Use **clrun** against these URLs to list runs, read frames, apply transitions, and use per-state dynamic CLI.`;
}

function parseToolArgs(raw: string): { argv?: string[] } {
  try {
    return JSON.parse(raw) as { argv?: string[] };
  } catch {
    return {};
  }
}

function assistantText(msg: {
  content: string | null;
}): string {
  const c = msg.content;
  if (c == null) return "";
  return typeof c === "string" ? c : "";
}

export async function runChatWithClrunTools(params: {
  endpoint: ResolvedLlmEndpoint;
  system: string;
  user: string;
  maxToolRounds?: number;
}): Promise<string> {
  const { endpoint } = params;
  if (!endpoint.apiKey) {
    throw new Error(
      `LLM API key not set: save it in ${endpoint.apiKeyHint}`,
    );
  }

  const messages: ChatRequestMessage[] = [
    { role: "system", content: params.system },
    { role: "user", content: params.user },
  ];

  const maxRounds = params.maxToolRounds ?? 24;

  for (let round = 0; round < maxRounds; round++) {
    const data = await postChatCompletion({
      url: endpoint.chatCompletionsUrl,
      apiKey: endpoint.apiKey,
      model: endpoint.model,
      messages,
      tools: [CLRUN_TOOL],
      extraHeaders: endpoint.extraHeaders,
    });

    const choice = data.choices?.[0];
    const msg = choice?.message;
    if (!msg) {
      throw new Error("LLM returned no message choice");
    }

    if (msg.tool_calls?.length) {
      messages.push({
        role: "assistant",
        content: msg.content,
        tool_calls: msg.tool_calls,
      });

      for (const call of msg.tool_calls) {
        if (call.type !== "function") continue;
        const name = call.function.name;
        const args = parseToolArgs(call.function.arguments ?? "{}");

        let toolContent: string;
        if (name !== "clrun") {
          toolContent = `error: unknown tool ${name}; only clrun is available.`;
        } else if (!Array.isArray(args.argv) || args.argv.length === 0) {
          toolContent =
            "error: clrun requires argv (non-empty string array), e.g. [\"--version\"].";
        } else if (!args.argv.every((x) => typeof x === "string")) {
          toolContent = "error: clrun argv must be an array of strings.";
        } else {
          const r = execClrun(args.argv as string[]);
          toolContent = [
            r.ok ? "status: ok" : `status: failed (exit ${r.exitCode ?? "?"})`,
            r.output,
          ].join("\n");
        }

        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: toolContent,
        });
      }
      continue;
    }

    const text = assistantText(msg).trim();
    if (text.length > 0) return text;
    throw new Error("LLM returned empty assistant message with no tool calls");
  }

  throw new Error(`Exceeded maximum clrun tool rounds (${maxRounds})`);
}
