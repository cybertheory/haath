import fs from "fs";
import path from "path";
import { resolveHaathPaths } from "@/lib/haath-store";
import {
  loadSkillsFromRoot,
  mergeSkills,
  type LoadedSkill,
} from "@/lib/agent-skills";

const MAX_SYSTEM_CHARS = 180_000;

/** Always injected so agents see this even if soul.md predates the note. */
const RUNTIME_OPERATOR_NOTES = `## Haath runtime notes (always injected)

- **Standalone ASMP** loads its workflow from **\`~/.haath/asmp-server.json\`** (or \`$HAATH_DATA_DIR/asmp-server.json\`) **only when the Node process starts**. Editing that file does **not** hot-reload the running server.
- After you change \`asmp-server.json\`, restart the main ASMP process from a shell (PATH must include the \`haath\` CLI):
  - \`haath asmp reload\` — same as restart, prints a reminder about re-reading config.
  - \`haath asmp apply-config\` — alias for \`reload\` (intentional name for agents).
  - \`haath asmp restart\` — stop + start using \`asmpServer.startCommand\` in \`haath.json\` (or \`HAATH_ASMP_START_COMMAND\`).
  - \`haath asmp config-path\` — print the absolute path to \`asmp-server.json\`.
- **Embedded gateway ASMP** (\`/asmp\`) reads \`haath.json\` via tools; persistence is immediate for that app and does **not** require \`haath asmp reload\`.
- **LLM bearer token** for this HTTP agent lives in \`~/.haath/haath.json\` as \`model.apiKey\` (set in the gateway dashboard → LLM Gateway). Config API responses never include the raw key (\`hasApiKey\` only).
`;

function readUtf8IfExists(file: string): string | null {
  try {
    return fs.readFileSync(file, "utf8");
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code === "ENOENT") return null;
    throw e;
  }
}

function formatSkillsBlock(skills: LoadedSkill[]): string {
  if (skills.length === 0) {
    return "(No SKILL.md bundles found under ~/.haath/skills/ or <workspace>/.haath/skills/.)";
  }
  const parts: string[] = [];
  for (const s of skills) {
    const title = s.name ?? s.id;
    const desc = s.description ? `\n**Description:** ${s.description}` : "";
    parts.push(
      `### ${s.id} (${s.source})${desc}\n**Path:** \`${s.skillDir}\`\n\n${s.body}`,
    );
  }
  return parts.join("\n\n---\n\n");
}

/**
 * Assembles system context: soul.md, heartbeat.md, and Agent Skills (SKILL.md)
 * from ~/.haath/skills/{id}/SKILL.md and {workspaceRoot}/.haath/skills/{id}/SKILL.md.
 */
export function buildAgentSystemContext(workspaceRoot: string): string {
  const { haathDir } = resolveHaathPaths();
  const soulPath = path.join(haathDir, "soul.md");
  const heartbeatPath = path.join(haathDir, "heartbeat.md");

  const soul = readUtf8IfExists(soulPath) ?? "(soul.md missing — run `haath init`.)";
  const heartbeat =
    readUtf8IfExists(heartbeatPath) ??
    "(heartbeat.md missing — run `haath init`.)";

  const globalSkills = loadSkillsFromRoot(
    path.join(haathDir, "skills"),
    "global",
  );
  const workspaceSkills = loadSkillsFromRoot(
    path.join(workspaceRoot, ".haath", "skills"),
    "workspace",
  );
  const skills = mergeSkills(globalSkills, workspaceSkills);

  const assembled = `# Haath agent runtime context (assembled)

This block is injected by the gateway agent loop. It combines operator soul, heartbeat schedules, and Agent Skills (SKILL.md) from the global Haath directory and the workspace.

## soul.md

${soul}

## heartbeat.md

${heartbeat}

## Agent Skills (SKILL.md)

Skills are loaded from \`${path.join(haathDir, "skills")}\` (global) and \`${path.join(workspaceRoot, ".haath", "skills")}\` (workspace). Workspace skill IDs override global IDs.

${formatSkillsBlock(skills)}

${RUNTIME_OPERATOR_NOTES}
`;

  if (assembled.length > MAX_SYSTEM_CHARS) {
    return `${assembled.slice(0, MAX_SYSTEM_CHARS)}\n\n[…truncated to ${MAX_SYSTEM_CHARS} characters…]`;
  }
  return assembled;
}
