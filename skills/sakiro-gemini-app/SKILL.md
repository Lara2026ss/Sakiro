---
name: sakiro-gemini-app
description: "Remote companion guide for operating Sakiro MCP v4.2.0 (by Saniko) from Gemini App (iPhone and Web) via Streamable HTTP + OAuth 2.1. Uses the exact 6 unified domains (Workspace, Shell, Machine, Browser, Runner, Guide; 158 actions) matching local Antigravity, with optional compact (Find, Run, Shell, Dispatch) and cloudflare (search, execute) modes. Use when operating Sakiro remotely from Gemini App or mobile/web clients."
---

# Sakiro MCP - Remote Companion Guide (Gemini App, v4.2.0)

Operate **Sakiro** (by **Saniko**) on Windows over Streamable HTTP + OAuth 2.1 using the exact same **6 unified domains (158 actions)** as local MCP.

**Anti-hallucination rule:** Never call legacy or removed tool/domain names (`Terminal`, `System`, `Web`, `Code`, `Blender`, `Video`, `RobloxStudio`, `Plus`, `Search`, `Pulse X`, or `pulse()`). When unsure of an action or parameter, verify against the live catalog using `Guide.find`, `Guide.actions`, `Guide.inspect`, or `Guide.capabilities`.

## 1. Tool Modes (`tools/list`)

Check which mode your active session exposes:

- **`full` (default in local AND remote):** 6 domains, 158 audited actions: `Workspace`, `Shell`, `Machine`, `Browser`, `Runner`, `Guide`.
- **`compact` (optional):** 4 tools: `Find`, `Run`, `Shell`, `Dispatch`.
- **`cloudflare` (optional):** 2 tools: `search`, `execute`.

All remote calls are tracked in real time (`toolUsage`: calls, errors, avgMs, lastAction, topActions) on the local `/ui` dashboard.

## 2. The 6 Unified Domains (158 Actions)

| Domain | Actions | Key Capabilities & Actions |
| :--- | :---: | :--- |
| **`Workspace`** | 40 | Velo (.NET 10 headless UIA+OCR desktop engine: `velo_run`, `velo_see`, `velo_act`, `velo_record`, `velo_service`), smart file I/O (`file_read`, `file_write`, `file_patch`, `file_tree`, `file_search`, `file_batch_read`, `file_outline`, `workspace_brief`), Office/PDF/CSV docs, and window control. |
| **`Shell`** | 26 | Pre-warmed PowerShell (~25-80 ms, UTF-8), shell-less `execFile`, background jobs & Git/Dev: `exec`, `bg`, `jobs`, `stop`, `pipeline`, `git`, `git_summary`, `check`, `sessions`, `close_session`, `ports`, `which`. |
| **`Machine`** | 38 | Windows telemetry (`vitals`, `snapshot`, `disks`), processes (`procs`, `kill`), services (`service_status`), clipboard (`clip_get`, `clip_set`), safe `env`, DPAPI vault, policy (`security`), and SHA-256 `audit`. |
| **`Browser`** | 37 | Zero-dependency Chrome/Edge DevTools Pro CDP: DOM/Shadow DOM (`status`, `health`, `launch`, `open`, `tabs`, `dom`, `click`, `fill`, `hover`, `scroll`, `press`, `wait_for`, `eval`, `reload`, `close_tab`, `stop`), DevTools (`console`, `network`, `perf`, `a11y`, `storage`, `emulate`, `styles`), captures (`shot`, `element_shot`), one-shot `audit`, and SSRF-safe HTTP/DNS (`fetch`, `probe`, `dns_resolve`, `hosts`). |
| **`Runner`** | 7 | Hardened `node:vm` JS orchestrator (Code Mode): `run`, `batch`, `find`, `inspect`, `macro` (`save`/`run`/`list`), `benchmark`, `workflow` (`workspace_health`, `full_audit`, `browser_audit`). |
| **`Guide`** | 10 | Live catalog & health: `overview`, `domains`, `actions`, `find`, `inspect`, `capabilities`, `doctor` (supports `{ fix: true }`), `recipes`, `plugins` (`scaffold`/`reload`/`list`), `traces` (Flight Recorder). |

## 3. Code Mode Facades (`Runner.run` / `Run` / `execute`)

For 5-20 step workflows, chain everything in one call with **`Runner.run({ code, compact: true })`**:

- **Core routing:** `sakiro.<Domain>.<action>(args)`
- **Velo / Desktop:** `velo` / `desktop` (`understand`, `fastDiff`, `see`, `ocr`, `captureScreen`, `hud`, `mouse`, `keys`, `window`, `run`, `actAndWait`)
- **Shell & Git:** `sh(cmd, { cwd?, tail?, grep?, shell?: "auto" | "cold" })`, `sh.exec(bin, args)`, `sh.git(op, args)`, `sh.bg(cmd)`, `sh.pipeline(...)`
- **Files & Docs:** `files.{readLines, patch, multiPatch, outline, grep, tree, applyAndCheck}`, `docs.{wordRead, wordCreate, pdfRead, pdfCreate, excelRead, excelWrite, csv}`
- **Browser DevTools Pro:** `browser.{status, launch, targets, open, dom, click, fill, eval, screenshot, closeTab, stop, console, network, perf, a11y, storage, emulate, hover, scroll, press, waitFor, styles, reload, elementShot, audit}` and `web.{fetch, dnsResolve}`
- **Machine & Diagnostics:** `sys.{telemetry, processes, services, clipboard, env, lastErrors}` and `debug.{diagnostics, trace}`
- **Orchestration & State:** `parallel(tasks)`, `mapLimit(items, n, fn)`, `batch(calls)`, `retry`, `sleep`, `state.{get, set, keys}`, `jobs`, `snippets`, `plugins`

## 4. Remote Best Practices

1. **Discover first:** run `Guide.find` / `Guide.actions` / `Guide.capabilities` before calling unfamiliar actions.
2. **Zero-pixel perception fallback:** when image blocks are unavailable on mobile/web clients, use `velo.understand({ scope: "foreground", include_ocr: true })` and `velo.fastDiff()` instead of relying on base64 screenshots.
3. **One-shot diagnostics:** use `Workspace.workspace_brief`, `Shell.git_summary`, `Machine.snapshot`, `Browser.audit`, and `Runner.workflow({ name: "workspace_health" })` to orient in a single round trip.
4. **Browser safety:** use `launch` -> `open` -> `dom` -> actions (`click`/`fill`/`wait_for`), re-read `dom` after navigation, and never touch the user's personal tabs.

## 5. Security & Guardrails

- Respect the active `balanced` remote policy. Stop and ask for confirmation on `REMOTE_POLICY_BLOCKED`, `requires_user_confirmation`, or `503 remote_paused`.
- Never attempt to access loopback-only `/ui` or `/admin/*` endpoints remotely.
- Ask explicit user confirmation before destructive commands (`format`, `diskpart`, `git reset --hard`, `git push --force`, bulk deletes).
- Never expose tokens, `Bearer` headers, DPAPI secrets, or credentials.
- Verify `ok`, exit codes, and `error` fields before reporting success.
- Dashboard MCP App UI resource: `ui://sakiro/dashboard.html`.
