# Sakiro v4.1 Architecture (by Saniko)

Sakiro is a high-speed Windows Model Context Protocol (MCP) server unifying Node.js ESM, a headless .NET 10 desktop engine (**Velo**), a zero-dependency **Chrome DevTools Pro** CDP bridge, **Streamable HTTP + OAuth 2.1**, and a **SEP-1865 MCP App UI** dashboard.

---

## System Topology

```mermaid
flowchart TB
  subgraph Clients["MCP Clients"]
    AG["Antigravity / Claude / Cursor / VS Code (STDIO, full 6-domain mode)"]
    GA["Remote Clients / Gemini App (Streamable HTTP + OAuth 2.1, compact 4-tool mode)"]
  end

  subgraph Core["Sakiro Node.js ESM Kernel (v4.1.0)"]
    SRV["server.mjs (MCP Server + ui://sakiro/dashboard.html)"]
    RGW["src/remote/remote-gateway.mjs (OAuth 2.1 + Loopback /ui)"]
    KRN["PlusKernel + 6 Domains (145 audited actions) + JobManager + SessionStore"]
    CM["Runner Code Mode (node:vm deliverInVm + sakiro.* facades)"]
    GRD["guards.mjs (personal/strict) + remote-policy.mjs"]
  end

  subgraph Runtimes["Local Loopback Engines (127.0.0.1)"]
    VL["Velo (.NET 10: UIA, Windows.Media.Ocr, Burst Steps, HUD)"]
    CDP["Chrome / Edge DevTools Pro CDP (zero Playwright/Puppeteer)"]
    SH["Pre-Warmed PowerShell Pool + execFile"]
  end

  AG --> SRV
  GA --> RGW --> SRV
  SRV --> KRN
  KRN --> CM
  KRN --> GRD
  KRN --> VL
  KRN --> CDP
  KRN --> SH
```

---

## Core Subsystems

### 1. 6 Modern Domains (145 Audited Actions)
- **`Workspace`** — Velo desktop automation (`velo_run`, `velo_see`, `velo_act`, `velo_record`, `velo_service`), smart file I/O (`file_read`, `file_write`, `file_patch`, `file_tree`, `file_search`), Office/PDF/CSV docs, and window control.
- **`Shell`** — Pre-warmed PowerShell (~25-80ms, UTF-8), shell-less `execFile`, background jobs (`bg`, `jobs`, `stop`), `pipeline`, `git`, `check`, and session management.
- **`Machine`** — Windows vitals (`vitals`), processes (`procs`, `kill`), clipboard (`clip_get`, `clip_set`), `env`, `security`, `audit`, DPAPI vault, and services.
- **`Browser`** — Chrome DevTools Pro CDP automation (`launch`, `open`, `dom`, `click`, `fill`, `eval`, `shot`, `element_shot`, `console`, `network`, `perf`, `a11y`, `storage`, `emulate`, `hover`, `scroll`, `press`, `wait_for`, `styles`, `reload`, `audit`), SSRF-safe `fetch`, `probe`, DNS, and hosts.
- **`Runner`** — Hardened `node:vm` JS orchestrator (`run`, `batch`, `find`, `inspect`, `macro`) with `deliverInVm` realm isolation, bounded output shaping, and `sakiro.*` / `browser.*` / `velo.*` facades.
- **`Guide`** — Live catalog (`overview`, `domains`, `actions`, `find`, `inspect`, `doctor`, `recipes`, `plugins`, `traces`).

### 2. Tool Modes
- **`full` (6 tools, local default):** `Workspace`, `Shell`, `Machine`, `Browser`, `Runner`, `Guide`.
- **`compact` (4 tools, remote default):** `Find`, `Run`, `Shell`, `Dispatch` (**53% smaller schema** vs `full`).
- **`cloudflare` (2 tools, opt-in):** `search`, `execute` (**81.8% smaller schema** vs `full`).

### 3. Chrome DevTools Pro (`src/plus/cdp/`)
- Native Node.js 22+ `fetch` + global `WebSocket` (zero Playwright/Puppeteer overhead).
- Streaming `onEvent` listener in `transport.mjs` powering live `console` and `network` captures.
- One-shot `audit` combining Web Vitals (`TTFB`, `FP`, `FCP`, `LCP`, `DCL`, `Load`), `Performance.getMetrics`, Accessibility Tree audit, console errors, network failures, and SEO metadata.

### 4. MCP App UI & Remote Control Dashboard
- **SEP-1865 MCP App (`ui://sakiro/dashboard.html`)**: Self-contained HTML resource (`text/html;profile=mcp-app`) with `Full (6)`, `Compact (4)`, and `DevTools (14)` tabs and live host theme variable sync.
- **Local Control Plane (`/ui` & `/admin/*`)**: Bound strictly to `127.0.0.1`, protected by admin token & Origin checks, rejecting tunnel/proxy forwarding headers with HTTP `403`.
