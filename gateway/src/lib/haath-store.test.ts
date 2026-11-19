import fs from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  defaultHaathConfig,
  haathConfigSchema,
  patchHaathConfig,
  readHaathConfig,
  resolveHaathPaths,
  toSafeHaathConfigJson,
  writeHaathConfig,
} from "./haath-store";

describe("haath-store", () => {
  let tmp: string;

  beforeEach(async () => {
    tmp = path.join(tmpdir(), `haath-test-${process.pid}-${Date.now()}`);
    process.env.HAATH_DATA_DIR = tmp;
  });

  afterEach(async () => {
    delete process.env.HAATH_DATA_DIR;
    try {
      await fs.rm(tmp, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  });

  it("resolveHaathPaths uses HAATH_DATA_DIR", () => {
    const p = resolveHaathPaths();
    expect(p.haathDir).toBe(path.resolve(tmp));
    expect(p.haathJsonPath).toBe(path.join(path.resolve(tmp), "haath.json"));
  });

  it("readHaathConfig returns defaults when file missing", async () => {
    const c = await readHaathConfig();
    expect(c.version).toBe(1);
    expect(c.agent.name).toBe("Haath");
    expect(c.waterfall.enabled).toBe(false);
  });

  it("writeHaathConfig creates directory and file", async () => {
    const saved = await writeHaathConfig(defaultHaathConfig());
    expect(saved.updatedAt).toBeDefined();
    const raw = await fs.readFile(resolveHaathPaths().haathJsonPath, "utf8");
    const parsed = JSON.parse(raw) as { agent: { name: string } };
    expect(parsed.agent.name).toBe("Haath");
  });

  it("readHaathConfig reads written file", async () => {
    await writeHaathConfig({
      ...defaultHaathConfig(),
      agent: { name: "T", asmpBaseUrl: "", notes: "n" },
    });
    const c = await readHaathConfig();
    expect(c.agent.name).toBe("T");
    expect(c.agent.notes).toBe("n");
  });

  it("patchHaathConfig merges partial agent and waterfall", async () => {
    await writeHaathConfig(defaultHaathConfig());
    const next = await patchHaathConfig({
      agent: { notes: "x" },
      waterfall: { enabled: true, gatewayUrl: "" },
    });
    expect(next.agent.notes).toBe("x");
    expect(next.waterfall.enabled).toBe(true);
    expect(next.agent.name).toBe("Haath");
  });

  it("patchHaathConfig merges model", async () => {
    await writeHaathConfig(defaultHaathConfig());
    const a = await patchHaathConfig({
      model: { provider: "openai", modelId: "gpt-4o" },
    });
    expect(a.model?.provider).toBe("openai");
    expect(a.model?.modelId).toBe("gpt-4o");
    const b = await patchHaathConfig({ model: { notes: "primary" } });
    expect(b.model?.provider).toBe("openai");
    expect(b.model?.notes).toBe("primary");
  });

  it("patchHaathConfig sets apiKey and null clears it", async () => {
    await writeHaathConfig(defaultHaathConfig());
    const withKey = await patchHaathConfig({
      model: { apiKey: "secret-token" },
    });
    expect(withKey.model?.apiKey).toBe("secret-token");
    const cleared = await patchHaathConfig({ model: { apiKey: null } });
    expect(cleared.model?.apiKey).toBe("");
  });

  it("patchHaathConfig merges asmpServer", async () => {
    await writeHaathConfig(defaultHaathConfig());
    const a = await patchHaathConfig({
      asmpServer: { startCommand: "echo asmp", healthPath: "/health" },
    });
    expect(a.asmpServer?.startCommand).toBe("echo asmp");
    expect(a.asmpServer?.healthPath).toBe("/health");
    const b = await patchHaathConfig({ asmpServer: { cwd: "/tmp" } });
    expect(b.asmpServer?.startCommand).toBe("echo asmp");
    expect(b.asmpServer?.cwd).toBe("/tmp");
  });

  it("defaultHaathConfig matches schema", () => {
    const d = defaultHaathConfig();
    expect(d).toMatchObject({
      version: 1,
      agent: expect.objectContaining({ name: "Haath" }),
    });
  });

  it("toSafeHaathConfigJson strips apiKey and sets hasApiKey", async () => {
    await writeHaathConfig(
      haathConfigSchema.parse({
        ...defaultHaathConfig(),
        model: {
          provider: "openrouter",
          modelId: "x",
          baseUrl: "",
          apiKeyEnvVar: "",
          apiKey: "sk-test",
          notes: "",
        },
      }),
    );
    const c = await readHaathConfig();
    const safe = toSafeHaathConfigJson(c);
    expect(safe.model?.hasApiKey).toBe(true);
    expect(safe.model).not.toHaveProperty("apiKey");
  });
});
