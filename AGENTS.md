# Sakiro MCP — AGENTS.md

Multi-runtime local & remote Windows MCP server (Node.js ESM + .NET 10 Velo Engine + Chrome DevTools Pro CDP + SEP-1865 MCP App UI).

## 1. Architecture & Where Things Live
- `server.mjs` — MCP entry point (STDIO + Streamable HTTP + `ui://sakiro/dashboard.html`).
- `src/plus/` — Core kernel (`plus-kernel.mjs`), `domain-specs.mjs` (6 domains: `Workspace`, `Shell`, `Machine`, `Browser`, `Runner`, `Guide`), `kernel/tool-schemas.mjs`, `kernel/executor.mjs`, `simple-actions.mjs`, `mcp-app-ui.mjs`, `code-mode/`, `cdp/` (`transport.mjs`, `actions.mjs`, `devtools.mjs`), `velo/`.
- `src/remote/` — Streamable HTTP gateway, OAuth 2.1 (`oauth-store.mjs`, `oauth-router.mjs`), `remote-policy.mjs`, `agent-registry.mjs`, `local-dashboard.mjs`.
- `host/src/` — Host execution engine, `security/guards.mjs`, `security/redactor.mjs`, shell/files/docs/system/network domains.
- `services/velo-service/` — Headless `.NET 10` Windows actions engine (`SakiroVelo.exe`, `--self-contained true -r win-x64`).
- `skills/` — Focused repository skills (no U+2014 or U+2013 dashes; validated by `validate-skills.mjs`).

## 2. Verification Commands
- Syntax & hygiene: `node studio/scripts/check-syntax.mjs`
- Action catalog audit: `node scripts/audit-actions.mjs`
- Smoke check: `node server.mjs --smoke-check`
- Full test suite: `npm test`

## 3. Domain & Mode Routing
- Local default tool mode: `full` (6 tools: `Workspace`, `Shell`, `Machine`, `Browser`, `Runner`, `Guide`).
- Remote default tool mode: `compact` (4 tools: `Find`, `Run`, `Shell`, `Dispatch`).
- Ultra-minimal opt-in mode: `cloudflare` (2 tools: `search`, `execute`).
- `Browser` includes 14 Chrome DevTools Pro actions (`console`, `network`, `perf`, `a11y`, `storage`, `emulate`, `hover`, `scroll`, `press`, `wait_for`, `styles`, `reload`, `element_shot`, `audit`).

## 4. Non-Negotiable Safety Rules
- Zero secrets, OAuth tokens, personal URLs/accounts, compiled binaries (`.exe`/`.dll`/`.pdb`), or hardcoded local user paths in tracked files or Git.
- Never weaken `guards.mjs`, `deliverInVm` realm isolation, `Origin 403` checks, or loopback-only (`127.0.0.1`) bindings.
- Never force-push or modify sibling folders outside this repository.
