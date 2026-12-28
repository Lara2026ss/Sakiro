/**
 * SAKIRO v4.0 — EXECUTABLE WORKFLOW RECIPES
 * Uses the 6 modern domains: Workspace, Shell, Machine, Browser, Runner, Guide.
 */

export const RECIPES = {
  velo_burst_automation: {
    title: "Velo: Deterministic burst automation in 1 call (attach/launch, find, click, fill, wait_until, assert, read)",
    notes:
      "Runs headlessly in the background with UIA+OCR semantic perception, automatic diff, and screenshot_on_fail.",
    steps: [
      {
        tool: "Workspace",
        action: "velo_run",
        args: {
          task_label: "Quick calculator burst",
          hud: true,
          screenshot_on_fail: true,
          steps: [
            { verb: "launch", app: "calc.exe", wait_title: "Calc", label: "Open Calculator" },
            { verb: "click", target: "7", label: "Press 7" },
            { verb: "click", target: "Multiply", label: "Multiply" },
            { verb: "click", target: "6", label: "Press 6" },
            { verb: "click", target: "Equals", label: "Equals" },
            { verb: "wait_until", contains: "42", timeout_ms: 2500, label: "Wait for 42" },
            { verb: "assert", contains: "42", label: "Verify 42" },
            { verb: "read", label: "Read display" },
          ],
        },
      },
    ],
  },
  runner_multi_domain: {
    title: "Runner: Multi-domain async orchestration in 1 call (parallel vitals + git + windows)",
    notes: "Combine Shell, Machine, Workspace, and Browser operations inside Runner.run with compact: true.",
    steps: [
      {
        tool: "Runner",
        action: "run",
        args: {
          compact: true,
          code: "const [vitals, git, windows] = await parallel([() => sys.telemetry(), () => sh('git status --short'), () => velo.windows()]); return { vitals, git, windows: windows?.windows?.length ?? windows?.data?.windows?.length ?? (Array.isArray(windows) ? windows.length : 0) };",
        },
      },
    ],
  },
  shell_project_check: {
    title: "Shell: Inspect Git status/diff and run project checks",
    steps: [
      { tool: "Shell", action: "git", args: { repo_path: "." } },
      { tool: "Shell", action: "check", args: { project_path: "." } },
    ],
  },
  browser_cdp_capture: {
    title: "Browser: Isolated Chrome/Edge CDP flow (launch -> open -> dom -> shot)",
    steps: [
      { tool: "Browser", action: "launch", args: { browser: "chrome" } },
      { tool: "Browser", action: "open", args: { url: "https://example.com" } },
      { tool: "Browser", action: "dom", args: {} },
      { tool: "Browser", action: "shot", args: {} },
    ],
  },
  machine_health_audit: {
    title: "Machine: Fast host vitals + security & SHA-256 audit check",
    steps: [
      { tool: "Machine", action: "vitals", args: {} },
      { tool: "Machine", action: "security", args: {} },
      { tool: "Machine", action: "audit", args: { limit: 15 } },
    ],
  },
  guide_plugins_workflow: {
    title: "Guide: Hot-reloadable ESM plugins (scaffold -> reload -> list)",
    steps: [
      { tool: "Guide", action: "plugins", args: { op: "scaffold", name: "MyPlugin" } },
      { tool: "Guide", action: "plugins", args: { op: "reload" } },
      { tool: "Guide", action: "plugins", args: { op: "list" } },
    ],
  },
};
