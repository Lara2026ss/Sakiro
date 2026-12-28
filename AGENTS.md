# Sakiro MCP — AGENTS.md

Multi-runtime local & remote MCP server (Node.js ESM + .NET 10 Windows Velo Engine + Chrome CDP).

## 1. Architecture & Where Things Live
- `server.mjs` — MCP entry point (STDIO + Streamable HTTP).
- `src/plus/` — Core kernel (`plus-kernel.mjs`), `domain-specs.mjs` (6 clean Mega-Domains: `Workspace`, `Terminal`, `System`, `Web`, `Code`, `Guide`), `kernel/tool-schemas.mjs`, `code-mode/` (`vm-runner.mjs`, `output-shaping.mjs`, `facades-part1.mjs`, `facades-part2.mjs`), `velo/` (Velo client, engine, actions).
- `src/remote/` — Streamable HTTP gateway, OAuth 2.1 (`oauth-store.mjs`, `oauth-router.mjs`), `remote-policy.mjs`, `agent-registry.mjs`.
- `host/src/` — Host execution engine, `security/guards.mjs`, `security/redactor.mjs`, shell/files/docs/system/network domains.
- `services/velo-service/` — Headless `.NET 10` Windows actions engine (`SakiroVelo.exe`, published `--self-contained true -r win-x64`, `v3.0.0`).
- `skills/` — Focused repository skills (no U+2014 `—` or U+2013 `–` dashes; validated by `validate-skills.mjs`).

## 2. Verification Commands (Run Before Closing)
- Syntax & hygiene: `node studio/scripts/check-syntax.mjs`
- Action catalog audit: `node scripts/audit-actions.mjs`
- Skill validation: `node scripts/validate-skills.mjs --include-global`
- Full test suite (must pass 100% WITHOUT `--test-force-exit`): `npm test`

## 3. Domain & Mode Routing
- Default tool mode is `cloudflare` (2 tools: `search`, `execute`); keep `compact` (4 tools) and `full` (6 domains) working.
- Use `compact: true` in `execute` for concise responses (`4,000` char cap, stripped wrapper boilerplate).
- Desktop automation uses `velo.*` (alias `desktop.*`): `velo.understand()`, `velo.fastDiff()`, `velo.run(steps)`, `velo.actAndWait()`, `velo.clickAndVerify()`, `velo.live.*`.

## 4. Non-Negotiable Safety Rules
- Zero secrets, OAuth tokens, compiled binaries (`.exe`/`.dll`/`.pdb`), or hardcoded local user paths (`C:\Users\...`) in tracked files or Git.
- Never weaken `guards.mjs`, `deliverInVm` realm isolation, `Origin 403` checks, or `loopback-only` (`127.0.0.1`) bindings.
- Never kill the active remote gateway/tunnel process during tests (always use ephemeral `port: 0` on `127.0.0.1` + teardown in `finally` + `.unref?.()` on timers).
- Never run `git push --force` and never touch sibling protected folders outside this repo.
