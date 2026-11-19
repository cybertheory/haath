"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Cpu,
  GitBranch,
  LayoutDashboard,
  Loader2,
  Save,
  Search,
  Server,
  Settings2,
  Terminal,
} from "lucide-react";
import {
  HAATH_ASMP_BASE_PATH,
  HAATH_CONFIG_PATH,
  HAATH_GATEWAY_PORT,
} from "@/lib/constants";
import type { HaathConfigSafeJson } from "@/lib/haath-store";
import { MermaidPreview } from "@/components/mermaid-preview";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type TabId =
  | "overview"
  | "monitoring"
  | "llmGateway"
  | "agent"
  | "standalone"
  | "fsm"
  | "raw";

const NAV: { id: TabId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "monitoring", label: "Monitoring", icon: Activity },
  { id: "llmGateway", label: "LLM Gateway", icon: Cpu },
  { id: "agent", label: "Agent", icon: Terminal },
  { id: "standalone", label: "Standalone ASMP", icon: Server },
  { id: "fsm", label: "FSM diagrams", icon: GitBranch },
  { id: "raw", label: "Raw JSON", icon: Settings2 },
];

type StatusPayload = {
  api: { ok: boolean; port: number };
  embeddedAsmp: { path: string; ok: boolean; status: number; error?: string };
  standaloneAsmp:
    | { configured: false }
    | {
        configured: true;
        baseUrl: string;
        ok: boolean;
        status?: number;
        error?: string;
      };
  clrun: { installed: boolean };
};

const emptyModel = {
  provider: "openrouter",
  modelId: "openai/gpt-4o-mini",
  baseUrl: "https://openrouter.ai/api/v1",
  apiKeyEnvVar: "",
  notes: "",
  hasApiKey: false,
};

export function GatewayDashboard() {
  const [config, setConfig] = useState<HaathConfigSafeJson | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(
    null,
  );
  const [asmpBaseUrl, setAsmpBaseUrl] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>("overview");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);

  const [gatewayMermaid, setGatewayMermaid] = useState<string | null>(null);
  const [remoteMermaid, setRemoteMermaid] = useState<string | null>(null);
  const [fsmRunId, setFsmRunId] = useState("");
  const [fsmErr, setFsmErr] = useState<string | null>(null);
  /** New API key (never loaded from server); empty = leave stored key unchanged on save. */
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const [clearApiKey, setClearApiKey] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/v1/config");
      if (!res.ok) {
        const j = (await res.json()) as { error?: string };
        throw new Error(j.error ?? res.statusText);
      }
      const data = (await res.json()) as HaathConfigSafeJson;
      setConfig(data);
      setApiKeyDraft("");
      setClearApiKey(false);
    } catch (e) {
      setMessage({
        type: "err",
        text: e instanceof Error ? e.message : "Load failed",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await fetch("/api/v1/status");
      if (!res.ok) return;
      setStatus((await res.json()) as StatusPayload);
    } catch {
      setStatus(null);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/v1/meta");
        if (!res.ok) return;
        const m = (await res.json()) as { asmp?: { publicBaseUrl?: string } };
        if (m.asmp?.publicBaseUrl) setAsmpBaseUrl(m.asmp.publicBaseUrl);
      } catch {
        /* ignore */
      }
    })();
  }, []);

  useEffect(() => {
    if (tab !== "monitoring") return;
    void loadStatus();
  }, [tab, loadStatus]);

  const loadFsmDiagrams = useCallback(async () => {
    setFsmErr(null);
    const q = fsmRunId.trim() ? `?run_id=${encodeURIComponent(fsmRunId.trim())}` : "";
    try {
      const g = await fetch(`/api/v1/fsm/gateway${q}`);
      if (!g.ok) {
        const j = (await g.json()) as { error?: string };
        throw new Error(j.error ?? "Gateway FSM failed");
      }
      const gj = (await g.json()) as { mermaid: string };
      setGatewayMermaid(gj.mermaid);
    } catch (e) {
      setFsmErr(e instanceof Error ? e.message : "Gateway FSM failed");
      setGatewayMermaid(null);
    }

    const remoteBase = config?.agent.asmpBaseUrl?.trim();
    if (!remoteBase) {
      setRemoteMermaid(null);
      return;
    }
    try {
      const r = await fetch(
        `/api/v1/fsm/remote?baseUrl=${encodeURIComponent(remoteBase)}${fsmRunId.trim() ? `&run_id=${encodeURIComponent(fsmRunId.trim())}` : ""}`,
      );
      if (!r.ok) {
        setRemoteMermaid(null);
        return;
      }
      const rj = (await r.json()) as { mermaid: string };
      setRemoteMermaid(rj.mermaid);
    } catch {
      setRemoteMermaid(null);
    }
  }, [config?.agent.asmpBaseUrl, fsmRunId]);

  useEffect(() => {
    if (tab !== "fsm") return;
    void loadFsmDiagrams();
  }, [tab, loadFsmDiagrams]);

  const filteredNav = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return NAV;
    return NAV.filter(
      (n) =>
        n.label.toLowerCase().includes(q) || n.id.toLowerCase().includes(q),
    );
  }, [search]);

  const save = async () => {
    if (!config) return;
    setSaving(true);
    setMessage(null);
    try {
      const model = config.model ?? emptyModel;
      const modelPatch: Record<string, unknown> = {
        provider: model.provider,
        modelId: model.modelId,
        baseUrl: model.baseUrl,
        notes: model.notes,
      };
      if (clearApiKey) {
        modelPatch.apiKey = null;
      } else if (apiKeyDraft.trim()) {
        modelPatch.apiKey = apiKeyDraft.trim();
      }

      const res = await fetch("/api/v1/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: config.version,
          agent: config.agent,
          waterfall: config.waterfall,
          model: modelPatch,
          asmpServer: config.asmpServer,
        }),
      });
      if (!res.ok) {
        const j = (await res.json()) as { error?: string };
        throw new Error(j.error ?? res.statusText);
      }
      const data = (await res.json()) as HaathConfigSafeJson;
      setConfig(data);
      setApiKeyDraft("");
      setClearApiKey(false);
      setMessage({ type: "ok", text: "Saved to ~/.haath/haath.json" });
    } catch (e) {
      setMessage({
        type: "err",
        text: e instanceof Error ? e.message : "Save failed",
      });
    } finally {
      setSaving(false);
    }
  };

  const model = config?.model ?? emptyModel;

  if (loading && !config) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-zinc-500">
        <Loader2 className="size-5 animate-spin" />
        Loading configuration…
      </div>
    );
  }

  if (!config) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
        {message?.text ?? "Could not load configuration."}
        <Button variant="outline" className="mt-3" onClick={() => void load()}>
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 gap-8">
      <aside className="hidden w-56 shrink-0 flex-col gap-4 md:flex">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
          <Input
            placeholder="Search sections…"
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <nav className="flex flex-col gap-0.5">
          {filteredNav.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                  active
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
                }`}
              >
                <Icon className="size-4 shrink-0 opacity-80" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </aside>

      <div className="min-w-0 flex-1 flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3 md:hidden">
          <Input
            placeholder="Search…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-xs"
          />
          <select
            className="rounded-md border border-zinc-200 bg-white px-2 py-2 text-sm dark:border-zinc-800 dark:bg-zinc-950"
            value={tab}
            onChange={(e) => setTab(e.target.value as TabId)}
          >
            {NAV.map((n) => (
              <option key={n.id} value={n.id}>
                {n.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-zinc-500">
            <Server className="size-4 shrink-0" />
            <span>
              Port{" "}
              <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
                {HAATH_GATEWAY_PORT}
              </code>
              <span className="mx-1 text-zinc-400">·</span>
              <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
                {HAATH_CONFIG_PATH}
              </code>
            </span>
          </div>
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Save className="size-4" />
            )}
            Save
          </Button>
        </div>

        {message && (
          <p
            className={
              message.type === "ok"
                ? "text-sm text-emerald-700 dark:text-emerald-400"
                : "text-sm text-red-700 dark:text-red-400"
            }
          >
            {message.text}
          </p>
        )}

        {tab === "overview" && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <LayoutDashboard className="size-4" />
                Overview
              </CardTitle>
              <CardDescription>
                Haath gateway REST API, embedded ASMP at{" "}
                <code className="rounded bg-zinc-100 px-1 font-mono dark:bg-zinc-900">
                  {HAATH_ASMP_BASE_PATH}
                </code>
                , and optional standalone ASMP for workflow runs.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-zinc-600 dark:text-zinc-400">
              {asmpBaseUrl && (
                <p>
                  <span className="font-medium text-zinc-800 dark:text-zinc-200">
                    Embedded ASMP base (clrun):
                  </span>{" "}
                  <code className="break-all rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-xs dark:bg-zinc-900">
                    {asmpBaseUrl}
                  </code>
                </p>
              )}
              <p className="text-xs leading-relaxed">
                FSM JSON:{" "}
                <code className="rounded bg-zinc-100 px-1 dark:bg-zinc-900">
                  GET /api/v1/fsm/gateway
                </code>
                , Mermaid download{" "}
                <code className="rounded bg-zinc-100 px-1 dark:bg-zinc-900">
                  ?download=1
                </code>
                . Remote server:{" "}
                <code className="rounded bg-zinc-100 px-1 dark:bg-zinc-900">
                  GET /api/v1/fsm/remote?baseUrl=…
                </code>{" "}
                (tries{" "}
                <code className="rounded bg-zinc-100 px-1 dark:bg-zinc-900">
                  /fsm/mermaid.json
                </code>{" "}
                then{" "}
                <code className="rounded bg-zinc-100 px-1 dark:bg-zinc-900">
                  /visualize
                </code>
                ).
              </p>
            </CardContent>
          </Card>
        )}

        {tab === "monitoring" && (
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Activity className="size-4" />
                  Monitoring
                </CardTitle>
                <CardDescription>
                  API port, embedded ASMP reachability, configured standalone ASMP, clrun.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={statusLoading}
                onClick={() => void loadStatus()}
              >
                {statusLoading ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : null}
                Refresh
              </Button>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              {status ? (
                <ul className="space-y-2 text-zinc-700 dark:text-zinc-300">
                  <li>
                    <span className="font-medium">REST API</span>: port{" "}
                    {status.api.port}, ok{" "}
                    <StatusDot ok={status.api.ok} />
                  </li>
                  <li>
                    <span className="font-medium">Embedded ASMP</span>{" "}
                    <code className="text-xs">{status.embeddedAsmp.path}</code>{" "}
                    HTTP {status.embeddedAsmp.status}{" "}
                    <StatusDot ok={status.embeddedAsmp.ok} />
                    {status.embeddedAsmp.error && (
                      <span className="ml-2 text-red-600">
                        {status.embeddedAsmp.error}
                      </span>
                    )}
                  </li>
                  <li>
                    <span className="font-medium">Standalone ASMP</span>:{" "}
                    {!status.standaloneAsmp.configured ? (
                      "not configured (empty agent ASMP URL)"
                    ) : (
                      <>
                        <code className="break-all text-xs">
                          {status.standaloneAsmp.baseUrl}
                        </code>{" "}
                        <StatusDot ok={status.standaloneAsmp.ok} />
                        {status.standaloneAsmp.status != null && (
                          <span className="ml-1 text-zinc-500">
                            HTTP {status.standaloneAsmp.status}
                          </span>
                        )}
                        {status.standaloneAsmp.error && (
                          <span className="ml-2 text-red-600">
                            {status.standaloneAsmp.error}
                          </span>
                        )}
                      </>
                    )}
                  </li>
                  <li>
                    <span className="font-medium">clrun</span>{" "}
                    <StatusDot ok={status.clrun.installed} />
                    {status.clrun.installed ? " on PATH" : " not found"}
                  </li>
                </ul>
              ) : (
                <p className="text-zinc-500">No status yet — refresh.</p>
              )}
            </CardContent>
          </Card>
        )}

        {tab === "llmGateway" && (
          <div className="flex flex-col gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Cpu className="size-4" />
                  Model
                </CardTitle>
                <CardDescription>
                  OpenRouter by default (OpenAI-compatible API). The bearer token is
                  stored in <code className="text-xs">~/.haath/haath.json</code> as{" "}
                  <code className="text-xs">model.apiKey</code> (never returned by the
                  API). Enable Waterfall below to route through your LLM gateway URL
                  instead.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="m-provider">Provider</Label>
                  <Input
                    id="m-provider"
                    placeholder="openrouter"
                    value={model.provider}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        model: { ...model, provider: e.target.value },
                      })
                    }
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="m-id">Model ID</Label>
                  <Input
                    id="m-id"
                    placeholder="openai/gpt-4o-mini"
                    value={model.modelId}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        model: { ...model, modelId: e.target.value },
                      })
                    }
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="m-base">Base URL</Label>
                  <Input
                    id="m-base"
                    placeholder="https://openrouter.ai/api/v1 (optional if not using Waterfall)"
                    value={model.baseUrl}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        model: { ...model, baseUrl: e.target.value },
                      })
                    }
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="m-key">API key</Label>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {clearApiKey
                      ? "The stored key will be removed when you save."
                      : model.hasApiKey
                        ? "A key is already saved. Enter a new value to replace it, or clear below."
                        : "Paste your OpenRouter or gateway bearer token."}
                  </p>
                  <Input
                    id="m-key"
                    type="password"
                    autoComplete="new-password"
                    placeholder={
                      model.hasApiKey
                        ? "New key (optional until you save)"
                        : "sk-…"
                    }
                    value={apiKeyDraft}
                    onChange={(e) => {
                      setApiKeyDraft(e.target.value);
                      setClearApiKey(false);
                    }}
                  />
                  {model.hasApiKey && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-fit text-xs"
                      onClick={() => {
                        setClearApiKey(true);
                        setApiKeyDraft("");
                      }}
                    >
                      Clear stored key
                    </Button>
                  )}
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="m-notes">Notes</Label>
                  <Input
                    id="m-notes"
                    value={model.notes}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        model: { ...model, notes: e.target.value },
                      })
                    }
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Waterfall LLM gateway</CardTitle>
                <CardDescription>
                  When enabled, all agent LLM calls use this OpenAI-compatible base URL
                  (your Waterfall or other gateway) instead of model.baseUrl / OpenRouter.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <label className="flex cursor-pointer items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 rounded border-zinc-300 dark:border-zinc-700"
                    checked={config.waterfall.enabled}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        waterfall: {
                          ...config.waterfall,
                          enabled: e.target.checked,
                        },
                      })
                    }
                  />
                  <span className="font-medium text-zinc-900 dark:text-zinc-50">
                    Use Waterfall gateway for LLM calls
                  </span>
                </label>
                <div className="grid gap-2">
                  <Label htmlFor="wf-url">Gateway URL</Label>
                  <Input
                    id="wf-url"
                    placeholder="https://…"
                    value={config.waterfall.gatewayUrl}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        waterfall: {
                          ...config.waterfall,
                          gatewayUrl: e.target.value,
                        },
                      })
                    }
                  />
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {tab === "agent" && (
          <Card>
            <CardHeader>
              <CardTitle>Agent</CardTitle>
              <CardDescription>
                Identity and standalone ASMP workflow server URL.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="grid gap-2">
                <Label htmlFor="agent-name">Name</Label>
                <Input
                  id="agent-name"
                  value={config.agent.name}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      agent: { ...config.agent, name: e.target.value },
                    })
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="asmp-url">ASMP base URL</Label>
                <Input
                  id="asmp-url"
                  placeholder="http://localhost:8000"
                  value={config.agent.asmpBaseUrl}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      agent: { ...config.agent, asmpBaseUrl: e.target.value },
                    })
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="notes">Notes</Label>
                <Input
                  id="notes"
                  placeholder="Optional operator notes"
                  value={config.agent.notes}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      agent: { ...config.agent, notes: e.target.value },
                    })
                  }
                />
              </div>
            </CardContent>
          </Card>
        )}

        {tab === "standalone" && (
          <Card>
            <CardHeader>
              <CardTitle>Standalone ASMP server</CardTitle>
              <CardDescription>
                Optional metadata for how you start the workflow ASMP server (separate
                from this gateway). Config file:{" "}
                <code className="rounded bg-zinc-100 px-1 text-xs dark:bg-zinc-900">
                  ~/.haath/asmp-server.json
                </code>{" "}
                for the{" "}
                <code className="rounded bg-zinc-100 px-1 text-xs dark:bg-zinc-900">
                  asmp-server
                </code>{" "}
                package.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="grid gap-2">
                <Label htmlFor="asmp-cmd">Start command</Label>
                <Input
                  id="asmp-cmd"
                  placeholder="npx tsx asmp-server/src/index.ts"
                  value={config.asmpServer?.startCommand ?? ""}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      asmpServer: {
                        ...(config.asmpServer ?? {}),
                        startCommand: e.target.value,
                      },
                    })
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="asmp-cwd">Working directory</Label>
                <Input
                  id="asmp-cwd"
                  placeholder="/path/to/repo"
                  value={config.asmpServer?.cwd ?? ""}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      asmpServer: {
                        ...(config.asmpServer ?? {}),
                        cwd: e.target.value,
                      },
                    })
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="asmp-health">Health path (appended to ASMP base URL)</Label>
                <Input
                  id="asmp-health"
                  placeholder="/ or /health"
                  value={config.asmpServer?.healthPath ?? ""}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      asmpServer: {
                        ...(config.asmpServer ?? {}),
                        healthPath: e.target.value,
                      },
                    })
                  }
                />
              </div>
            </CardContent>
          </Card>
        )}

        {tab === "fsm" && (
          <div className="flex flex-col gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <GitBranch className="size-4" />
                  FSM diagrams
                </CardTitle>
                <CardDescription>
                  Gateway-embedded workflow and optional remote server (from Agent ASMP
                  URL). Optional run ID highlights current state when the server has
                  that run.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="flex flex-wrap items-end gap-3">
                  <div className="grid min-w-[12rem] flex-1 gap-2">
                    <Label htmlFor="fsm-run">Run ID (optional)</Label>
                    <Input
                      id="fsm-run"
                      placeholder="UUID from /runs/…"
                      value={fsmRunId}
                      onChange={(e) => setFsmRunId(e.target.value)}
                    />
                  </div>
                  <Button type="button" variant="outline" onClick={() => void loadFsmDiagrams()}>
                    Reload diagrams
                  </Button>
                </div>
                {fsmErr && (
                  <p className="text-sm text-red-600 dark:text-red-400">{fsmErr}</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base">Gateway embedded ASMP</CardTitle>
                <a
                  className="text-sm font-medium text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-100"
                  href={`/api/v1/fsm/gateway?download=1${fsmRunId.trim() ? `&run_id=${encodeURIComponent(fsmRunId.trim())}` : ""}`}
                >
                  Download .mmd
                </a>
              </CardHeader>
              <CardContent>
                <MermaidPreview source={gatewayMermaid} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base">Standalone ASMP</CardTitle>
                {config.agent.asmpBaseUrl.trim() ? (
                  <a
                    className="text-sm font-medium text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-100"
                    href={`/api/v1/fsm/remote?baseUrl=${encodeURIComponent(config.agent.asmpBaseUrl.trim())}&download=1${fsmRunId.trim() ? `&run_id=${encodeURIComponent(fsmRunId.trim())}` : ""}`}
                  >
                    Download .mmd
                  </a>
                ) : (
                  <span className="text-sm text-zinc-500">Set Agent ASMP URL first</span>
                )}
              </CardHeader>
              <CardContent>
                {!config.agent.asmpBaseUrl.trim() ? (
                  <p className="text-sm text-zinc-500">
                    Configure the standalone ASMP base URL in the Agent tab to preview
                    its FSM.
                  </p>
                ) : (
                  <MermaidPreview source={remoteMermaid} />
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {tab === "raw" && (
          <Card>
              <CardHeader>
              <CardTitle>Raw JSON</CardTitle>
              <CardDescription>
                API view of config: <code className="text-xs">model.apiKey</code> is
                never shown; use <code className="text-xs">hasApiKey</code> instead.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <pre className="max-h-[32rem] overflow-auto rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-xs leading-relaxed dark:border-zinc-800 dark:bg-zinc-900">
                {JSON.stringify(config, null, 2)}
              </pre>
            </CardContent>
          </Card>
        )}

        {config.updatedAt && (
          <p className="text-center text-xs text-zinc-400">
            Last written: {new Date(config.updatedAt).toLocaleString()}
          </p>
        )}
      </div>
    </div>
  );
}

function StatusDot({ ok }: { ok: boolean }) {
  return (
    <span
      className={`inline-block size-2 rounded-full align-middle ${
        ok ? "bg-emerald-500" : "bg-red-500"
      }`}
      title={ok ? "ok" : "not ok"}
    />
  );
}
