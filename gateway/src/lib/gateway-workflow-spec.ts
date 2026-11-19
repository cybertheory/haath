import type { TransitionDef } from "@/lib/asmp-sdk";

/** Single source of truth for the gateway-embedded ASMP workflow (diagrams + handler). */
export const GATEWAY_ASMP_WORKFLOW_ID = "haath-gateway-config";
export const GATEWAY_ASMP_INITIAL_STATE = "HOME";

export const GATEWAY_ASMP_TRANSITIONS: TransitionDef[] = [
  {
    from_state: "HOME",
    action: "go_agent",
    to_state: "AGENT",
    is_critical: false,
  },
  {
    from_state: "HOME",
    action: "go_waterfall",
    to_state: "WATERFALL",
    is_critical: false,
  },
  {
    from_state: "AGENT",
    action: "back",
    to_state: "HOME",
    is_critical: false,
  },
  {
    from_state: "WATERFALL",
    action: "back",
    to_state: "HOME",
    is_critical: false,
  },
];
