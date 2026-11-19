import { buildAgentSystemContext } from "@/lib/agent-context";
import {
  buildAsmpRuntimeHint,
  CLRUN_ONLY_INSTRUCTIONS,
  runChatWithClrunTools,
} from "@/lib/clrun-agent";
import { resolveLlmEndpoint } from "@/lib/llm-endpoint";
import { readHaathConfig } from "@/lib/haath-store";

function workspaceRoot(): string {
  const w = process.env.HAATH_AGENT_WORKSPACE?.trim();
  if (w) return w;
  return process.cwd();
}

/**
 * User turn: OpenRouter-compatible LLM (via dashboard model / Waterfall) with only the clrun tool.
 */
export async function runAgentMessage(userMessage: string): Promise<string> {
  const config = await readHaathConfig();
  const endpoint = resolveLlmEndpoint(config);
  const system = [
    buildAgentSystemContext(workspaceRoot()),
    buildAsmpRuntimeHint(config),
    CLRUN_ONLY_INSTRUCTIONS,
  ].join("\n\n");

  return runChatWithClrunTools({
    endpoint,
    system,
    user: userMessage.trim(),
  });
}
