/**
 * Preset standalone workflow: circular ENTRY → PLAN_CHANGE → APPLY_RESTART → VERIFY_RECONNECT → ENTRY.
 * Keep transitions aligned with ../defaults/asmp-server.json (and haath init copy).
 */
import os from "os";
import path from "path";
import type { SCPWorkflow } from "scp-sdk";

export const HAATH_STANDALONE_WORKFLOW_ID = "haath-standalone-loop";
export const HAATH_STANDALONE_INITIAL_STATE = "ENTRY";

/** Circular preset: edit config → restart process → reconnect clrun → back to entry. */
export const HAATH_STANDALONE_TRANSITIONS = [
  {
    from_state: "ENTRY",
    action: "plan_change",
    to_state: "PLAN_CHANGE",
    is_critical: false,
  },
  {
    from_state: "ENTRY",
    action: "skip_to_restart",
    to_state: "APPLY_RESTART",
    is_critical: false,
  },
  {
    from_state: "ENTRY",
    action: "skip_to_reconnect",
    to_state: "VERIFY_RECONNECT",
    is_critical: false,
  },
  {
    from_state: "PLAN_CHANGE",
    action: "apply_restart",
    to_state: "APPLY_RESTART",
    is_critical: false,
  },
  {
    from_state: "PLAN_CHANGE",
    action: "back_home",
    to_state: "ENTRY",
    is_critical: false,
  },
  {
    from_state: "APPLY_RESTART",
    action: "verify_reconnect",
    to_state: "VERIFY_RECONNECT",
    is_critical: false,
  },
  {
    from_state: "APPLY_RESTART",
    action: "back_plan",
    to_state: "PLAN_CHANGE",
    is_critical: false,
  },
  {
    from_state: "VERIFY_RECONNECT",
    action: "cycle_complete",
    to_state: "ENTRY",
    is_critical: false,
  },
  {
    from_state: "VERIFY_RECONNECT",
    action: "back_restart",
    to_state: "APPLY_RESTART",
    is_critical: false,
  },
] as const;

export function resolveAsmpServerConfigPath(): string {
  const dir = process.env.HAATH_DATA_DIR
    ? path.resolve(process.env.HAATH_DATA_DIR)
    : path.join(os.homedir(), ".haath");
  return path.join(dir, "asmp-server.json");
}

/**
 * Hints, dynamic CLI menus, and read-only tools for the standalone Haath loop.
 * Safe to call for any workflow; only enriches known state names.
 */
export function applyStandaloneWorkflowPreset(wf: SCPWorkflow): void {
  const base = wf.base_url.replace(/\/$/, "");
  const cfgPath = resolveAsmpServerConfigPath();

  wf.hint(
    "ENTRY",
    `**Haath standalone ASMP — entry hub.** This workflow is a **circle**: you move through plan → restart → reconnect, then return here.

- **HTTP base:** \`${base}\`
- **Self-serve:** Edit \`${cfgPath}\` to change states/transitions (structure only; hints/tools are baked into the server binary). After edits you **must restart** this process so it re-reads the file.
- Use **clrun** in dynamic ASMP / remote-CLI mode against \`${base}\` to create runs, transition, and read frames.
- Typical loop: \`plan_change\` → edit JSON on disk → \`apply_restart\` → run \`haath asmp reload\` (or restart) via clrun → \`verify_reconnect\` → attach clrun again → \`cycle_complete\` back here.`,
  )
    .cli("ENTRY", {
      prompt: "Standalone loop — entry",
      hint: "Start the cycle, or jump to restart / reconnect.",
      options: [
        { action: "plan_change", label: "Plan edits (config path & schema)" },
        { action: "skip_to_restart", label: "Jump to restart steps" },
        { action: "skip_to_reconnect", label: "Jump to reconnect / clrun" },
      ],
    })
    .tool(
      "ENTRY",
      "describe_standalone_loop",
      async () => ({
        states: ["ENTRY", "PLAN_CHANGE", "APPLY_RESTART", "VERIFY_RECONNECT"],
        cycle:
          "ENTRY → PLAN_CHANGE → APPLY_RESTART → VERIFY_RECONNECT → ENTRY (via cycle_complete)",
        configFile: cfgPath,
        httpBase: base,
      }),
      {
        description:
          "Summary of the preset circular workflow and where config lives.",
      },
    );

  wf.hint(
    "PLAN_CHANGE",
    `**Plan changes to this server.** The workflow graph is defined under \`workflow\` in **\`${cfgPath}\`** (\`initialState\`, \`transitions\`). This Node process loads that file **only at startup** — there is no hot reload.

1. Open the file (tool: \`asmp_config_absolute_path\`).
2. Edit \`workflow.transitions\` / \`workflow.initialState\` / \`workflow.id\` as needed. Keep \`from_state\`, \`action\`, \`to_state\` consistent.
3. Save, then transition to **APPLY_RESTART** and follow restart steps (use **clrun** to run \`haath asmp reload\` or your process manager).

After a custom workflow replaces this preset, built-in hints may no longer match your state names; the server still serves your FSM.`,
  )
    .cli("PLAN_CHANGE", {
      prompt: "Planning config edits",
      hint: "When ready, move on to restart, or go back to entry.",
      options: [
        { action: "apply_restart", label: "Done planning → restart server" },
        { action: "back_home", label: "Back to ENTRY" },
      ],
    })
    .tool(
      "PLAN_CHANGE",
      "asmp_config_absolute_path",
      async () => ({ path: cfgPath }),
      {
        description: "Absolute path to asmp-server.json for editing.",
      },
    )
    .tool(
      "PLAN_CHANGE",
      "workflow_json_shape",
      async () => ({
        reminder:
          "Top-level keys: port, host, redis (optional), workflow: { id, initialState, baseUrl?, transitions: [{ from_state, action, to_state, is_critical? }] }",
      }),
      { description: "Minimal schema reminder for asmp-server.json." },
    );

  wf.hint(
    "APPLY_RESTART",
    `**Apply restart** so the server reloads **\`${cfgPath}\`**. The running process does not watch the file.

Use **clrun** (only tool available to the HTTP agent) to execute, for example:
- \`haath asmp reload\` — same as restart for the bundled CLI-managed process
- \`haath asmp restart\` — requires \`asmpServer.startCommand\` (or \`HAATH_ASMP_START_COMMAND\`) in \`~/.haath/haath.json\`
- Or stop/start your supervisor (Docker, systemd, etc.)

After the new process is listening on the same **\`${base}\`**, transition to **VERIFY_RECONNECT**.`,
  )
    .cli("APPLY_RESTART", {
      prompt: "Restart standalone ASMP",
      hint: "After restart, verify with reconnect; or step back to planning.",
      options: [
        { action: "verify_reconnect", label: "Restart done → verify & reconnect" },
        { action: "back_plan", label: "Back to PLAN_CHANGE" },
      ],
    })
    .tool(
      "APPLY_RESTART",
      "suggested_restart_commands",
      async () => ({
        haath_cli: ["haath asmp config-path", "haath asmp reload", "haath asmp restart"],
        note: "Run these via clrun from the operator shell session the agent controls.",
      }),
      { description: "Example haath CLI commands for reload/restart." },
    );

  wf.hint(
    "VERIFY_RECONNECT",
    `**Verify and reconnect.** Confirm **\`${base}\`** responds (e.g. health or OpenAPI). Start a **new ASMP run** if the old Redis run ids are stale after restart.

Use **clrun** dynamic ASMP / remote-CLI mode (see clrun README) with base URL **\`${base}\`**:
- Create or attach a session, start a run, \`GET\` frame / \`POST\` transitions as required.
- When satisfied, transition **cycle_complete** to return to **ENTRY** and begin again.`,
  )
    .cli("VERIFY_RECONNECT", {
      prompt: "Reconnect after restart",
      hint: "Finish the cycle back to ENTRY, or revisit restart.",
      options: [
        { action: "cycle_complete", label: "Done → return to ENTRY (close loop)" },
        { action: "back_restart", label: "Back to APPLY_RESTART" },
      ],
    })
    .tool(
      "VERIFY_RECONNECT",
      "reconnect_checklist",
      async () => ({
        baseUrl: base,
        steps: [
          `Probe ${base} (health or OpenAPI route per your deployment)`,
          "Start a new run via ASMP API if needed",
          "Point clrun remote-CLI at this base URL",
          "POST transition cycle_complete when ready to loop to ENTRY",
        ],
      }),
      { description: "Checklist for reconnecting clients after restart." },
    );
}
