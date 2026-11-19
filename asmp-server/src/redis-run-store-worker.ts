import { Redis } from "ioredis";
import { runAsWorker } from "synckit";

const clients = new Map<string, Redis>();

function getClient(url: string): Redis {
  let c = clients.get(url);
  if (!c) {
    c = new Redis(url, { maxRetriesPerRequest: 3 });
    clients.set(url, c);
  }
  return c;
}

type RunRecord = {
  state: string;
  data: Record<string, unknown>;
  milestones: string[];
};

type Payload =
  | { op: "get"; url: string; prefix: string; runId: string }
  | {
      op: "set";
      url: string;
      prefix: string;
      runId: string;
      record: RunRecord;
    }
  | { op: "disconnect"; url: string };

runAsWorker(async (payload: Payload) => {
  if (payload.op === "disconnect") {
    const c = clients.get(payload.url);
    if (c) {
      await c.quit();
      clients.delete(payload.url);
    }
    return true;
  }

  const client = getClient(payload.url);
  const key = payload.prefix + payload.runId;

  if (payload.op === "get") {
    const raw = await client.get(key);
    if (raw == null || raw === "") return null;
    return JSON.parse(raw) as RunRecord;
  }

  if (payload.op === "set") {
    await client.set(key, JSON.stringify(payload.record));
    return true;
  }

  throw new Error("unknown redis worker op");
});
