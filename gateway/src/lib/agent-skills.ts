import fs from "fs";
import path from "path";

export type SkillSource = "global" | "workspace";

export type LoadedSkill = {
  /** Directory name under skills/ */
  id: string;
  source: SkillSource;
  name?: string;
  description?: string;
  body: string;
  skillDir: string;
};

/** Minimal YAML frontmatter parse for Agent Skills (name, description). */
export function parseSkillFrontmatter(md: string): {
  meta: Record<string, string>;
  body: string;
} {
  const t = md.trimStart();
  if (!t.startsWith("---")) {
    return { meta: {}, body: md.trim() };
  }
  const rest = t.slice(3).replace(/^\r?\n/, "");
  const close = rest.search(/\r?\n---(\r?\n|$)/);
  if (close === -1) {
    return { meta: {}, body: md.trim() };
  }
  const raw = rest.slice(0, close).trim();
  const body = rest.slice(close).replace(/^\r?\n---(\r?\n|$)/, "").trim();
  const meta: Record<string, string> = {};
  for (const line of raw.split("\n")) {
    const m = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (m) meta[m[1]] = m[2].trim();
  }
  return { meta, body };
}

export function loadSkillsFromRoot(
  skillsRoot: string,
  source: SkillSource,
): LoadedSkill[] {
  if (!fs.existsSync(skillsRoot)) return [];
  const out: LoadedSkill[] = [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(skillsRoot, { withFileTypes: true });
  } catch {
    return [];
  }
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const skillMd = path.join(skillsRoot, ent.name, "SKILL.md");
    if (!fs.existsSync(skillMd)) continue;
    let raw: string;
    try {
      raw = fs.readFileSync(skillMd, "utf8");
    } catch {
      continue;
    }
    const { meta, body } = parseSkillFrontmatter(raw);
    out.push({
      id: ent.name,
      source,
      name: meta.name,
      description: meta.description,
      body,
      skillDir: path.join(skillsRoot, ent.name),
    });
  }
  return out;
}

/** Workspace skill with same id overrides global. */
export function mergeSkills(
  globalSkills: LoadedSkill[],
  workspaceSkills: LoadedSkill[],
): LoadedSkill[] {
  const map = new Map<string, LoadedSkill>();
  for (const s of globalSkills) map.set(s.id, s);
  for (const s of workspaceSkills) map.set(s.id, s);
  return [...map.values()].sort((a, b) => a.id.localeCompare(b.id));
}
