import { visualizeFsm } from "@/lib/asmp-sdk";
import {
  GATEWAY_ASMP_INITIAL_STATE,
  GATEWAY_ASMP_TRANSITIONS,
  GATEWAY_ASMP_WORKFLOW_ID,
} from "@/lib/gateway-workflow-spec";

export function buildGatewayMermaid(currentState: string | null): string {
  return visualizeFsm(
    GATEWAY_ASMP_WORKFLOW_ID,
    GATEWAY_ASMP_INITIAL_STATE,
    GATEWAY_ASMP_TRANSITIONS,
    currentState,
  );
}
