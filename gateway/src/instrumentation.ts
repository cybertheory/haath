/**
 * Starts the Haath agent loop in the Node gateway process when enabled.
 * Set HAATH_AGENT_LOOP=1. LLM API key is read from ~/.haath/haath.json (model.apiKey), set in the dashboard.
 * Optional: HAATH_AGENT_WORKSPACE, HAATH_AGENT_INTERVAL_MS (default 120000).
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.HAATH_AGENT_LOOP !== "1") return;

  const { startHaathAgentLoop } = await import("@/lib/agent-loop");
  startHaathAgentLoop();
}
