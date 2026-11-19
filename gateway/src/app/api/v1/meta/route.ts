import { NextResponse } from "next/server";
import {
  HAATH_ASMP_BASE_PATH,
  HAATH_CONFIG_PATH,
  HAATH_GATEWAY_PORT,
} from "@/lib/constants";
import { resolveHaathPaths } from "@/lib/haath-store";
import { resolveAsmpPublicBase } from "@/lib/gateway-asmp";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const asmpPublicBase = resolveAsmpPublicBase(request);
  const { haathDir, haathJsonPath } = resolveHaathPaths();
  const asmpServerConfigPath = `${haathDir}/asmp-server.json`;
  return NextResponse.json({
    gatewayPort: HAATH_GATEWAY_PORT,
    haathConfigDisplayPath: HAATH_CONFIG_PATH,
    haathConfigAbsolutePath: haathJsonPath,
    asmpServerConfigDisplayPath: "~/.haath/asmp-server.json",
    asmpServerConfigAbsolutePath: asmpServerConfigPath,
    haathCli: {
      asmpReload: "haath asmp reload",
      asmpApplyConfig: "haath asmp apply-config",
      asmpRestart: "haath asmp restart",
      asmpConfigPath: "haath asmp config-path",
    },
    asmp: {
      basePath: HAATH_ASMP_BASE_PATH,
      publicBaseUrl: asmpPublicBase,
      clrunDocsUrl: "https://github.com/cybertheory/clrun",
    },
    api: {
      v1: {
        config: "/api/v1/config",
        configAgent: "/api/v1/config/agent",
        configWaterfall: "/api/v1/config/waterfall",
        configModel: "/api/v1/config/model",
        health: "/api/v1/health",
        meta: "/api/v1/meta",
        status: "/api/v1/status",
        fsmGateway: "/api/v1/fsm/gateway",
        fsmRemote: "/api/v1/fsm/remote",
        agentMessage: "/api/v1/agent/message",
      },
      legacyHaath: "/api/haath",
    },
    asmpMermaid: `${HAATH_ASMP_BASE_PATH}/mermaid`,
    agentLoop: {
      env: "HAATH_AGENT_LOOP=1",
      logPathDisplay: "~/.haath/run/agent-loop.log",
      optionalEnv: [
        "HAATH_OPENROUTER_HTTP_REFERER",
        "HAATH_OPENROUTER_TITLE",
        "HAATH_AGENT_WORKSPACE",
        "HAATH_AGENT_INTERVAL_MS",
        "HAATH_GATEWAY_PORT",
        "PORT",
      ],
    },
  });
}
