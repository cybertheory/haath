export type ChatToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type ChatCompletionMessage = {
  role: "assistant";
  content: string | null;
  tool_calls?: ChatToolCall[];
};

export type ChatRequestMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | {
      role: "assistant";
      content: string | null;
      tool_calls?: ChatToolCall[];
    }
  | { role: "tool"; tool_call_id: string; content: string };

export type ChatCompletionResponse = {
  choices?: Array<{
    message?: ChatCompletionMessage;
    finish_reason?: string;
  }>;
  error?: { message?: string };
};

export async function postChatCompletion(params: {
  url: string;
  apiKey: string;
  model: string;
  messages: ChatRequestMessage[];
  tools: unknown[];
  maxTokens?: number;
  extraHeaders?: Record<string, string>;
}): Promise<ChatCompletionResponse> {
  const res = await fetch(params.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
      ...params.extraHeaders,
    },
    body: JSON.stringify({
      model: params.model,
      messages: params.messages,
      tools: params.tools,
      tool_choice: "auto",
      max_tokens: params.maxTokens ?? 8192,
    }),
  });

  const json = (await res.json()) as ChatCompletionResponse;
  if (!res.ok) {
    const msg =
      json.error?.message ??
      (typeof json === "object" ? JSON.stringify(json).slice(0, 800) : res.statusText);
    throw new Error(`LLM request failed (${res.status}): ${msg}`);
  }
  return json;
}
