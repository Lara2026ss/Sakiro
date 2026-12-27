# Sakiro MCP — AGENTS.md

Multi-runtime local & remote MCP server (Node.js ESM + .NET 10 Windows ShunX + Blender 5.x Python + Remotion 4 + Roblox Studio).

## 1. Architecture & Where Things Live
- `server.mjs` — MCP entry point (STDIO + Streamable HTTP).
- `src/plus/` — Core kernel (`plus-kernel.mjs`), `domain-specs.mjs`, `kernel/tool-schemas.mjs`, `code-mode/` (`vm-runner.mjs`, `output-shaping.mjs`, `facades-part1.mjs`, `facades-part2.mjs`), `pulse-x/` (ShunX client), `video-director.mjs`, `video-styles.mjs`.
- `src/remote/` — Streamable HTTP gateway, OAuth 2.1 (`oauth-store.mjs`, `oauth-router.mjs`), `remote-policy.mjs`, `agent-registry.mjs`.
- `host/src/` — Host execution engine, `security/guards.mjs`, `security/redactor.mjs`, shell/files/docs domains.
- `studio/` — Blender 5.x engine (`scripts/blender_engine/`), Roblox Studio bridge (`src/bridge/`, `plugin/ZulvakoRobloxBridge.lua`), Remotion 4 (`scripts/motionweb/`), MusicStudio (`scripts/musicstudio/engine.py`).
- `services/shunx-service/` — Headless `.NET 10` Windows actions engine (`SakiroShunX.exe`, published `--self-contained true -r win-x64`).
- `skills/` — Focused repository skills (no U+2014 `—` or U+2013 `–` dashes; validated by `validate-skills.mjs`).

## 2. Verification Commands (Run Before Closing)
- Syntax & hygiene: `node studio/scripts/check-syntax.mjs`
- Action catalog audit: `node scripts/audit-actions.mjs`
- Skill validation: `node scripts/validate-skills.mjs --include-global`
- Remotion TypeScript: `npx tsc --noEmit` (in `studio/scripts/motionweb`)
- Full test suite (must pass 100% WITHOUT `--test-force-exit`): `npm test`

## 3. Domain & Mode Routing
- Default tool mode is `cloudflare` (2 tools: `search`, `execute`, `>= 90%` token reduction); keep `compact` (4 tools) and `full` (9 domains) working.
- Use `compact: true` in `execute` for concise responses (`4,000` char cap, stripped wrapper boilerplate).
- Blender workflows are **Python-first** (`blender.py` / `blender.run` / `blender.verify` + `BlenderEngine`); avoid adding one-shot preset crutches.

## 4. Non-Negotiable Safety Rules
- Zero secrets, OAuth tokens, compiled binaries (`.exe`/`.dll`/`.pdb`), or hardcoded local user paths (`C:\Users\...`) in tracked files or Git.
- Never weaken `guards.mjs`, `deliverInVm` realm isolation, `Origin 403` checks, or `loopback-only` (`127.0.0.1`) bindings.
- Never kill the active remote gateway/tunnel process during tests (always use ephemeral `port: 0` on `127.0.0.1` + teardown in `finally` + `.unref?.()` on timers).
- Never run `git push --force` and never touch sibling protected folders outside this repo.
