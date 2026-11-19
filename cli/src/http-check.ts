const DEFAULT_TIMEOUT_MS = 5000;

export type CheckResult =
  | { ok: true; status?: number; snippet?: string }
  | { ok: false; error: string };

export async function fetchJson(
  url: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<{ ok: boolean; status: number; body: unknown }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    let body: unknown;
    const ct = res.headers.get("content-type") ?? "";
    if (ct.includes("application/json")) {
      body = await res.json();
    } else {
      const text = await res.text();
      body = text.slice(0, 200);
    }
    return { ok: res.ok, status: res.status, body };
  } finally {
    clearTimeout(t);
  }
}

export async function checkHttpOk(url: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<CheckResult> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, { method: "GET", signal: ctrl.signal });
    clearTimeout(t);
    if (res.ok) {
      return { ok: true, status: res.status };
    }
    return { ok: false, error: `HTTP ${res.status}` };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg };
  }
}

export function joinUrl(base: string, suffix: string): string {
  const b = base.replace(/\/+$/, "");
  if (!suffix || suffix === "/") {
    return b || base;
  }
  const s = suffix.startsWith("/") ? suffix : `/${suffix}`;
  return `${b}${s}`;
}
