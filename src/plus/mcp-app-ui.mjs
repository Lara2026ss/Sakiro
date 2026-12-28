/**
 * SAKIRO v4.1 — SELF-CONTAINED MCP APP UI RESOURCE (SEP-1865)
 * Served as `ui://sakiro/dashboard.html` with MIME `text/html;profile=mcp-app`.
 * Zero external requests; works cleanly under `default-src 'none'`.
 */

export const SAKIRO_APP_URI = "ui://sakiro/dashboard.html";

const DEVTOOLS_CAPABILITIES = [
  { name: "console", desc: "Capture logs, warnings, uncaught exceptions & browser errors" },
  { name: "network", desc: "Monitor HTTP requests, status codes, bytes, timings & failures" },
  { name: "perf", desc: "Web Vitals (TTFB, FP, FCP, LCP, DCL, Load) + JSHeap & Layout" },
  { name: "a11y", desc: "Full Accessibility Tree + alt/label/name/lang/heading audit" },
  { name: "audit", desc: "One-shot DevTools report (perf + a11y + console + network + SEO)" },
  { name: "storage", desc: "Inspect/set/remove/clear localStorage, sessionStorage & cookies" },
  { name: "emulate", desc: "Viewport/UA/touch/dark-light presets (iphone, pixel, tablet, 4k)" },
  { name: "styles", desc: "Computed CSS styles, classes & bounding rect for any selector" },
  { name: "wait_for", desc: "Smart polling for CSS selector, Shadow DOM, text, or JS expr" },
  { name: "element_shot", desc: "Cropped PNG screenshot of any visible DOM element" },
  { name: "hover", desc: "Move mouse over any DOM element (incl. Shadow DOM)" },
  { name: "scroll", desc: "Scroll page (top, bottom, up, down) or to CSS selector" },
  { name: "press", desc: "Dispatch keyboard keys & shortcuts (Enter, Escape, Ctrl+a)" },
  { name: "reload", desc: "Tab reload with optional ignore_cache hard refresh" },
];

export function renderSakiroMcpAppHtml({
  version = "4.1.0",
  localMode = "full",
  remoteMode = "compact",
  compactTools = [],
  fullDomains = [],
  tokenStats = { compactChars: 0, fullChars: 0, reductionPct: 0 },
} = {}) {
  const initialJson = JSON.stringify({
    version,
    localMode,
    remoteMode,
    compactTools,
    fullDomains,
    devtools: DEVTOOLS_CAPABILITIES,
    tokenStats,
  }).replaceAll("<", "\\u003c");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Sakiro v${version}</title>
  <style>
    :root {
      --bg: var(--color-background-primary, #0b0e14);
      --bg-2: var(--color-background-secondary, #131823);
      --border: var(--color-border-primary, #252f45);
      --text: var(--color-text-primary, #f1f5f9);
      --muted: var(--color-text-secondary, #94a3b8);
      --accent: var(--color-text-info, #38bdf8);
      --accent-2: var(--color-text-warning, #a78bfa);
      --font: var(--font-sans, system-ui, -apple-system, "Segoe UI", sans-serif);
      --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0; padding: 14px; background: var(--bg); color: var(--text);
      font-family: var(--font); font-size: 13px; line-height: 1.45;
    }
    .hdr {
      display: flex; justify-content: space-between; align-items: center; gap: 10px;
      flex-wrap: wrap; padding-bottom: 10px; border-bottom: 1px solid var(--border); margin-bottom: 12px;
    }
    .title { font-weight: 700; font-size: 15px; letter-spacing: -0.01em; }
    .sub { font-size: 11px; color: var(--muted); }
    .tabs { display: flex; gap: 5px; flex-wrap: wrap; }
    button {
      background: var(--bg-2); color: var(--text); border: 1px solid var(--border);
      border-radius: 7px; padding: 5px 10px; font-size: 11.5px; font-weight: 600; cursor: pointer;
    }
    button.active { border-color: var(--accent); color: var(--accent); }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(195px, 1fr)); gap: 8px; }
    .card {
      background: var(--bg-2); border: 1px solid var(--border); border-radius: 9px;
      padding: 10px 11px; display: flex; flex-direction: column; gap: 4px;
    }
    .name { font-family: var(--mono); font-weight: 700; font-size: 12px; display: flex; justify-content: space-between; gap: 6px; }
    .badge {
      font-size: 10px; padding: 1px 6px; border-radius: 999px;
      border: 1px solid var(--border); color: var(--accent); white-space: nowrap;
    }
    .desc { font-size: 11.2px; color: var(--muted); }
    .meta { margin-top: 10px; font-size: 11px; color: var(--muted); display: flex; justify-content: space-between; flex-wrap: wrap; gap: 6px; }
    .hidden { display: none; }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <div class="title">Sakiro v<span id="ver"></span></div>
      <div class="sub">Local: <strong id="lMode"></strong> · Remote: <strong id="rMode"></strong> · Chrome DevTools Pro</div>
    </div>
    <div class="tabs">
      <button id="btnFull" class="active">Full (6)</button>
      <button id="btnCompact">Compact (4)</button>
      <button id="btnDevtools">DevTools (14)</button>
    </div>
  </div>
  <div id="fullGrid" class="grid"></div>
  <div id="compactGrid" class="grid hidden"></div>
  <div id="devtoolsGrid" class="grid hidden"></div>
  <div class="meta">
    <span id="statsText"></span>
    <span>Saniko · SEP-1865 MCP App</span>
  </div>
  <script>
    const data = ${initialJson};
    const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    document.getElementById("ver").textContent = data.version || "4.1.0";
    document.getElementById("lMode").textContent = data.localMode || "full";
    document.getElementById("rMode").textContent = data.remoteMode || "compact";

    const full = Array.isArray(data.fullDomains) ? data.fullDomains : [];
    const compact = Array.isArray(data.compactTools) ? data.compactTools : [];
    const dt = Array.isArray(data.devtools) ? data.devtools : [];
    document.getElementById("btnFull").textContent = "Full (" + full.length + ")";
    document.getElementById("btnCompact").textContent = "Compact (" + compact.length + ")";
    document.getElementById("btnDevtools").textContent = "DevTools (" + dt.length + ")";

    document.getElementById("fullGrid").innerHTML = full.map((d) =>
      '<div class="card">' +
        '<div class="name"><span>' + esc(d.name) + '</span><span class="badge">' + esc(d.total_actions ?? 0) + ' ops</span></div>' +
        '<div class="desc">' + esc(d.description) + '</div>' +
      '</div>'
    ).join("");

    document.getElementById("compactGrid").innerHTML = compact.map((t) =>
      '<div class="card">' +
        '<div class="name"><span>' + esc(t.name) + '</span><span class="badge">remote</span></div>' +
        '<div class="desc">' + esc(t.description) + '</div>' +
      '</div>'
    ).join("");

    document.getElementById("devtoolsGrid").innerHTML = dt.map((item) =>
      '<div class="card">' +
        '<div class="name"><span>Browser.' + esc(item.name) + '</span><span class="badge">CDP</span></div>' +
        '<div class="desc">' + esc(item.desc) + '</div>' +
      '</div>'
    ).join("");

    const ts = data.tokenStats || {};
    document.getElementById("statsText").textContent = ts.reductionPct > 0
      ? ("Remote compact mode saves " + ts.reductionPct + "% schema size (" + ts.compactChars + " vs " + ts.fullChars + " chars)")
      : "6 domains · Chrome DevTools Pro active";

    const tabs = [
      ["btnFull", "fullGrid"],
      ["btnCompact", "compactGrid"],
      ["btnDevtools", "devtoolsGrid"],
    ];
    for (const [bId, gId] of tabs) {
      document.getElementById(bId).onclick = () => {
        for (const [ob, og] of tabs) {
          document.getElementById(ob).classList.toggle("active", ob === bId);
          document.getElementById(og).classList.toggle("hidden", og !== gId);
        }
      };
    }

    function applyVars(vars) {
      if (!vars || typeof vars !== "object") return;
      for (const [k, v] of Object.entries(vars)) {
        if (k.startsWith("--") && typeof v === "string") {
          document.documentElement.style.setProperty(k, v);
        }
      }
    }
    window.addEventListener("message", (ev) => {
      const msg = ev.data;
      if (!msg || typeof msg !== "object") return;
      if (msg.result?.hostContext?.styles?.variables) applyVars(msg.result.hostContext.styles.variables);
      if (msg.method === "ui/notifications/host-context-changed" && msg.params?.styles?.variables) {
        applyVars(msg.params.styles.variables);
      }
    });
    try {
      window.parent?.postMessage({
        jsonrpc: "2.0",
        id: 1,
        method: "ui/initialize",
        params: { appInfo: { name: "Sakiro", version: data.version || "4.1.0" }, capabilities: {} },
      }, "*");
      window.parent?.postMessage({
        jsonrpc: "2.0",
        method: "ui/notifications/initialized",
        params: {},
      }, "*");
    } catch {}
  </script>
</body>
</html>`;
}
