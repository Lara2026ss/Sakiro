<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/branding/generated/saniko-zulvako-banner.png" />
  <source media="(prefers-color-scheme: light)" srcset="assets/branding/generated/saniko-zulvako-banner.png" />
  <img src="assets/branding/generated/saniko-zulvako-banner.png" alt="Sakiro by Saniko — Modern Windows MCP Server" width="100%" />
</picture>

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/branding/generated/zulvako-logo-z-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/branding/generated/zulvako-logo-z-light.png" />
    <img src="assets/branding/generated/zulvako-logo-z-dark.png" alt="Sakiro Mark by Saniko" width="76" />
  </picture>
</p>

# Sakiro

**Modern Windows Model Context Protocol (MCP) Server by [Saniko](docs/BRAND_GUIDELINES.md)**

6 Core Domains · 145 Audited Actions · Chrome DevTools Pro CDP · Velo (.NET 10) · Compact Remote Mode · Streamable HTTP + OAuth 2.1 · SEP-1865 MCP App UI

[![Version](https://img.shields.io/badge/version-4.1.0-38BDF8?style=flat-square&labelColor=090B10)](CHANGELOG.md)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22.0.0-10B981?style=flat-square&labelColor=090B10)](package.json)
[![Actions](https://img.shields.io/badge/actions-145%20audited-A78BFA?style=flat-square&labelColor=090B10)](docs/TOOLS_REFERENCE.md)
[![License](https://img.shields.io/badge/license-MIT-F43F5E?style=flat-square&labelColor=090B10)](LICENSE)

[Quickstart](#quickstart) · [Domains](#6-modern-domains-145-audited-actions) · [Chrome DevTools Pro](#chrome-devtools-pro-browser) · [Architecture](ARCHITECTURE.md) · [Tools Reference](docs/TOOLS_REFERENCE.md) · [Remote Setup](docs/REMOTE_SETUP.md) · [Security](SECURITY.md)

</div>

---

## Why Sakiro v4.1?

Most MCP servers expose dozens of flat JSON schemas or rely on heavy browser dependencies. **Sakiro** (by **Saniko**) delivers a fast, minimal, LLM-optimized Windows automation platform powered by pure Node.js ESM, native Node 22+ WebSockets, and a headless .NET 10 engine:

- **6 clean, modern domains (`full` mode — local default):** `Workspace`, `Shell`, `Machine`, `Browser`, `Runner`, and `Guide` (**145 audited actions** with zero duplicates and 0 schema bloat).
- **Compact Remote Mode (`compact` mode — remote default):** Exposes just 4 tools (`Find`, `Run`, `Shell`, `Dispatch`) over Streamable HTTP + OAuth 2.1 — **53% smaller schema**.
- **Ultra-minimal opt-in (`cloudflare` mode):** `search` + `execute` (**81.8% smaller schema**).
- **Chrome DevTools Pro (`Browser`):** Zero Playwright/Puppeteer! Native Node 22+ WebSocket CDP with `console`, `network`, `perf` (Web Vitals), `a11y`, `storage`, `emulate`, `styles`, `wait_for`, `hover`, `scroll`, `press`, `reload`, `element_shot`, and one-shot `audit`.
- **SEP-1865 MCP App UI (`ui://sakiro/dashboard.html`):** Self-contained interactive dashboard with `Full (6)`, `Compact (4)`, and `DevTools (14)` tabs plus host theme syncing.
- **Loopback-Only Control Plane (`/ui`):** Modern remote dashboard displaying live metrics, token savings, OAuth 2.1 PIN pairing, client revocation, Velo/Stream controls, and searchable audit timeline.

---

## 6 Modern Domains (145 Audited Actions)

Verified via `node scripts/audit-actions.mjs` (`0` issues):

| Domain | Key Capabilities |
|---|---|
| **`Workspace`** | Velo (.NET 10 headless UIA+OCR desktop automation, burst steps, capture, record), smart file I/O (`file_read`, `file_write`, `file_patch`, `file_tree`, `file_search`), Office/PDF/CSV docs, and window control |
| **`Shell`** | Pre-warmed persistent PowerShell (~25-80 ms, UTF-8), shell-less `execFile`, background jobs (`bg`, `jobs`, `stop`), `pipeline`, `git`, `check`, and session management |
| **`Machine`** | Windows host vitals (`vitals`), processes (`procs`, `kill`), clipboard (`clip_get`, `clip_set`), safe `env`, `security`, `audit`, DPAPI vault, and services |
| **`Browser`** | **Chrome DevTools Pro** CDP (`launch`, `open`, `dom`, `click`, `fill`, `eval`, `shot`, `element_shot`, `console`, `network`, `perf`, `a11y`, `storage`, `emulate`, `hover`, `scroll`, `press`, `wait_for`, `styles`, `reload`, `audit`), SSRF-safe `fetch`, `probe`, DNS & hosts |
| **`Runner`** | Hardened `node:vm` JS orchestrator (`run`, `batch`, `find`, `inspect`, `macro`) with `deliverInVm` realm isolation, `parallel`, `mapLimit`, `retry`, `state`, and `sakiro.*` / `browser.*` / `velo.*` facades |
| **`Guide`** | Live domain catalog (`overview`, `domains`, `actions`, `find`, `inspect`), executable `recipes`, `doctor` diagnostics, hot-reloadable ESM `plugins`, and Flight Recorder `traces` |

> **Silent compatibility:** Legacy domain/action aliases are resolved internally without cluttering LLM tool schemas.

---

## Chrome DevTools Pro (`Browser`)

Built on native Node.js 22+ `fetch` + `WebSocket` (strictly loopback-only `127.0.0.1` with automatic redaction):

- **Diagnostics:** `console`, `network`, `perf` (TTFB/FP/FCP/LCP/DCL/Load + JSHeap/Layout), `a11y` (Accessibility Tree + audit), `styles`, `storage`.
- **One-Shot Audit:** `Browser(action="audit")` returns Web Vitals, Performance, A11y issues, Console errors, Network failures, and SEO metadata in one call.
- **Automation & Emulation:** `emulate` (`desktop`, `laptop`, `4k`, `tablet`, `mobile`, `iphone`, `pixel`, touch, `dark`/`light`), `hover`, `scroll`, `press`, `wait_for`, `reload` (`ignore_cache`), `element_shot`.

```js
// Inside Runner.run({ compact: true, code })
await browser.launch({ browser: "chrome" });
await browser.open("https://example.com");
await browser.emulate("iphone");
return await browser.audit();
```

---

## Quickstart

### Prerequisites

- **Windows 10 / 11** (full Velo UIA/OCR/HUD support)
- **Node.js `>= 22.0.0`** (ESM; native `WebSocket` & `fetch`)
- **.NET 10 SDK** *(optional — only needed to rebuild `services/velo-service`)*
- **Chrome or Edge** *(optional — for `Browser` DevTools Pro CDP)*

### Install & Configure

```bash
git clone https://github.com/Lara2026ss/Sakiro.git
cd Sakiro
npm install

# Configure local MCP clients (supports --dry-run)
node bin/sakiro.mjs init --clients antigravity,claude,cursor,windsurf,vscode --mode full --profile personal

# Verify health & contracts
npm run doctor
npm run smoke
```

### Start Remote Mode (Streamable HTTP + OAuth 2.1)

```bash
# Preflight checks (port, tunnel binary, OAuth vault)
npm run remote:check

# Start remote gateway in compact 4-tool mode
npm run remote
```

Open the local-only dashboard at `http://127.0.0.1:8765/ui` on your PC to view your tunnel URL, pairing PIN, active sessions, compacted tools, and audit timeline. See [`docs/REMOTE_SETUP.md`](docs/REMOTE_SETUP.md) for details.

---

## Tool Modes & Environment Variables

| Variable | Default | Description |
|---|---|---|
| `SAKIRO_TOOL_MODE` | `full` *(local)* | Local MCP surface: `full` (6 domains), `compact` (4 tools), or `cloudflare` (2 tools) |
| `SAKIRO_REMOTE_TOOL_MODE` | `compact` *(remote)* | Remote MCP surface: `compact` (`Find`, `Run`, `Shell`, `Dispatch`), `cloudflare`, or `full` |
| `SAKIRO_SECURITY_PROFILE` | `personal` | Local guard profile: `personal` or `strict` |
| `SAKIRO_REMOTE_POLICY` | `balanced` | Remote OAuth policy: `readonly`, `balanced`, or `full` |
| `SAKIRO_REMOTE_PORT` | `8765` | Loopback port for Streamable HTTP gateway & `/ui` dashboard |
| `SAKIRO_NO_SHELL_PREWARM` | `0` | Set to `1` to disable background PowerShell pre-warming |

See [`docs/TOOLS_REFERENCE.md`](docs/TOOLS_REFERENCE.md) for the complete reference.

---

## Verification

```bash
node studio/scripts/check-syntax.mjs
node scripts/audit-actions.mjs
npm run smoke
npm test
```

---

## Documentation Map

- [`ARCHITECTURE.md`](ARCHITECTURE.md) — System topology, 6 domains, Chrome DevTools Pro, MCP App UI & security boundaries
- [`docs/TOOLS_REFERENCE.md`](docs/TOOLS_REFERENCE.md) — Tool modes, actions, `Runner` facades, CLI commands & env vars
- [`docs/REMOTE_SETUP.md`](docs/REMOTE_SETUP.md) — Streamable HTTP, OAuth 2.1 PKCE, tunnels, pairing PIN & policies
- [`SECURITY.md`](SECURITY.md) — Threat model, shell/path/ZIP guards, Origin `403` defense & reporting
- [`AGENTS.md`](AGENTS.md) — Concise engineering rules for coding agents
- [`CHANGELOG.md`](CHANGELOG.md) — Release history
