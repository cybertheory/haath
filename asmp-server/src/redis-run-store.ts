import { existsSync } from "fs";
import { fileURLToPath } from "node:url";
import { createSyncFn } from "synckit";
import type { RunRecord } from "scp-sdk";

type RedisPayload =
  | { op: "get"; url: string; prefix: string; runId: string }
  | {
      op: "set";
      url: string;
      prefix: string;
      runId: string;
      record: RunRecord;
    }
  | { op: "disconnect"; url: string };

const workerJs = fileURLToPath(
  new URL("./redis-run-store-worker.js", import.meta.url),
);
const workerTs = fileURLToPath(
  new URL("./redis-run-store-worker.ts", import.meta.url),
);
const workerPath = existsSync(workerJs) ? workerJs : workerTs;

const syncRedis = createSyncFn(workerPath, {
  tsRunner: existsSync(workerJs) ? "node" : "tsx",
});

export type RedisRunStore = {
  get(runId: string): RunRecord | null;
  set(runId: string, record: RunRecord): void;
};

export function createRedisRunStore(
  redisUrl: string,
  keyPrefix: string,
): RedisRunStore {
  const prefix = keyPrefix.endsWith(":") ? keyPrefix : `${keyPrefix}:`;
  const base = { url: redisUrl, prefix };

  return {
    get(runId: string): RunRecord | null {
      const r = syncRedis({
        op: "get",
        ...base,
        runId,
      } satisfies RedisPayload) as RunRecord | null;
      return r;
    },
    set(runId: string, record: RunRecord): void {
      syncRedis({
        op: "set",
        ...base,
        runId,
        record,
      } satisfies RedisPayload);
    },
  };
}

export function disconnectRedisRunStore(redisUrl: string): void {
  try {
    syncRedis({ op: "disconnect", url: redisUrl } satisfies RedisPayload);
  } catch {
    /* ignore at exit */
  }
}
