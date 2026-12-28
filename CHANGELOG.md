# Changelog

All notable changes to **Sakiro** (by **Saniko**) are documented in this file.

## [4.1.0] - 2026-12-27

### Added
- **Chrome DevTools Pro (`Browser` domain):** New zero-dependency CDP module (`src/plus/cdp/devtools.mjs`) adding 14 DevTools actions using native Node.js 22+ WebSockets: `console`, `network`, `perf` (Web Vitals), `a11y`, `storage`, `emulate`, `hover`, `scroll`, `press`, `wait_for`, `styles`, `reload`, `element_shot`, and one-shot `audit`.
- **Streaming CDP Events:** Added `onEvent(method, handler)` listener support to `src/plus/cdp/transport.mjs`.
- **Runner `browser.*` DevTools Facades:** Exposed all 14 DevTools methods in `src/plus/code-mode/facades-part2.mjs` and fixed routing in `src/plus/code-mode/vm-runner.mjs` to target `Browser`.
- **MCP App UI `DevTools (14)` Tab:** Upgraded `ui://sakiro/dashboard.html` (`src/plus/mcp-app-ui.mjs`) with 14 individual DevTools cards alongside `Full (6)` and `Compact (4)`.
- **Dashboard Badge:** Added `devtools: CDP Pro` indicator in `src/remote/local-dashboard.mjs`.

## [4.0.0] - 2026-12-27

### Changed
- **Complete Domain Redesign (6 Modern Domains, 131→145 Audited Actions):** Kept `Workspace` and `Guide`; renamed and rebuilt `Terminal` → `Shell`, `System` → `Machine`, `Web` → `Browser`, and `Code` → `Runner` with streamlined composite actions (`file_read`, `file_write`, `file_patch`, `file_tree`, `file_search`, `exec`, `bg`, `jobs`, `stop`, `pipeline`, `git`, `check`, `vitals`, `procs`, `kill`, `clip_get`, `clip_set`, `env`, `security`, `audit`, `fetch`, `probe`, etc.).
- **Tool Mode Defaults:** Local STDIO defaults to `full` (6 domains); Remote Streamable HTTP defaults to `compact` (4 tools: `Find`, `Run`, `Shell`, `Dispatch`, **53% smaller schema**); `cloudflare` (2 tools) remains opt-in.
- **Silent Legacy Compatibility:** Internal alias maps in `src/plus/domain-specs.mjs` and `src/plus/kernel/executor.mjs` keep legacy domain/action callers working without bloating LLM schemas.
- **Remote Dashboard Overhaul:** Rebuilt `src/remote/local-dashboard.mjs` with live metrics, Compact/Full interactive tool tabs, token reduction stats, OAuth 2.1 PIN pairing, client revocation, Velo/Stream controls, and filterable audit log.
- **SEP-1865 MCP App UI:** Added self-contained `ui://sakiro/dashboard.html` (`text/html;profile=mcp-app`) served by `server.mjs`.
- **Repository & Documentation:** Updated package metadata, `README.md`, `ARCHITECTURE.md`, `AGENTS.md`, `docs/TOOLS_REFERENCE.md`, and `docs/REMOTE_SETUP.md` for `Lara2026ss/Sakiro`.

### Fixed
- Resolved duplicate `close_session` action declaration in `Shell`.
- Mapped `Workspace.file_tree` / `Workspace.file_search` `path` alias cleanly to `Files` `directory` parameter.

## [Unreleased]

### Documentation & Brand Identity
- **Official Sakura Brand Assets:** Added 3 generated `Z` + sakura petal brand assets in `assets/branding/generated/` (`zulvako-logo-z-dark.png`, `zulvako-logo-z-light.png`, `saniko-zulvako-banner.png`), updated `assets/branding/sakura-theme.json`, and published `docs/BRAND_GUIDELINES.md`.
- **Comprehensive Documentation Overhaul:** Expanded `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `CONTRIBUTING.md`, `THIRD_PARTY_NOTICES.md`, `docs/REMOTE_SETUP.md`, and `docs/TOOLS_REFERENCE.md` with verified `v1.1.0` metrics (9 Mega-Domains, 617 audited actions, 25 `ZULVAKO_*` env vars, full CLI flags).

### Fixed
- **`Guide.doctor` Default Tool Mode:** Aligned `tool_mode_default` in `src/plus/guide-handler.mjs` to report `"cloudflare"` (matching runtime default) instead of `"compact"`, with automated regression test coverage.

### Metadata
- Added `keywords` and polished repository metadata in `package.json` and GitHub repository settings.

## [1.1.0] - 2026-12-21

### Highlights
- **Benchmark Patterns Implemented:** Applied the top architectural patterns from `docs/BENCHMARK_MCP_RESEARCH.md` across Kernel, Code Mode, Pulse X (.NET 10), and all 9 Mega-Domains without losing any action (`617` actions with `100%` `.d.ts` parity).
- **Code Mode `batch()` & Truncation:** Upgraded `runBatchMode` with bounded `concurrency`, `stopOnError`, and `AbortSignal` coordination; added explicit `{ truncated: true, omitted_chars }` metadata in `shapeOutput`.
- **JobManager Ring Buffer & Process Tree Cleanup:** Bounded `200`-line log ring buffer and Windows process-tree termination (`taskkill /T /F`) on cancellation/shutdown.

### Security
- **Path & Archive Hardening (`guards.mjs`):** Blocked Windows reserved device names (`CON`, `NUL`, `COM1..9`, `LPT1..9`), `\\.\`/`\\?\` namespaces, NTFS Alternate Data Streams (`:`), symlink/junction escapes outside `baseDir`, and ZIP bombs (`>256 MB`, `>5000` entries, or `>500:1` ratio).
- **Remote Gateway `Origin` 403 & Headers:** Enforced strict `Origin` header validation (`403 FORBIDDEN_ORIGIN`) against DNS rebinding on `/mcp` and OAuth routes, plus `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer`.
- **Pulse X (.NET 10):** Added UIA connect/transaction timeouts (`2000ms` / `5000ms`), problematic process exclusions, reverse-order `Marshal.FinalReleaseComObject` cleanup in `finally`, and `try/finally` `ReleaseHdc` around `PrintWindow`.
- **Domain Defenses:** Added CSV formula injection escaping (`documents.mjs`), sensitive URL parameter redaction & `STALE_SNAPSHOT_REF` invalidation on navigation (`cdp-bridge.mjs`), and CWE-88 `-`-prefixed path rejection + `checkFfmpegHealth()` (`ffmpeg-utils.mjs`).

### Refactoring
- Modularized all 9 Priority 1 monoliths (`file-edit-helpers.mjs`, `pulse-x-domain.mjs`, `code-mode.mjs`, `plus-kernel.mjs`, `sdk-facades.mjs`, `dts-generator.mjs`, `semantic-perception.mjs`, `cdp-bridge.mjs`, `remote-gateway.mjs`) behind clean barrel exports with `0` lost actions.

### Bug Fixes
- Added regression suite `tests/v110-benchmarks.test.mjs` covering all new security, domain, and Code Mode contracts (`101/101` tests passing without `--test-force-exit`).

## [1.0.0] - 2026-12-21

### Highlights
- **Official Launch of Zulvako v1.0.0 by Saniko:** Complete rebranding across kernel, CLI (`zulvako`), Pulse X (.NET 10 `ZulvakoPulseX.exe`), Remotion studio, Blender/Roblox bridges, skills catalog, and GitHub repository metadata.
- **Japanese Minimalist Sakura Identity:** New light/dark SVG banners and logos (`assets/branding/`), Sakura tokens (`sakura-theme.json`), Sakura-themed local `/ui` control dashboard, Pulse X HUD/Tray accents, and `sakura` Remotion video preset.
- **Cloudflare Code Mode Default Restored:** `ZULVAKO_TOOL_MODE=cloudflare` is now the default across STDIO, Streamable HTTP, and CLI `init`, exposing exactly 2 tools (`search`, `execute`) with **90%+ token reduction** over `full` mode and automated 100% `.d.ts` <-> runtime parity testing (`tests/dts-parity.test.mjs`).

### Security & Stability
- Hardened `.gitignore` to exclude backup directories, `oauth-store*.json`, and Remotion temporary staging (`public/_zulvako_tmp/`).
- Added `X-Content-Type-Options: nosniff` hardening to `remote-gateway.mjs` alongside existing loopback-only `/ui` and `/admin/*` guards and OAuth 2.1 PKCE `S256`.
- Verified 0 live secrets, 0 hardcoded local user paths, and 0 UTF-8 mojibake across tracked files.
- Fixed baseline test regressions across Studio domain counts, HUD icon detection, skill catalog validation (`11` skills, `0` issues), and clean teardown without `--test-force-exit`.

### Research & Documentation
- Published 50-repository GitHub MCP benchmark and official documentation audit (`docs/BENCHMARK_MCP_RESEARCH.md`).
- Added `ARCHITECTURE.md`, `SECURITY.md`, `CONTRIBUTING.md`, `docs/REMOTE_SETUP.md`, `docs/TOOLS_REFERENCE.md`, GitHub issue/PR templates, `.github/release.yml`, and Windows CI workflow.
