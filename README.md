# Haath

**Haath** is an autonomous LLM agent that **executes inside a Finite State Machine**. It uses [**ASMP**](https://github.com/cybertheory/asmp) (**Agent State Machine Protocol**) to define where the agent is in a workflow, what it may do next, and what context matters *right now*. It uses [**clrun**](https://github.com/cybertheory/clrun) to drive those workflows from the terminal: the same agent-native CLI can attach to **remote** ASMP servers or **local** in-process FSMs, run shell commands, and follow the **dynamic CLI** surface that ASMP exposes per state (`GET /runs/{run_id}/cli`).

The central idea: **the model does not “see every tool at once.”** It sees the current **state frame**—hints, valid transitions, optional **active skill**, and stage-scoped tools/resources—then acts through **CLIs and HTTP** that are tied to that state. **Haath can add, remove, and refine states** as new context appears, so behavior improves over time. Workflows and FSM definitions can be **exported, downloaded, and merged**, so learned structure stays **modular** and shareable across agents and deployments.

---

## Quickstart

```bash
npm install -g haath
haath init
haath start
```

Open **http://127.0.0.1:28657** for the dashboard. Stop with **Ctrl+C** or **`haath stop`**. **`haath start --prod`** runs the gateway in production mode (**`next start`**).

**Send a message to the agent**

```bash
haath agent -m "What should I focus on this hour?"
```

```http
POST http://127.0.0.1:28657/api/v1/agent/message
Content-Type: application/json

{"message":"…"}
```

You get `{"reply":"…"}`. Configure the model and **API key** under **dashboard → LLM Gateway** (OpenRouter by default, or enable **Waterfall** and set the gateway URL). The key is stored in **`~/.haath/haath.json`** as **`model.apiKey`** (never returned by the HTTP API). The agent runs actions only through the **`clrun`** tool (shell and ASMP remote-CLI).

Other commands: **`haath status`**, **`haath dashboard`**, **`haath --help`**.

**Developing from source** (from a repo checkout)

```bash
npm install && npm run build
haath init && haath start
```

---

## Diagrams

### Architecture at a glance

How the control plane, model gateway, FSM, and CLI broker connect:

```mermaid
flowchart TB
  subgraph Control["Agent Gateway"]
    API[HTTP API]
    CFG[Policies and config]
  end

  subgraph ModelPath["LLM path"]
    W[(Waterfall LLM gateway)]
    LLM[LLM]
  end

  subgraph Runtime["Workflow runtime"]
    FSM[["ASMP server: FSM / state frames"]]
  end

  subgraph Exec["Execution surface"]
    CLR[clrun]
    PTY[Local shell and TUIs]
    DCLI[Dynamic CLI per state]
  end

  Tools[External tools and APIs]

  API --> CFG
  CFG --> W
  W --> LLM
  LLM --> API
  API --> FSM
  FSM --> DCLI
  CLR --> DCLI
  CLR --> PTY
  PTY --> Tools
  FSM --> Tools
```

### Progressive disclosure vs a flat tool menu

Haath follows the ASMP idea: **only the current state** is fully expanded in context—not every capability at once.

```mermaid
flowchart LR
  subgraph Flat["Flat tool menu"]
    direction TB
    T1[Tool A]
    T2[Tool B]
    T3[Tool …]
    TN[Tool N]
  end

  subgraph State["State frame — current step only"]
    direction TB
    CUR[Current state plus hint]
    NEXT[Valid next_states]
    SKILL[Optional active_skill]
    STG[Stage tools and resources]
  end

  Flat -.->|high token load| X1[Agent guesses next step]
  State -->|minimal context| X2[Server constrains valid moves]
```

### Execution loop

One turn through sensing the frame, acting, and advancing the workflow:

```mermaid
sequenceDiagram
  participant G as Agent Gateway
  participant W as Waterfall
  participant L as LLM
  participant A as ASMP FSM
  participant C as clrun

  G->>A: GET frame / run state
  A-->>G: State frame — hint, next_states, tools
  G->>W: Completion request
  W-->>L: Routed, metered call
  L-->>G: Transition or tool choice
  G->>A: POST transition / invoke tool
  A-->>G: Updated frame
  G->>C: clrun ASMP CLI or shell step
  C-->>G: YAML output plus hints
```

### Trainable, modular workflows

The FSM can **change over time**; definitions can be **exported and merged** so knowledge stays portable.

```mermaid
flowchart TB
  S1((Gather context))
  S2((Act via CLI))
  S3((Verify))
  S1 --> S2 --> S3
  S3 --> MUT[Refine FSM: add, remove, or edit states]
  MUT --> S1
  S3 --> EXP[Export workflow]
  EXP --> PKG[Shareable FSM package]
  PKG --> MERGE[Merge into other agents or environments]
```

---

## How it fits together

| Layer | Role |
|--------|------|
| **LLM** | Chooses transitions and invocations allowed by the current state; reads compressed per-state context. |
| [**ASMP**](https://github.com/cybertheory/asmp) | Authoritative FSM: state frames, progressive disclosure, optional NDJSON streams, stage tools/resources, optional Open Agent Skill hooks. |
| [**clrun**](https://github.com/cybertheory/clrun) | PTY-backed commands, TUI navigation, structured YAML responses with hints—and dynamic **ASMP** remote-CLI mode to drive ASMP-backed flows interactively. |
| **Haath** | Orchestrates learning and mutation of the FSM, connects gateways and providers, and keeps operational and financial boundaries explicit. |

---

## Design principles

- **Token efficiency** — Only the **current state** (and its `next_states`, tools, resources, and optional **just-in-time** skill) is in play, not a flat menu of every capability. ASMP’s state frame model is built for minimal, deterministic context ([ASMP README](https://github.com/cybertheory/asmp/blob/main/README.md)).

- **CLI first** — External tools and system work surface as **commands and CLIs**. clrun gives persistent sessions, structured YAML (`output`, `hints`, `warnings`), and keystroke-level control for TUIs; it also speaks ASMP’s **dynamic remote CLI** so state transitions feel like a guided terminal ([clrun README](https://github.com/cybertheory/clrun/blob/main/README.md)).

- **Workflow modularity** — Workflows are **graphs of states**, not one giant prompt. They can be versioned, shipped pre-built, **exported**, and **merged** so teams reuse vetted paths and agents contribute deltas without monoliths.

- **Context and skill compression** — Per-state **hints** and optional **active_skill** links keep instructions **scoped to the step**. Skills load when the FSM says they should, not upfront for every task.

- **Extensibility** — New capabilities are added as **states, transitions, handlers, and CLIs**—standard HTTP/JSON on the ASMP side and composable clrun sessions locally—without rewriting the whole agent stack.

- **Turnkey, immediate utility** — Pre-shipped workflows (search, secrets, browser automation, gateway monitoring, etc.) give **day-one** behavior; the agent still **specializes** by evolving the FSM.

- **Financial awareness** — LLM traffic is routed through **[Waterfall](https://waterfall.finance)** as the **LLM gateway**: track usage, align spend with budgets, and keep API-style AI consumption visible to operators and finance ([Gateway](https://waterfall.finance/products/gateway), [platform overview](https://waterfall.finance)).

---

## Components

### The Agent Gateway

A **control plane** for connecting to and **configuring** the agent over an API: identities, policies, which workflows are active, and how the model is called. It is the place to **wire LLM configuration through Waterfall** so calls are **metered, attributed, and automatable** from a spend and operations perspective—not a silent line item on a vendor bill.

**Implementation in this repo:** the [`gateway/`](gateway/) app is a Next.js **dashboard + API**. It listens on port **28657** by default (OpenClaw’s gateway commonly uses **18789**, so the ports do not collide). Persistent settings are stored at **`~/.haath/haath.json`**. Run locally:

```bash
cd gateway && npm install && npm test && npm run dev
```

Tests use Vitest; set `HAATH_DATA_DIR` to a temp directory if you need to isolate the config file (the suite sets this automatically).

Then open `http://localhost:28657` for the UI.

**REST (configuration):** `GET` / `PUT` / `PATCH` [`/api/v1/config`](gateway/src/app/api/v1/config/route.ts); `GET` / `PATCH` [`/api/v1/config/agent`](gateway/src/app/api/v1/config/agent/route.ts) and [`/api/v1/config/waterfall`](gateway/src/app/api/v1/config/waterfall/route.ts); [`POST /api/v1/agent/message`](gateway/src/app/api/v1/agent/message/route.ts) (one-shot reply; OpenRouter / Waterfall from dashboard + env key; **clrun-only** tool for execution and ASMP stepping); [`/api/v1/meta`](gateway/src/app/api/v1/meta/route.ts) (ASMP base URL and API index); [`/api/v1/health`](gateway/src/app/api/v1/health/route.ts). Legacy **`GET` / `PUT` `/api/haath`** still matches the same [config schema](gateway/src/lib/haath-store.ts).

**ASMP on the same port:** the gateway mounts an [ASMP TypeScript SDK](https://github.com/cybertheory/asmp/tree/main/sdks/typescript) workflow at **`/asmp`** ([`gateway-asmp.ts`](gateway/src/lib/gateway-asmp.ts)) so agents can attach **clrun** in dynamic ASMP remote-CLI mode using that URL (e.g. `http://localhost:28657/asmp` or your public origin). See the [clrun](https://github.com/cybertheory/clrun) README for the exact invocation. The UI uses Tailwind and **shadcn-style** primitives under `gateway/src/components/ui/`.

### The FSM (via [ASMP](https://github.com/cybertheory/asmp))

The **workflow server** the agent uses to execute work. The FSM acts as a **structured agentic scratchpad**: each **state** holds the knowledge and affordances that matter for that step—**valid next actions**, optional tools/resources, and natural-language **hints** that bridge into the LLM.

- Actions are exposed in ways agents can drive reliably—including **CLI-shaped** flows via ASMP’s dynamic CLI and clrun’s ASMP integration.
- The agent can **dynamically modify** the FSM on the ASMP server as new requirements appear (new branches, states, or refinements), which is what makes Haath **trainable** in the structural sense—not only weight updates, but **workflow evolution**.
- The **standalone `asmp-server`** ships with a **circular preset** (`ENTRY` → `PLAN_CHANGE` → `APPLY_RESTART` → `VERIFY_RECONNECT` → `ENTRY`): each state includes hints, dynamic CLI options, and tools that explain how to edit **`~/.haath/asmp-server.json`**, **restart** the process so config reloads, and **reconnect** with **clrun** before looping home.
- **Pre-shipped workflows** (broader Haath story) can also encode domain skills: search, secrets, browser automation, **Waterfall / LLM gateway** observability, and more—so new deployments are useful before custom training.

### The CLI Broker ([clrun](https://github.com/cybertheory/clrun))

The **agentic CLI** the agent uses to **run commands**, survive interactive installers, and **attach to ASMP**. clrun provides **basic system operations** (shell, long-running processes, TUI automation) and a **single interaction model** (IDs, tail, key, input) whether the backend is a local PTY or an ASMP **state machine** exposing the CLI endpoint.

---

## Related projects

- [**cybertheory/asmp**](https://github.com/cybertheory/asmp) — Protocol, spec, Python and TypeScript SDKs, examples, and skills.
- [**cybertheory/clrun**](https://github.com/cybertheory/clrun) — Interactive CLI for agents; dynamic ASMP remote-CLI client.
- [**waterfall.finance**](https://waterfall.finance) — AI usage, spend tracking, and gateway products for payable, observable LLM access.

---

## License

To be set in this repository; upstream [asmp](https://github.com/cybertheory/asmp) and [clrun](https://github.com/cybertheory/clrun) use MIT.
