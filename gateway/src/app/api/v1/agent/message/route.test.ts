import fs from "fs/promises";
import path from "path";
import { tmpdir } from "os";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { POST } from "./route";

describe("POST /api/v1/agent/message", () => {
  let tmp: string;
  let prevDataDir: string | undefined;

  beforeEach(async () => {
    tmp = path.join(tmpdir(), `haath-agent-msg-${process.pid}-${Date.now()}`);
    await fs.mkdir(tmp, { recursive: true });
    prevDataDir = process.env.HAATH_DATA_DIR;
    process.env.HAATH_DATA_DIR = tmp;

    await fs.writeFile(
      path.join(tmp, "haath.json"),
      `${JSON.stringify(
        {
          version: 1,
          agent: { name: "Haath", asmpBaseUrl: "", notes: "" },
          waterfall: { enabled: false, gatewayUrl: "" },
          model: {
            provider: "openrouter",
            modelId: "openai/gpt-4o-mini",
            baseUrl: "",
            apiKeyEnvVar: "",
            apiKey: "",
            notes: "",
          },
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
  });

  afterEach(async () => {
    if (prevDataDir === undefined) delete process.env.HAATH_DATA_DIR;
    else process.env.HAATH_DATA_DIR = prevDataDir;
    await fs.rm(tmp, { recursive: true, force: true });
  });

  it("returns 503 when model.apiKey is unset", async () => {
    const res = await POST(
      new Request("http://localhost/api/v1/agent/message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "hi" }),
      }),
    );
    expect(res.status).toBe(503);
    const j = (await res.json()) as { error?: string };
    expect(j.error).toMatch(/LLM API key|dashboard/i);
  });
});
