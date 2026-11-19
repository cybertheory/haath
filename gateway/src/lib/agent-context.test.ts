import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildAgentSystemContext } from "./agent-context";

describe("buildAgentSystemContext", () => {
  let tmp: string;
  let prevHaath: string | undefined;

  beforeEach(() => {
    prevHaath = process.env.HAATH_DATA_DIR;
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "haath-agent-"));
    const haath = path.join(tmp, "haath-data");
    process.env.HAATH_DATA_DIR = haath;
    fs.mkdirSync(path.join(haath, "skills", "demo"), { recursive: true });
    fs.writeFileSync(path.join(haath, "soul.md"), "# Soul test\n", "utf8");
    fs.writeFileSync(path.join(haath, "heartbeat.md"), "# HB\n", "utf8");
    fs.writeFileSync(
      path.join(haath, "skills", "demo", "SKILL.md"),
      "---\nname: demo\ndescription: Global\n---\n\nGlobal body\n",
      "utf8",
    );

    const ws = path.join(tmp, "ws");
    fs.mkdirSync(path.join(ws, ".haath", "skills", "demo"), { recursive: true });
    fs.writeFileSync(
      path.join(ws, ".haath", "skills", "demo", "SKILL.md"),
      "---\nname: demo\ndescription: Workspace\n---\n\nWorkspace body\n",
      "utf8",
    );
  });

  afterEach(() => {
    if (prevHaath === undefined) delete process.env.HAATH_DATA_DIR;
    else process.env.HAATH_DATA_DIR = prevHaath;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("includes soul, heartbeat, and workspace-overridden skill body", () => {
    const ctx = buildAgentSystemContext(path.join(tmp, "ws"));
    expect(ctx).toContain("Soul test");
    expect(ctx).toContain("# HB");
    expect(ctx).toContain("Workspace body");
    expect(ctx).toContain("workspace");
    expect(ctx).not.toContain("Global body");
    expect(ctx).toContain("haath asmp reload");
    expect(ctx).toContain("asmp-server.json");
  });
});
