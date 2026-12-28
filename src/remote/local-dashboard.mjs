/**
 * SAKIRO v4.0 — MODERN LOCAL & REMOTE CONTROL DASHBOARD
 * Shows live Remote Mode status, Compacted 4-Tool showcase (Find, Run, Shell, Dispatch),
 * Full 6-Domain catalog (Workspace, Shell, Machine, Browser, Runner, Guide),
 * OAuth 2.1 pairing, policy controls, Velo engine, live stream, and audit log.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getAuditFilePath() {
  const baseDir = process.env.LOCALAPPDATA || os.tmpdir();
  const sakiroPath = path.join(baseDir, "SakiroHost", "audit", "audit.jsonl");
  if (fs.existsSync(sakiroPath)) return sakiroPath;
  return path.join(baseDir, "ZulvakoHost", "audit", "audit.jsonl");
}

function sanitizeAuditEntry(raw) {
  if (!raw || typeof raw !== "object") return null;
  const ts = raw.ts || raw.timestamp || raw.time || "";
  const action = raw.action || raw.operation || raw.tool || raw.event || "event";
  const domain = raw.domain || raw.category || "";
  const ok = typeof raw.ok === "boolean" ? raw.ok : raw.outcome !== "error" && raw.outcome !== "blocked_or_error" && raw.outcome !== "remote_blocked" && raw.status !== "error";
  const risk = raw.risk || raw.level || raw.policy || "";
  const summaryRaw = raw.summary || raw.message || raw.reason || raw.error || "";
  const summary = String(summaryRaw)
    .replace(/(bearer\s+)[a-zA-Z0-9._-]+/gi, "$1[REDACTED]")
    .replace(/(token|secret|password|pin)\s*[:=]\s*\S+/gi, "$1=[REDACTED]")
    .slice(0, 180);
  return { ts: String(ts), action: String(action), domain: String(domain), ok, risk: String(risk), summary };
}

export function readRecentAuditEvents(limit = 25) {
  try {
    const filePath = getAuditFilePath();
    if (!fs.existsSync(filePath)) return [];
    const content = fs.readFileSync(filePath, "utf8");
    const lines = content.trim().split(/\r?\n/).filter(Boolean);
    const slice = lines.slice(-Math.max(1, limit)).reverse();
    const events = [];
    for (const line of slice) {
      try {
        const parsed = JSON.parse(line);
        const clean = sanitizeAuditEntry(parsed);
        if (clean) events.push(clean);
      } catch {
        // ignore malformed line
      }
    }
    return events;
  } catch {
    return [];
  }
}

export function renderLocalDashboardHtml({
  port = 8765,
  publicUrl = "",
  adminToken = "",
  paused = false,
  remotePolicy = "balanced",
  activeSessions = 0,
  pinInfo = { active: false, pin: "", expiresAt: 0 },
  auditEvents = [],
  version = "4.2.0",
  toolMode = "full",
  compactTools = [],
  fullDomains = [],
  toolUsage = [],
  tokenStats = { compactChars: 0, fullChars: 0, reductionPct: 0 },
  tunnelProvider = "none",
  tunnelState = "local",
  uptimeSec = 0,
  stats = { callsTotal: 0, callsError: 0, avgLatencyMs: 0, lastToolLabel: "" },
  velo = { alive: false, config: { pulse_x_enabled: true, hud_enabled: true, hud_sound_enabled: true, hud_animation_quality: "ultra", hud_hotkey: "Ctrl+Alt+Shift+P" } },
  pulseX = null,
} = {}) {
  const effectiveVelo = velo?.config ? velo : pulseX || { alive: false, config: {} };
  const mcpUrl = `${(publicUrl || `http://127.0.0.1:${port}`).replace(/\/+$/, "")}/mcp`;
  const statusLabel = paused ? "PAUSED" : "ONLINE";
  const statusClass = paused ? "badge-paused" : "badge-active";
  const toggleText = paused ? "Resume Remote Access" : "Pause Remote Access (Kill-Switch)";
  const pinDisplay = pinInfo?.active && pinInfo?.pin ? pinInfo.pin : "------";
  const expiresAt = Number(pinInfo?.expiresAt || 0);

  const initialStateJson = JSON.stringify({
    adminToken,
    paused: Boolean(paused),
    remotePolicy,
    activeSessions,
    mcpUrl,
    pinDisplay,
    expiresAt,
    auditEvents,
    version,
    toolMode,
    compactTools,
    fullDomains,
    toolUsage,
    tokenStats,
    tunnelProvider,
    tunnelState,
    uptimeSec,
    stats,
    velo: effectiveVelo,
    liveStream: { enabled: false },
    clients: [],
  }).replaceAll("<", "\\u003c");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Sakiro v${escapeHtml(version)} — Remote Control</title>
  <style>
    :root {
      --bg: #090b10;
      --bg-elev: #0f131b;
      --card: rgba(18, 23, 34, 0.88);
      --surface: #182030;
      --border: #232d42;
      --border-hi: #334263;
      --text: #f1f5f9;
      --muted: #8b9bb4;
      --green: #10b981;
      --red: #f43f5e;
      --accent: #38bdf8;
      --accent-2: #a78bfa;
      --amber: #f59e0b;
      --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      --sans: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: var(--sans);
      background:
        radial-gradient(900px 420px at 10% -10%, rgba(56, 189, 248, 0.11), transparent 60%),
        radial-gradient(800px 400px at 90% 0%, rgba(167, 139, 250, 0.10), transparent 60%),
        var(--bg);
      color: var(--text);
      padding: 20px;
      line-height: 1.45;
      min-height: 100vh;
    }
    .wrap { max-width: 1120px; margin: 0 auto; display: grid; gap: 16px; }
    .header {
      display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;
      padding: 16px 20px; background: var(--card); border: 1px solid var(--border);
      border-radius: 14px; backdrop-filter: blur(10px);
    }
    .brand { display: flex; align-items: center; gap: 14px; }
    .logo {
      width: 40px; height: 40px; border-radius: 10px;
      background: linear-gradient(135deg, rgba(56,189,248,0.2), rgba(167,139,250,0.2));
      border: 1px solid rgba(56,189,248,0.35);
      display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
    }
    .title { font-size: 1.18rem; font-weight: 700; margin: 0; letter-spacing: -0.02em; }
    .sub { font-size: 0.82rem; color: var(--muted); margin-top: 2px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .pill {
      display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px;
      border-radius: 999px; font-size: 0.72rem; font-weight: 600;
      background: rgba(56,189,248,0.12); color: #7dd3fc; border: 1px solid rgba(56,189,248,0.28);
    }
    .pill-purple { background: rgba(167,139,250,0.14); color: #c4b5fd; border-color: rgba(167,139,250,0.3); }
    .badge {
      padding: 6px 14px; border-radius: 999px; font-weight: 700;
      font-size: 0.76rem; letter-spacing: 0.06em; display: inline-flex; align-items: center; gap: 6px;
    }
    .badge-active { background: rgba(16,185,129,0.14); color: #34d399; border: 1px solid rgba(16,185,129,0.4); }
    .badge-paused { background: rgba(244,63,94,0.14); color: #fb7185; border: 1px solid rgba(244,63,94,0.4); }
    .dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
    .dot-green { background: var(--green); box-shadow: 0 0 8px var(--green); }
    .dot-red { background: var(--red); box-shadow: 0 0 8px var(--red); }
    .metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
    .metric {
      background: var(--card); border: 1px solid var(--border); border-radius: 12px;
      padding: 13px 16px; display: flex; flex-direction: column; gap: 4px;
    }
    .metric-val { font-size: 1.3rem; font-weight: 700; font-family: var(--mono); letter-spacing: -0.02em; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px; }
    .card {
      background: var(--card); border: 1px solid var(--border); border-radius: 14px;
      padding: 16px 18px; display: flex; flex-direction: column; gap: 12px;
    }
    .label {
      font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em;
      color: var(--muted); font-weight: 700;
    }
    .mono { font-family: var(--mono); word-break: break-all; }
    .pin { font-size: 2rem; font-weight: 800; letter-spacing: 0.24em; color: #f8fafc; }
    .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .between { justify-content: space-between; }
    button, select, input[type="search"] {
      border-radius: 9px; border: 1px solid var(--border); background: var(--surface);
      color: var(--text); padding: 8px 13px; font-size: 0.84rem; font-weight: 600;
      font-family: var(--sans);
    }
    button, select { cursor: pointer; transition: border-color 0.15s, background 0.15s; }
    button:hover, select:hover { border-color: var(--border-hi); background: #202a40; }
    input[type="search"] { flex: 1; min-width: 180px; font-weight: 400; }
    .btn-primary { background: linear-gradient(135deg, #38bdf8, #0ea5e9); border-color: #38bdf8; color: #06131f; }
    .btn-primary:hover { filter: brightness(1.08); }
    .btn-danger { background: rgba(244,63,94,0.14); border-color: rgba(244,63,94,0.42); color: #fda4af; }
    .btn-danger:hover { background: rgba(244,63,94,0.24); }
    .btn-toggle { width: 100%; padding: 11px 14px; font-size: 0.92rem; }
    .tool-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
    .tool-card {
      background: var(--bg-elev); border: 1px solid var(--border); border-radius: 11px;
      padding: 12px 13px; display: flex; flex-direction: column; gap: 5px;
    }
    .tool-card-compact { border-color: rgba(56,189,248,0.34); background: linear-gradient(180deg, rgba(56,189,248,0.06), var(--bg-elev)); }
    .tool-name { font-family: var(--mono); font-size: 0.92rem; font-weight: 700; color: #e0f2fe; display: flex; justify-content: space-between; align-items: center; }
    .tool-desc { font-size: 0.78rem; color: var(--muted); line-height: 1.4; }
    .tabs { display: flex; gap: 6px; }
    .tab-btn { padding: 5px 11px; font-size: 0.78rem; border-radius: 8px; }
    .tab-btn.active { background: rgba(56,189,248,0.16); border-color: rgba(56,189,248,0.45); color: #7dd3fc; }
    .audit-list { display: flex; flex-direction: column; gap: 6px; max-height: 300px; overflow-y: auto; }
    .audit-item {
      display: grid; grid-template-columns: 155px 1fr auto; gap: 10px;
      padding: 8px 11px; background: var(--bg-elev); border: 1px solid var(--border);
      border-radius: 9px; font-size: 0.8rem; align-items: center;
    }
    .muted { color: var(--muted); font-size: 0.8rem; }
    .hidden { display: none !important; }
    @media (max-width: 640px) {
      .audit-item { grid-template-columns: 1fr; gap: 4px; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="header">
      <div class="brand">
        <span class="logo" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 64 64" fill="none">
            <path d="M18 46L32 14L46 46" stroke="#38bdf8" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M23 36H41" stroke="#a78bfa" stroke-width="5" stroke-linecap="round"/>
            <circle cx="32" cy="14" r="3.5" fill="#f8fafc"/>
          </svg>
        </span>
        <div>
          <h1 class="title">Sakiro v${escapeHtml(version)} <span class="muted" style="font-weight:500;">· Remote Control</span></h1>
          <div class="sub">
            <span class="pill" id="modePill">mode: ${escapeHtml(toolMode)}</span>
            <span class="pill pill-purple" id="tunnelPill">tunnel: ${escapeHtml(tunnelProvider)} (${escapeHtml(tunnelState)})</span>
            <span class="pill" id="veloPill">velo: ${effectiveVelo?.alive ? "online" : "standby"}</span>
            <span class="pill pill-purple">devtools: CDP Pro</span>
          </div>
        </div>
      </div>
      <span id="statusBadge" class="badge ${statusClass}"><span class="dot ${paused ? "dot-red" : "dot-green"}"></span>${statusLabel}</span>
    </header>

    <section class="metrics">
      <div class="metric">
        <span class="label">Uptime</span>
        <span class="metric-val" id="mUptime">${uptimeSec}s</span>
      </div>
      <div class="metric">
        <span class="label">Remote Calls</span>
        <span class="metric-val" id="mCalls">${stats?.callsTotal ?? 0}</span>
      </div>
      <div class="metric">
        <span class="label">Avg Latency</span>
        <span class="metric-val" id="mLatency">${stats?.avgLatencyMs ?? 0}ms</span>
      </div>
      <div class="metric">
        <span class="label">Errors</span>
        <span class="metric-val" id="mErrors">${stats?.callsError ?? 0}</span>
      </div>
      <div class="metric">
        <span class="label">Active Sessions</span>
        <span class="metric-val" id="mSessions">${activeSessions}</span>
      </div>
    </section>

    <section class="card">
      <div class="row between">
        <div>
          <div class="label">Exposed Tools — Unified Full Domain Names</div>
          <div class="muted" id="tokenMeta">Remote mode exposes the exact same 6 domain names as local MCP.</div>
        </div>
        <div class="tabs">
          <button id="tabFull" class="tab-btn active">Full Domains (6)</button>
          <button id="tabCompact" class="tab-btn">Compact (4)</button>
        </div>
      </div>
      <div id="fullDomainsGrid" class="tool-grid"></div>
      <div id="compactToolsGrid" class="tool-grid hidden"></div>
    </section>

    <section class="card">
      <div class="row between">
        <div class="label">Tool &amp; Domain Usage Verification</div>
        <span id="usageMeta" class="muted mono">0 tracked</span>
      </div>
      <div id="usageList" class="audit-list"></div>
    </section>

    <section class="card">
      <div class="row between">
        <div class="label">Master Kill-Switch</div>
        <span id="lastToolMeta" class="muted mono">${stats?.lastToolLabel ? `last: ${escapeHtml(stats.lastToolLabel)}` : "idle"}</span>
      </div>
      <button id="togglePauseBtn" class="btn-toggle ${paused ? "btn-primary" : "btn-danger"}">${escapeHtml(toggleText)}</button>
    </section>

    <section class="grid">
      <div class="card">
        <div class="label">MCP Endpoint (Streamable HTTP)</div>
        <div id="mcpUrlText" class="mono">${escapeHtml(mcpUrl)}</div>
        <div class="row">
          <button id="copyUrlBtn" class="btn-primary">Copy URL</button>
          <span id="copyFeedback" class="muted"></span>
        </div>
      </div>

      <div class="card">
        <div class="label">OAuth 2.1 Pairing PIN</div>
        <div id="pinText" class="pin mono">${escapeHtml(pinDisplay)}</div>
        <div class="row between">
          <span id="pinCountdown" class="muted">--</span>
          <button id="rotatePinBtn">Rotate PIN</button>
        </div>
      </div>

      <div class="card">
        <div class="label">Security Policy &amp; Sessions</div>
        <div class="row">
          <label for="policySelect" class="muted">Profile:</label>
          <select id="policySelect">
            <option value="readonly"${remotePolicy === "readonly" ? " selected" : ""}>readonly</option>
            <option value="balanced"${remotePolicy === "balanced" ? " selected" : ""}>balanced</option>
            <option value="full"${remotePolicy === "full" ? " selected" : ""}>full</option>
          </select>
        </div>
        <div class="row between">
          <span class="muted">Sessions: <strong id="sessionsCount">${activeSessions}</strong></span>
          <button id="revokeAllBtn" class="btn-danger">Revoke All</button>
        </div>
      </div>

      <div class="card">
        <div class="label">Velo Desktop Engine &amp; Stream</div>
        <div class="row">
          <button id="toggleVeloBtn">Velo: --</button>
          <button id="toggleHudBtn" class="btn-primary">HUD: --</button>
          <button id="toggleSoundBtn">Sound: --</button>
          <button id="toggleStreamBtn">Stream: --</button>
        </div>
        <div class="row">
          <label for="hudQualitySelect" class="muted">Quality:</label>
          <select id="hudQualitySelect">
            <option value="ultra">Ultra</option>
            <option value="balanced">Balanced</option>
          </select>
          <span id="hudHotkeyMeta" class="muted mono"></span>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="row between">
        <div class="label">Paired OAuth Clients</div>
        <span id="clientsCountMeta" class="muted">0 client(s)</span>
      </div>
      <div id="clientsList" class="audit-list"></div>
    </section>

    <section class="card">
      <div class="row between">
        <div class="label">Audit Timeline</div>
        <div class="row">
          <input id="auditFilter" type="search" placeholder="Filter action, domain, status..." />
          <button id="refreshBtn">Refresh</button>
        </div>
      </div>
      <div id="auditList" class="audit-list"></div>
    </section>
  </div>

  <script>
    const state = ${initialStateJson};
    const headers = () => ({
      "Content-Type": "application/json",
      "X-Sakiro-Admin-Token": state.adminToken,
      "X-Zulvako-Admin-Token": state.adminToken,
    });

    function esc(s) {
      return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }

    function fmtUptime(sec) {
      const s = Math.max(0, Math.floor(Number(sec || 0)));
      if (s < 60) return s + "s";
      const m = Math.floor(s / 60);
      if (m < 60) return m + "m " + (s % 60) + "s";
      const h = Math.floor(m / 60);
      return h + "h " + (m % 60) + "m";
    }

    function renderTools() {
      const cGrid = document.getElementById("compactToolsGrid");
      const fGrid = document.getElementById("fullDomainsGrid");
      const compact = Array.isArray(state.compactTools) ? state.compactTools : [];
      const full = Array.isArray(state.fullDomains) ? state.fullDomains : [];
      document.getElementById("tabCompact").textContent = "Compact (" + compact.length + ")";
      document.getElementById("tabFull").textContent = "Full Domains (" + full.length + ")";

      const ts = state.tokenStats || {};
      const tm = document.getElementById("tokenMeta");
      if (ts.reductionPct > 0) {
        tm.textContent = "Unified full mode matches local names exactly (6 domains). Optional compact mode saves " + ts.reductionPct + "% schema size (" + ts.compactChars + " vs " + ts.fullChars + " chars).";
      }

      cGrid.innerHTML = compact.map((t) =>
        '<div class="tool-card tool-card-compact">' +
          '<div class="tool-name"><span>' + esc(t.name) + '</span><span class="pill">compact</span></div>' +
          '<div class="tool-desc">' + esc(t.description) + '</div>' +
        '</div>'
      ).join("") || '<div class="muted">No compact tools loaded.</div>';

      fGrid.innerHTML = full.map((d) =>
        '<div class="tool-card">' +
          '<div class="tool-name"><span>' + esc(d.name) + '</span><span class="pill pill-purple">' + esc(d.total_actions ?? d.actions_count ?? 0) + ' actions</span></div>' +
          '<div class="tool-desc">' + esc(d.description) + '</div>' +
        '</div>'
      ).join("") || '<div class="muted">No domain specs loaded.</div>';
    }

    function renderUsage() {
      const list = document.getElementById("usageList");
      const meta = document.getElementById("usageMeta");
      const items = Array.isArray(state.toolUsage) ? state.toolUsage : [];
      meta.textContent = items.length + " tool(s) used";
      if (items.length === 0) {
        list.innerHTML = '<div class="muted">No remote tool calls recorded yet.</div>';
        return;
      }
      list.innerHTML = items.map((u) => {
        const actionsTxt = (u.topActions || []).map((a) => a.name + "(" + a.count + ")").join(", ");
        return '<div class="audit-item">' +
          '<span class="mono"><strong>' + esc(u.tool) + '</strong></span>' +
          '<span>' + esc(u.calls) + ' call(s) · ' + esc(u.avgMs) + 'ms avg' + (actionsTxt ? ' · ' + esc(actionsTxt) : '') + '</span>' +
          '<span class="muted">' + (u.errors > 0 ? (u.errors + ' err') : 'OK') + '</span>' +
        '</div>';
      }).join("");
    }

    function renderAudit() {
      const q = String(document.getElementById("auditFilter").value || "").trim().toLowerCase();
      const list = document.getElementById("auditList");
      const items = (state.auditEvents || []).filter((ev) => {
        if (!q) return true;
        return (ev.action + " " + ev.domain + " " + ev.summary + " " + ev.risk).toLowerCase().includes(q);
      });
      if (items.length === 0) {
        list.innerHTML = '<div class="muted">No matching audit events.</div>';
        return;
      }
      list.innerHTML = items.map((ev) =>
        '<div class="audit-item">' +
          '<span class="mono muted">' + esc(ev.ts) + '</span>' +
          '<span><span class="dot ' + (ev.ok ? "dot-green" : "dot-red") + '" style="margin-right:6px;"></span><strong>' + esc(ev.domain ? ev.domain + "." : "") + esc(ev.action) + '</strong> ' + esc(ev.summary) + '</span>' +
          '<span class="muted">' + esc(ev.risk || "") + '</span>' +
        '</div>'
      ).join("");
    }

    function render() {
      const badge = document.getElementById("statusBadge");
      badge.innerHTML = '<span class="dot ' + (state.paused ? "dot-red" : "dot-green") + '"></span>' + (state.paused ? "PAUSED" : "ONLINE");
      badge.className = "badge " + (state.paused ? "badge-paused" : "badge-active");

      const toggleBtn = document.getElementById("togglePauseBtn");
      toggleBtn.textContent = state.paused ? "Resume Remote Access" : "Pause Remote Access (Kill-Switch)";
      toggleBtn.className = "btn-toggle " + (state.paused ? "btn-primary" : "btn-danger");

      document.getElementById("modePill").textContent = "mode: " + (state.toolMode || "compact");
      document.getElementById("tunnelPill").textContent = "tunnel: " + (state.tunnelProvider || "none") + " (" + (state.tunnelState || "local") + ")";
      const vcfg = (state.velo && state.velo.config) || {};
      document.getElementById("veloPill").textContent = "velo: " + (state.velo && state.velo.alive ? "online" : "standby");

      document.getElementById("mUptime").textContent = fmtUptime(state.uptimeSec);
      const st = state.stats || {};
      document.getElementById("mCalls").textContent = String(st.callsTotal ?? 0);
      document.getElementById("mLatency").textContent = String(st.avgLatencyMs ?? 0) + "ms";
      document.getElementById("mErrors").textContent = String(st.callsError ?? 0);
      document.getElementById("mSessions").textContent = String(state.activeSessions ?? 0);
      document.getElementById("lastToolMeta").textContent = st.lastToolLabel ? ("last: " + st.lastToolLabel) : "idle";

      document.getElementById("pinText").textContent = state.pinDisplay || "------";
      document.getElementById("sessionsCount").textContent = String(state.activeSessions ?? 0);
      document.getElementById("policySelect").value = state.remotePolicy || "balanced";

      document.getElementById("toggleVeloBtn").textContent = "Velo: " + (vcfg.pulse_x_enabled !== false ? "ON" : "OFF");
      const hBtn = document.getElementById("toggleHudBtn");
      hBtn.textContent = "HUD: " + (vcfg.hud_enabled !== false ? "ON" : "OFF");
      hBtn.className = vcfg.hud_enabled !== false ? "btn-primary" : "";
      document.getElementById("toggleSoundBtn").textContent = "Sound: " + (vcfg.hud_sound_enabled !== false ? "ON" : "MUTE");
      document.getElementById("toggleStreamBtn").textContent = "Stream: " + (state.liveStream && state.liveStream.enabled ? "ON" : "OFF");
      if (vcfg.hud_animation_quality) document.getElementById("hudQualitySelect").value = vcfg.hud_animation_quality;
      document.getElementById("hudHotkeyMeta").textContent = vcfg.hud_hotkey || "Ctrl+Alt+Shift+P";

      const clist = document.getElementById("clientsList");
      const clientsArr = state.clients || [];
      document.getElementById("clientsCountMeta").textContent = clientsArr.length + " client(s)";
      if (clientsArr.length === 0) {
        clist.innerHTML = '<div class="muted">No paired OAuth clients.</div>';
      } else {
        clist.innerHTML = clientsArr.map((c) => {
          const dt = c.lastUsedAt ? new Date(c.lastUsedAt).toISOString().slice(0, 16).replace("T", " ") : "--";
          return '<div class="audit-item">' +
            '<span class="mono muted">' + esc(c.shortId || c.id) + '</span>' +
            '<span><strong>' + esc(c.clientName || "MCP Client") + '</strong> · ' + (c.hasActiveToken ? "active token" : "revoked") + ' · ' + esc(dt) + '</span>' +
            '<button class="btn-danger" data-revoke-id="' + esc(c.id) + '">Revoke</button>' +
          '</div>';
        }).join("");
        clist.querySelectorAll("button[data-revoke-id]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const cid = btn.getAttribute("data-revoke-id");
            if (!cid) return;
            await fetch("/admin/revoke-client", { method: "POST", headers: headers(), body: JSON.stringify({ client_id: cid }) });
            await refreshStatus();
          });
        });
      }

      renderTools();
      renderUsage();
      renderAudit();
    }

    function updateCountdown() {
      const el = document.getElementById("pinCountdown");
      if (!state.expiresAt) { el.textContent = "PIN inactive"; return; }
      const left = Math.max(0, Math.ceil((state.expiresAt - Date.now()) / 1000));
      el.textContent = left > 0 ? ("Expires in " + left + "s") : "PIN expired";
    }

    async function refreshStatus() {
      const res = await fetch("/admin/status", { headers: headers() });
      if (!res.ok) return;
      const data = await res.json();
      state.paused = Boolean(data.paused);
      state.remotePolicy = data.remotePolicy || state.remotePolicy;
      state.activeSessions = data.activeSessions ?? 0;
      state.toolMode = data.toolMode || state.toolMode;
      if (Array.isArray(data.compactTools)) state.compactTools = data.compactTools;
      if (Array.isArray(data.fullDomains)) state.fullDomains = data.fullDomains;
      if (Array.isArray(data.toolUsage)) state.toolUsage = data.toolUsage;
      if (data.tokenStats) state.tokenStats = data.tokenStats;
      state.pinDisplay = data.pinInfo?.active ? data.pinInfo.pin : "------";
      state.expiresAt = data.pinInfo?.expiresAt || 0;
      state.auditEvents = data.auditEvents || [];
      if (data.tunnelProvider) state.tunnelProvider = data.tunnelProvider;
      if (data.tunnelState) state.tunnelState = data.tunnelState;
      if (typeof data.uptimeSec === "number") state.uptimeSec = data.uptimeSec;
      if (data.stats) state.stats = data.stats;
      if (data.velo || data.pulseX) state.velo = data.velo || data.pulseX;
      if (data.liveStream) state.liveStream = data.liveStream;
      if (Array.isArray(data.clients)) state.clients = data.clients;
      render();
      updateCountdown();
    }

    document.getElementById("tabCompact").addEventListener("click", () => {
      document.getElementById("tabCompact").classList.add("active");
      document.getElementById("tabFull").classList.remove("active");
      document.getElementById("compactToolsGrid").classList.remove("hidden");
      document.getElementById("fullDomainsGrid").classList.add("hidden");
    });
    document.getElementById("tabFull").addEventListener("click", () => {
      document.getElementById("tabFull").classList.add("active");
      document.getElementById("tabCompact").classList.remove("active");
      document.getElementById("fullDomainsGrid").classList.remove("hidden");
      document.getElementById("compactToolsGrid").classList.add("hidden");
    });
    document.getElementById("auditFilter").addEventListener("input", renderAudit);
    document.getElementById("copyUrlBtn").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(state.mcpUrl);
        document.getElementById("copyFeedback").textContent = "Copied!";
        setTimeout(() => { document.getElementById("copyFeedback").textContent = ""; }, 1800);
      } catch {
        document.getElementById("copyFeedback").textContent = "Press Ctrl+C";
      }
    });
    document.getElementById("togglePauseBtn").addEventListener("click", async () => {
      await fetch(state.paused ? "/admin/resume" : "/admin/pause", { method: "POST", headers: headers(), body: "{}" });
      await refreshStatus();
    });
    document.getElementById("rotatePinBtn").addEventListener("click", async () => {
      await fetch("/admin/rotate-pin", { method: "POST", headers: headers(), body: "{}" });
      await refreshStatus();
    });
    document.getElementById("revokeAllBtn").addEventListener("click", async () => {
      await fetch("/admin/revoke-all", { method: "POST", headers: headers(), body: "{}" });
      await refreshStatus();
    });
    document.getElementById("policySelect").addEventListener("change", async (e) => {
      await fetch("/admin/policy", { method: "POST", headers: headers(), body: JSON.stringify({ policy: e.target.value }) });
      await refreshStatus();
    });
    async function postVeloToggle(payload) {
      await fetch("/admin/pulse/toggle", { method: "POST", headers: headers(), body: JSON.stringify(payload) });
      await refreshStatus();
    }
    document.getElementById("toggleVeloBtn").addEventListener("click", () => {
      const vcfg = (state.velo && state.velo.config) || {};
      const nextOn = vcfg.pulse_x_enabled === false;
      postVeloToggle({ pulse_x_enabled: nextOn, stop_daemon: !nextOn, start_daemon: nextOn });
    });
    document.getElementById("toggleHudBtn").addEventListener("click", () => postVeloToggle({ toggle: true, show_feedback: true, start_daemon: true }));
    document.getElementById("toggleSoundBtn").addEventListener("click", () => postVeloToggle({ toggle_sound: true }));
    document.getElementById("toggleStreamBtn").addEventListener("click", async () => {
      const curOn = Boolean(state.liveStream && state.liveStream.enabled);
      await fetch("/admin/stream/toggle", { method: "POST", headers: headers(), body: JSON.stringify({ enabled: !curOn }) });
      await refreshStatus();
    });
    document.getElementById("hudQualitySelect").addEventListener("change", (e) => postVeloToggle({ hud_animation_quality: e.target.value }));
    document.getElementById("refreshBtn").addEventListener("click", refreshStatus);

    render();
    updateCountdown();
    setInterval(updateCountdown, 1000);
    setInterval(refreshStatus, 5000);
  </script>
</body>
</html>`;
}
