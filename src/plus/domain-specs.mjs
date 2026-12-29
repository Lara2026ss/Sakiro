/**
 * SAKIRO v4.0 — CANONICAL 6-DOMAIN ARCHITECTURE
 * Renamed & streamlined for maximum LLM efficiency, speed, and zero bloat.
 * Kept exact names: Workspace & Guide.
 * Renamed: Terminal -> Shell, System -> Machine, Web -> Browser, Code -> Runner.
 */

import { SIMPLE_ACTIONS } from "./simple-actions.mjs";
import { VELO_ACTIONS } from "./velo-domain.mjs";

export const CLOUDFLARE_TOOL_NAMES = new Set(["search", "execute"]);
export const COMPACT_TOOL_NAMES = new Set(["Find", "Run", "Shell", "Dispatch"]);

/** Silent backward-compatible aliases for internal callers & legacy tests. */
export const LEGACY_DOMAIN_ALIASES = Object.freeze({
  Terminal: "Shell",
  System: "Machine",
  Web: "Browser",
  Code: "Runner",
  Plus: "Dispatch",
  Search: "Find",
});

export const PLUS_DOMAIN_SPECS = [
  {
    name: "Workspace",
    description:
      "Desktop automation (Velo .NET 10 headless: UIA+OCR, burst steps, capture, record), surgical file I/O & patching, Office/PDF/CSV docs, and window control.",
    starCapabilities: [
      "velo.understand() / velo.fastDiff() / velo.waitText() — Zero-pixel UIA+OCR perception with @N refs & reactive waits",
      "velo.{run,form,actUntil,clickAndType,smartOpen,safety,replay} — Skydive-class bursts, form fill & deterministic replay",
      "file_read, file_write, file_patch, file_to_markdown, file_tree, file_search + Office/PDF/CSV docs",
    ],
    executeOneLiner: 'await velo.understand({ scope: "foreground", include_ocr: true })',
    hostDomains: ["Files", "Documents", "WindowControl"],
    studioSubdomains: [],
    simpleActions: [...Object.keys(SIMPLE_ACTIONS.Workspace), ...Object.keys(VELO_ACTIONS)],
  },
  {
    name: "Shell",
    description:
      "Pre-warmed PowerShell (~25-80ms, UTF-8), shell-less execFile, async background jobs, multi-step pipelines, Git & project checks.",
    starCapabilities: [
      "sh(cmd, { cwd?, tail?, grep?, shell?: 'auto'|'cold' }) — Persistent pre-warmed PowerShell",
      "sh.exec(bin, args) / sh.git(op, args) / sh.batch(cmds) / sh.tail(path) — Shell-less speed",
      "bg(cmd) + jobs / stop — Async background job management",
      "git / check / pipeline — Fast repository & test verification in 1 call",
    ],
    executeOneLiner: 'await sh("git status --short")',
    hostDomains: ["Shell", "Dev"],
    studioSubdomains: [],
    simpleActions: Object.keys(SIMPLE_ACTIONS.Shell).filter((a) => a !== "close_session"),
  },
  {
    name: "Machine",
    description:
      "Windows host vitals (CPU/RAM/disks/uptime), processes, services, clipboard, safe env, DPAPI vault, security policy & audit log integrity.",
    starCapabilities: [
      "vitals / procs / kill / network_info — Live Windows diagnostics, Tailscale status & process control",
      "clip_get / clip_set / env — Clipboard & safe environment variables",
      "security / audit — Policy status, DPAPI vault & SHA-256 audit verification",
    ],
    executeOneLiner: "await sys.telemetry()",
    hostDomains: ["System", "Security", "Services"],
    studioSubdomains: [],
    simpleActions: Object.keys(SIMPLE_ACTIONS.Machine),
  },
  {
    name: "Browser",
    description:
      "Chrome DevTools-grade browser automation (zero Playwright/Puppeteer): DOM/Shadow DOM control, console, network, perf/Web Vitals, a11y tree, storage, device emulation, styles, wait_for, element_shot, one-shot audit, plus SSRF-safe HTTP & DNS.",
    starCapabilities: [
      "launch -> open(url) -> markdown() / dom() / click / fill / hover / scroll / press / wait_for",
      "console / network / perf / a11y / styles / storage / emulate — Full Chrome DevTools mode",
      "audit() — One-shot Web Vitals + A11y + Console + Network + SEO report",
      "shot / element_shot / fetch / probe / dns_resolve / hosts",
    ],
    executeOneLiner: 'await browser.open("https://example.com")',
    hostDomains: ["Network", "Hosts"],
    studioSubdomains: [],
    simpleActions: Object.keys(SIMPLE_ACTIONS.Browser),
  },
  {
    name: "Runner",
    description:
      "Sandboxed JS orchestrator (node:vm Code Mode): run multi-step async workflows with parallel/mapLimit/batch/state, find (.d.ts), inspect, and macros.",
    starCapabilities: [
      "run({ code, compact: true }) — Chain 5-20 cross-domain steps in 1 MCP call",
      "parallel(tasks) / mapLimit(items, n, fn) / batch(calls) — Bounded concurrency",
      "state.{get,set,keys} + macro({ op: 'save'|'run'|'list' }) — Session memory & reusable macros",
    ],
    executeOneLiner: "await parallel([() => sys.telemetry(), () => velo.windows()])",
    hostDomains: [],
    studioSubdomains: [],
    simpleActions: ["run", "batch", "find", "inspect", "macro", "benchmark", "workflow"],
  },
  {
    name: "Guide",
    description:
      "Live catalog of the 6 Sakiro domains, tokenized .d.ts search, executable recipes, integral doctor diagnostics, ESM plugins & Flight Recorder traces.",
    starCapabilities: [
      "overview / domains / actions / find / inspect — Fast progressive discovery",
      "doctor({ fix: true }) — Environment health check & auto-repair",
      "traces / plugins — Flight Recorder latencies/errors & hot-reloadable ESM plugins",
    ],
    executeOneLiner: "await debug.diagnostics({ limit: 10 })",
    hostDomains: [],
    studioSubdomains: [],
    simpleActions: ["overview", "domains", "actions", "find", "inspect", "doctor", "recipes", "plugins", "traces", "capabilities"],
  },
];
