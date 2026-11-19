import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

if (process.env.SKIP_HAATH_POSTINSTALL === "1") {
  process.exit(0);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const subs = [
  { name: "cli", args: ["install", "--omit=dev"] },
  { name: "gateway", args: ["install"] },
  { name: "asmp-server", args: ["install"] },
];

for (const { name, args } of subs) {
  const dir = path.join(root, name);
  if (!fs.existsSync(path.join(dir, "package.json"))) {
    continue;
  }
  console.log(`[haath] npm ${args.join(" ")} in ${name}…`);
  const r = spawnSync("npm", args, {
    cwd: dir,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (r.status !== 0) {
    process.exit(r.status ?? 1);
  }
}
