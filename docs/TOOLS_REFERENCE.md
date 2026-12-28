# Sakiro v4.1 — Tools, CLI & Environment Reference

Grounded in **Sakiro** (by Saniko) `v4.1.0` (`src/plus/domain-specs.mjs`, `src/plus/simple-actions.mjs`, `src/plus/cdp/devtools.mjs`, `scripts/audit-actions.mjs`).

---

## 1. Tool Modes

| Mode | Exposed MCP Tools | Default Context | Schema Size vs `full` |
|---|---|---|---|
| `full` | **6 tools:** `Workspace`, `Shell`, `Machine`, `Browser`, `Runner`, `Guide` | Local STDIO (Antigravity) | 100% (`4,347` chars) |
| `compact` | **4 tools:** `Find`, `Run`, `Shell`, `Dispatch` | Remote Streamable HTTP (`/mcp`) | **-53%** (`2,044` chars) |
| `cloudflare` | **2 tools:** `search`, `execute` | Opt-in ultra-minimal | **-81.8%** (`793` chars) |

---

## 2. The 6 Modern Domains (145 Audited Actions)

Verified via `node scripts/audit-actions.mjs` (`0` issues):

1. **`Workspace`** — Velo (.NET 10 headless) desktop perception & bursts (`velo_run`, `velo_see`, `velo_act`, `velo_record`, `velo_service`), smart file I/O (`file_read`, `file_write`, `file_patch`, `file_tree`, `file_search`), host `Files`, `Documents` (Word/Excel/PDF/CSV), and `WindowControl`.
2. **`Shell`** — Pre-warmed PowerShell (`exec`), background jobs (`bg`, `jobs`, `stop`), `pipeline`, `git`, `check`, persistent `sessions` / `close_session`, plus host `Shell` and `Dev`.
3. **`Machine`** — Live Windows `vitals`, `procs`, `kill`, `clip_get`, `clip_set`, safe `env`, `security`, `audit`, plus host `System`, `Security`, and `Services`.
4. **`Browser`** — Chrome/Edge DevTools Pro CDP (`status`, `launch`, `tabs`, `open`, `dom`, `click`, `fill`, `eval`, `shot`, `close_tab`, `stop` + 14 DevTools actions below), SSRF-safe `fetch`, fast TCP/HTTP `probe`, plus host `Network` and `Hosts`.
5. **`Runner`** — Sandboxed `node:vm` JS orchestrator: `run`, `batch`, `find`, `inspect`, `macro`.
6. **`Guide`** — Live catalog & diagnostics: `overview`, `domains`, `actions`, `find`, `inspect`, `doctor`, `recipes`, `plugins`, `traces`.

---

## 3. Chrome DevTools Pro Actions (`Browser`)

Zero Playwright/Puppeteer — powered by native Node.js 22+ `fetch` + `WebSocket` (strictly loopback-only):

| Action | Purpose |
|---|---|
| `console` | Capture logs, warnings, uncaught exceptions & browser errors (`level`, `reload`, `duration_ms`) |
| `network` | Monitor HTTP requests, status codes, MIME, bytes, timings & failures (`filter`, `only_errors`, `reload`) |
| `perf` | Web Vitals (`TTFB`, `FP`, `FCP`, `LCP`, `DCL`, `Load`), `JSHeap`, `Nodes`, `LayoutCount` |
| `a11y` | Full Accessibility Tree + quick audit (alt text, labels, names, `lang`, heading skips) |
| `storage` | Inspect/set/remove/clear `localStorage`, `sessionStorage` & cookie metadata (redacted) |
| `emulate` | Viewport/UA/touch/color-scheme presets (`desktop`, `laptop`, `4k`, `tablet`, `mobile`, `iphone`, `pixel`, `reset`) |
| `hover` | Hover over DOM element (including Shadow DOM) by CSS selector or text |
| `scroll` | Scroll page (`top`, `bottom`, `up`, `down`, `amount`) or scroll selector into view |
| `press` | Dispatch keyboard keys & shortcuts (`Enter`, `Escape`, `Tab`, `Control+a`, etc.) |
| `wait_for` | Poll until a CSS selector (incl. Shadow DOM), text, or JS expression matches |
| `styles` | Inspect computed CSS styles, classes & bounding rect for any selector |
| `reload` | Reload tab with optional `ignore_cache: true` hard refresh |
| `element_shot` | Capture cropped PNG screenshot of a visible CSS selector |
| `audit` | One-shot report: `perf` + `a11y` + `console` errors + `network` failures + SEO metadata |

---

## 4. `Runner` (`execute` / `Run`) Facades

Inside `Runner.run({ code, compact: true })`:
- `sakiro.<Domain>.<action>(args)` — Call any of the 6 domains
- `velo.*` / `desktop.*` — Velo UIA+OCR desktop automation
- `sh(cmd)`, `sh.exec(bin, args)`, `sh.git(op, args)`, `sh.bg(cmd)`
- `files.*`, `docs.*`, `workspace.*`
- `browser.*` (includes all 14 DevTools methods: `console`, `network`, `perf`, `a11y`, `storage`, `emulate`, `hover`, `scroll`, `press`, `waitFor`, `styles`, `reload`, `elementShot`, `audit`)
- `web.*`, `sys.*`, `debug.*`, `state.*`, `jobs.*`, `snippets.*`, `plugins.*`
- `parallel()`, `mapLimit()`, `batch()`, `retry()`, `sleep()`

---

## 5. CLI Subcommands (`bin/sakiro.mjs`)

| Command | Usage |
|---|---|
| `sakiro remote` | `[--check-only] [--local-only] [--tunnel auto\|tailscale\|cloudflared\|ngrok\|none] [--port <N\|auto>] [--policy readonly\|balanced\|full] [--tool-mode compact\|cloudflare\|full] [--new-pin] [--no-interactive] [--json]` |
| `sakiro init` | `--clients antigravity,claude,cursor,windsurf,vscode --mode full --profile personal [--dry-run]` |
| `sakiro status` | `[--json]` — Server, remote gateway, and Velo status |
| `sakiro doctor` | `[--fix]` — Environment and runtime diagnostics |
| `sakiro logs` | `[--lines <N>]` — Tail rotating `%LOCALAPPDATA%\SakiroHost\logs\remote.log` |
| `sakiro audit` | Run `scripts/audit-actions.mjs` |
| `sakiro bench` | Run performance & token benchmarks |

---

## 6. Key Environment Variables

`SAKIRO_*` is primary (`ZULVAKO_*` accepted as fallback):

| Variable | Default | Purpose |
|---|---|---|
| `SAKIRO_TOOL_MODE` | `full` *(local)* | Local MCP surface: `full`, `compact`, `cloudflare` |
| `SAKIRO_REMOTE_TOOL_MODE` | `compact` *(remote)* | Remote MCP surface: `compact`, `cloudflare`, `full` |
| `SAKIRO_SECURITY_PROFILE` | `personal` | Security guard profile: `personal` or `strict` |
| `SAKIRO_REMOTE_POLICY` | `balanced` | Remote gateway policy: `readonly`, `balanced`, `full` |
| `SAKIRO_REMOTE_PORT` | `8765` | Loopback port for Streamable HTTP gateway & `/ui` |
| `SAKIRO_NO_SHELL_PREWARM` | `0` | Set to `1` to skip PowerShell pre-warming |
| `SAKIRO_PLUGINS_DIR` | *(user home)* | Directory scanned for hot-reloadable ESM plugins |
| `SAKIRO_SNIPPETS_DIR` | *(user home)* | Directory storing reusable macros/snippets |
