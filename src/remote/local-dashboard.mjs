/**
 * SAKIRO v4.3 — MODERN LOCAL REMOTE CONTROL DASHBOARD (/ui)
 * Loopback-only, zero external CDNs, tabbed UI:
 *   1. Overview   — Live KPIs, connection stability (tunnel + SSE heartbeat), kill-switch, OAuth PIN & policy
 *   2. Tools      — All 8 live remote tools (6 core domains + RobloxStudio & Blender MCP bridges w/ reconnect)
 *   3. Sessions   — Active MCP sessions (LRU), OAuth 2.1 paired clients, tool usage & latency
 *   4. Logs       — Live redacted remote.log tail + SHA-256 audit.jsonl timeline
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
  const envPath = process.env.SAKIRO_AUDIT_LOG || process.env.ZULVAKO_AUDIT_LOG;
  if (envPath && fs.existsSync(envPath)) return path.resolve(envPath);
  const baseDir = process.env.LOCALAPPDATA || os.tmpdir();
  const candidates = [
    path.join(baseDir, "SakiroHost", "logs", "audit.jsonl"),
    path.join(baseDir, "ZulvakoHost", "logs", "audit.jsonl"),
    path.join(baseDir, "SakiroHost", "audit", "audit.jsonl"),
    path.join(baseDir, "ZulvakoHost", "audit", "audit.jsonl"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return candidates[1];
}

function getRemoteLogPath() {
  const baseDir = process.env.LOCALAPPDATA || os.tmpdir();
  return path.join(baseDir, "SakiroHost", "logs", "remote.log");
}

function redactLine(line) {
  return String(line || "")
    .replace(/(bearer\s+)[a-zA-Z0-9._-]+/gi, "$1[REDACTED]")
    .replace(/(token|secret|password|pin)\s*[:=]\s*\S+/gi, "$1=[REDACTED]")
    .slice(0, 260);
}

function sanitizeAuditEntry(raw) {
  if (!raw || typeof raw !== "object") return null;
  const ts = raw.ts || raw.timestamp || raw.time || "";
  const action = raw.action || raw.operation || raw.tool || raw.event || "event";
  const domain = raw.domain || raw.category || "";
  const ok =
    typeof raw.ok === "boolean"
      ? raw.ok
      : raw.outcome !== "error" &&
        raw.outcome !== "blocked_or_error" &&
        raw.outcome !== "remote_blocked" &&
        raw.status !== "error";
  const risk = raw.risk || raw.level || raw.policy || "";
  const summaryRaw = raw.summary || raw.message || raw.reason || raw.error || "";
  return {
    ts: String(ts),
    action: String(action),
    domain: String(domain),
    ok,
    risk: String(risk),
    summary: redactLine(summaryRaw).slice(0, 180),
  };
}

export function readRecentAuditEvents(limit = 25) {
  try {
    const filePath = getAuditFilePath();
    if (!fs.existsSync(filePath)) return [];
    const lines = fs.readFileSync(filePath, "utf8").trim().split(/\r?\n/).filter(Boolean);
    const slice = lines.slice(-Math.max(1, limit)).reverse();
    const events = [];
    for (const line of slice) {
      try {
        const clean = sanitizeAuditEntry(JSON.parse(line));
        if (clean) events.push(clean);
      } catch {}
    }
    return events;
  } catch {
    return [];
  }
}

export function readRecentRemoteLogs(limit = 60) {
  try {
    const filePath = getRemoteLogPath();
    if (!fs.existsSync(filePath)) return [];
    const lines = fs.readFileSync(filePath, "utf8").trim().split(/\r?\n/).filter(Boolean);
    return lines.slice(-Math.max(1, Math.min(limit, 250))).reverse().map(redactLine);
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
  sessions = [],
  pinInfo = { active: false, pin: "", expiresAt: 0 },
  auditEvents = [],
  recentLogs = [],
  version = "4.2.0",
  toolMode = "full",
  compactTools = [],
  fullDomains = [],
  toolUsage = [],
  tokenStats = { compactChars: 0, fullChars: 0, reductionPct: 0 },
  tunnelProvider = "none",
  tunnelState = "local",
  tunnelAttempt = 0,
  tunnelLastError = "",
  tunnelReconnectCount = 0,
  uptimeSec = 0,
  stats = { callsTotal: 0, callsError: 0, avgLatencyMs: 0, lastToolLabel: "", abortedStreams: 0, expiredSessions: 0 },
  capabilities = {},
  clients = [],
  velo = { alive: false, config: { pulse_x_enabled: true } },
  liveStream = { enabled: false },
} = {}) {
  const mcpUrl = `${(publicUrl || `http://127.0.0.1:${port}`).replace(/\/+$/, "")}/mcp`;
  const pinDisplay = pinInfo?.active && pinInfo?.pin ? pinInfo.pin : "------";
  const expiresAt = Number(pinInfo?.expiresAt || 0);

  const initialStateJson = JSON.stringify({
    adminToken,
    paused: Boolean(paused),
    remotePolicy,
    activeSessions,
    sessions,
    mcpUrl,
    pinDisplay,
    expiresAt,
    auditEvents,
    recentLogs,
    version,
    toolMode,
    compactTools,
    fullDomains,
    toolUsage,
    tokenStats,
    tunnelProvider,
    tunnelState,
    tunnelAttempt,
    tunnelLastError,
    tunnelReconnectCount,
    uptimeSec,
    stats,
    capabilities,
    clients,
    velo,
    liveStream,
  }).replaceAll("<", "\\u003c");

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Sakiro v${escapeHtml(version)} — Remote Control</title>
  <style>
    :root {
      --bg: #07090e;
      --panel: rgba(15, 19, 29, 0.9);
      --panel-2: #0c1018;
      --surface: #141a28;
      --border: #1e273a;
      --border-hi: #304060;
      --text: #f1f5f9;
      --muted: #8a99b3;
      --green: #10b981;
      --red: #f43f5e;
      --amber: #f59e0b;
      --sky: #38bdf8;
      --violet: #a78bfa;
      --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      --sans: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: var(--sans);
      color: var(--text);
      background:
        radial-gradient(960px 440px at 8% -10%, rgba(56, 189, 248, 0.12), transparent 58%),
        radial-gradient(880px 420px at 94% -4%, rgba(167, 139, 250, 0.10), transparent 58%),
        var(--bg);
      min-height: 100vh;
      line-height: 1.45;
      padding: 18px;
    }
    .shell { max-width: 1180px; margin: 0 auto; display: grid; gap: 16px; }
    .topbar {
      display: flex; justify-content: space-between; align-items: center; gap: 14px; flex-wrap: wrap;
      padding: 14px 18px; border-radius: 16px;
      background: var(--panel); border: 1px solid var(--border); backdrop-filter: blur(12px);
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .logo {
      width: 40px; height: 40px; border-radius: 11px; flex-shrink: 0;
      display: inline-flex; align-items: center; justify-content: center;
      background: linear-gradient(135deg, rgba(56,189,248,0.22), rgba(167,139,250,0.2));
      border: 1px solid rgba(56,189,248,0.38);
    }
    h1 { margin: 0; font-size: 1.12rem; font-weight: 750; letter-spacing: -0.02em; }
    .subtitle { font-size: 0.78rem; color: var(--muted); display: flex; gap: 6px; flex-wrap: wrap; margin-top: 3px; align-items: center; }
    .pill {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 2px 9px; border-radius: 999px; font-size: 0.71rem; font-weight: 600;
      background: rgba(56,189,248,0.12); color: #7dd3fc; border: 1px solid rgba(56,189,248,0.25);
    }
    .pill-ok { background: rgba(16,185,129,0.13); color: #34d399; border-color: rgba(16,185,129,0.35); }
    .pill-warn { background: rgba(245,158,11,0.14); color: #fbbf24; border-color: rgba(245,158,11,0.35); }
    .pill-err { background: rgba(244,63,94,0.14); color: #fb7185; border-color: rgba(244,63,94,0.35); }
    .pill-violet { background: rgba(167,139,250,0.14); color: #c4b5fd; border-color: rgba(167,139,250,0.3); }
    .badge {
      display: inline-flex; align-items: center; gap: 7px;
      padding: 6px 14px; border-radius: 999px; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.06em;
    }
    .badge-on { background: rgba(16,185,129,0.14); color: #34d399; border: 1px solid rgba(16,185,129,0.42); }
    .badge-off { background: rgba(244,63,94,0.14); color: #fb7185; border: 1px solid rgba(244,63,94,0.42); }
    .dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex-shrink: 0; }
    .dot-g { background: var(--green); box-shadow: 0 0 8px var(--green); }
    .dot-a { background: var(--amber); box-shadow: 0 0 8px var(--amber); }
    .dot-r { background: var(--red); box-shadow: 0 0 8px var(--red); }
    .nav {
      display: flex; gap: 6px; flex-wrap: wrap; padding: 5px;
      background: var(--panel); border: 1px solid var(--border); border-radius: 13px;
    }
    .nav-btn {
      flex: 1; min-width: 120px; border: 1px solid transparent; background: transparent; color: var(--muted);
      padding: 8px 12px; border-radius: 9px; font-size: 0.83rem; font-weight: 600; cursor: pointer;
    }
    .nav-btn:hover { color: var(--text); background: rgba(255,255,255,0.03); }
    .nav-btn.active { color: #e0f2fe; background: rgba(56,189,248,0.14); border-color: rgba(56,189,248,0.36); }
    .panel { display: grid; gap: 14px; }
    .hidden { display: none !important; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 11px; }
    .kpi {
      background: var(--panel); border: 1px solid var(--border); border-radius: 13px; padding: 13px 15px;
      display: flex; flex-direction: column; gap: 3px;
    }
    .kpi-val { font-size: 1.32rem; font-weight: 750; font-family: var(--mono); letter-spacing: -0.02em; }
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 14px; }
    .grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 12px; }
    .card {
      background: var(--panel); border: 1px solid var(--border); border-radius: 14px;
      padding: 16px 18px; display: flex; flex-direction: column; gap: 11px;
    }
    .card-accent { border-color: rgba(56,189,248,0.32); }
    .label { font-size: 0.71rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); font-weight: 700; }
    .mono { font-family: var(--mono); word-break: break-all; }
    .muted { color: var(--muted); font-size: 0.8rem; }
    .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .between { justify-content: space-between; }
    .pin { font-size: 2rem; font-weight: 800; letter-spacing: 0.24em; color: #f8fafc; font-family: var(--mono); }
    button, select, input[type="search"] {
      border-radius: 9px; border: 1px solid var(--border); background: var(--surface);
      color: var(--text); padding: 7px 12px; font-size: 0.82rem; font-weight: 600; font-family: var(--sans);
    }
    button, select { cursor: pointer; transition: border-color 0.14s, background 0.14s; }
    button:hover, select:hover { border-color: var(--border-hi); background: #1c2438; }
    input[type="search"] { flex: 1; min-width: 180px; font-weight: 400; }
    .btn-primary { background: linear-gradient(135deg, #38bdf8, #0ea5e9); border-color: #38bdf8; color: #05131f; }
    .btn-danger { background: rgba(244,63,94,0.14); border-color: rgba(244,63,94,0.42); color: #fda4af; }
    .btn-wide { width: 100%; padding: 10px 14px; font-size: 0.9rem; }
    .list { display: flex; flex-direction: column; gap: 6px; max-height: 360px; overflow-y: auto; }
    .item {
      display: grid; grid-template-columns: 155px 1fr auto; gap: 10px; align-items: center;
      padding: 8px 11px; border-radius: 9px; background: var(--panel-2); border: 1px solid var(--border); font-size: 0.79rem;
    }
    .log-line {
      padding: 6px 10px; border-radius: 8px; background: var(--panel-2); border: 1px solid var(--border);
      font-family: var(--mono); font-size: 0.75rem; color: #cbd5e1; white-space: pre-wrap; word-break: break-word;
    }
    .log-warn { border-color: rgba(245,158,11,0.38); color: #fde68a; }
    .log-err { border-color: rgba(244,63,94,0.42); color: #fecdd3; }
    .log-ok { border-color: rgba(16,185,129,0.35); color: #a7f3d0; }
    .tool-card {
      background: var(--panel-2); border: 1px solid var(--border); border-radius: 11px;
      padding: 12px 13px; display: flex; flex-direction: column; gap: 6px;
    }
    .tool-bridge { border-color: rgba(167,139,250,0.38); background: linear-gradient(180deg, rgba(167,139,250,0.06), var(--panel-2)); }
    .tool-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-family: var(--mono); font-weight: 700; font-size: 0.9rem; }
    .toast { font-size: 0.76rem; color: #34d399; min-height: 16px; }
    @media (max-width: 680px) { .item { grid-template-columns: 1fr; gap: 4px; } }
  </style>
</head>
<body>
  <div class="shell">
    <header class="topbar">
      <div class="brand">
        <span class="logo" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 64 64" fill="none">
            <path d="M18 46L32 14L46 46" stroke="#38bdf8" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M23 36H41" stroke="#a78bfa" stroke-width="5" stroke-linecap="round"/>
            <circle cx="32" cy="14" r="3.5" fill="#f8fafc"/>
          </svg>
        </span>
        <div>
          <h1>Sakiro v${escapeHtml(version)} <span class="muted" style="font-weight:500;">· Remote Control</span></h1>
          <div class="subtitle">
            <span class="pill" id="modePill">mode: ${escapeHtml(toolMode)}</span>
            <span class="pill pill-violet" id="tunnelPill">tunnel: ${escapeHtml(tunnelProvider)} (${escapeHtml(tunnelState)})</span>
            <span class="pill" id="ssePill">SSE heartbeat: 25s</span>
            <span class="pill" id="veloPill">velo: ${velo?.alive ? "online" : "standby"}</span>
          </div>
        </div>
      </div>
      <div class="row">
        <span id="statusBadge" class="badge ${paused ? "badge-off" : "badge-on"}">
          <span class="dot ${paused ? "dot-r" : "dot-g"}"></span>${paused ? "PAUSED" : "ONLINE"}
        </span>
      </div>
    </header>

    <nav class="nav" role="tablist">
      <button class="nav-btn active" data-tab="overview">Resumen</button>
      <button class="nav-btn" data-tab="tools">Tools &amp; Bridges (8)</button>
      <button class="nav-btn" data-tab="sessions">Sesiones &amp; Clientes OAuth</button>
      <button class="nav-btn" data-tab="logs">Logs &amp; Auditoría</button>
    </nav>

    <!-- TAB 1: OVERVIEW -->
    <section id="tab-overview" class="panel">
      <div class="kpis">
        <div class="kpi"><span class="label">Uptime</span><span class="kpi-val" id="mUptime">${uptimeSec}s</span></div>
        <div class="kpi"><span class="label">Llamadas</span><span class="kpi-val" id="mCalls">${stats?.callsTotal ?? 0}</span></div>
        <div class="kpi"><span class="label">Latencia prom.</span><span class="kpi-val" id="mLatency">${stats?.avgLatencyMs ?? 0}ms</span></div>
        <div class="kpi"><span class="label">Errores</span><span class="kpi-val" id="mErrors">${stats?.callsError ?? 0}</span></div>
        <div class="kpi"><span class="label">Sesiones activas</span><span class="kpi-val" id="mSessions">${activeSessions}</span></div>
        <div class="kpi"><span class="label">Reconexiones túnel</span><span class="kpi-val" id="mReconnects">${tunnelReconnectCount}</span></div>
      </div>

      <div class="grid-2">
        <div class="card card-accent">
          <div class="row between">
            <span class="label">Endpoint MCP (Streamable HTTP)</span>
            <span class="pill pill-ok" id="tunnelHealthBadge">${escapeHtml(tunnelState)}</span>
          </div>
          <div id="mcpUrlText" class="mono" style="font-size:0.9rem;">${escapeHtml(mcpUrl)}</div>
          <div class="muted" id="tunnelMeta">Heartbeat SSE activo cada 25s · TTL de sesión 4h (LRU 64 max).</div>
          <div class="row">
            <button id="copyUrlBtn" class="btn-primary">Copiar URL</button>
            <button id="reconnectTunnelBtn">Reconectar túnel</button>
            <span id="actionFeedback" class="toast"></span>
          </div>
        </div>

        <div class="card">
          <div class="row between">
            <span class="label">Estabilidad &amp; Reconexiones</span>
            <button id="resetStatsBtn">Reiniciar métricas</button>
          </div>
          <div class="row between"><span class="muted">Streams abortados (cliente):</span><strong class="mono" id="mAborted">${stats?.abortedStreams ?? 0}</strong></div>
          <div class="row between"><span class="muted">Sesiones expiradas (404):</span><strong class="mono" id="mExpired">${stats?.expiredSessions ?? 0}</strong></div>
          <div class="row between"><span class="muted">Última herramienta:</span><strong class="mono" id="lastToolMeta">${stats?.lastToolLabel ? escapeHtml(stats.lastToolLabel) : "idle"}</strong></div>
          <div class="row between"><span class="muted">Último aviso túnel:</span><span class="muted mono" id="tunnelErrMeta">${tunnelLastError ? escapeHtml(tunnelLastError) : "sin errores"}</span></div>
        </div>
      </div>

      <div class="grid-3">
        <div class="card">
          <div class="label">Master Kill-Switch</div>
          <button id="togglePauseBtn" class="btn-wide ${paused ? "btn-primary" : "btn-danger"}">${paused ? "Reanudar acceso remoto" : "Pausar acceso remoto"}</button>
          <div class="muted">Bloquea al instante todas las llamadas MCP remotas (503) sin cerrar el túnel.</div>
        </div>

        <div class="card">
          <div class="label">OAuth 2.1 Pairing PIN</div>
          <div id="pinText" class="pin">${escapeHtml(pinDisplay)}</div>
          <div class="row between">
            <span id="pinCountdown" class="muted">--</span>
            <button id="rotatePinBtn">Rotar PIN</button>
          </div>
        </div>

        <div class="card">
          <div class="label">Política &amp; Servicios</div>
          <div class="row between">
            <span class="muted">Perfil remoto:</span>
            <select id="policySelect">
              <option value="readonly"${remotePolicy === "readonly" ? " selected" : ""}>readonly</option>
              <option value="balanced"${remotePolicy === "balanced" ? " selected" : ""}>balanced</option>
              <option value="full"${remotePolicy === "full" ? " selected" : ""}>full</option>
            </select>
          </div>
          <div class="row">
            <button id="toggleVeloBtn">Velo: --</button>
            <button id="toggleStreamBtn">Stream: --</button>
          </div>
        </div>
      </div>
    </section>

    <!-- TAB 2: TOOLS & BRIDGES -->
    <section id="tab-tools" class="panel hidden">
      <div class="card">
        <div class="row between">
          <div>
            <div class="label">External MCP Bridges (Roblox Studio &amp; Blender Python)</div>
            <div class="muted">Conexión STDIO bajo demanda hacia los servidores MCP oficiales instalados en Windows.</div>
          </div>
          <button id="reconnectAllBridgesBtn">Reconectar ambos</button>
        </div>
        <div id="bridgesGrid" class="grid-2"></div>
      </div>

      <div class="card">
        <div class="row between">
          <div>
            <div class="label">Dominios Core de Sakiro (6)</div>
            <div class="muted" id="tokenMeta">Los mismos 6 dominios locales están disponibles en remoto.</div>
          </div>
          <div class="row">
            <button id="showFullBtn" class="btn-primary">Full (6)</button>
            <button id="showCompactBtn">Compact (4)</button>
          </div>
        </div>
        <div id="fullDomainsGrid" class="grid-3"></div>
        <div id="compactToolsGrid" class="grid-3 hidden"></div>
      </div>
    </section>

    <!-- TAB 3: SESSIONS & CLIENTS -->
    <section id="tab-sessions" class="panel hidden">
      <div class="grid-2">
        <div class="card">
          <div class="row between">
            <div class="label">Sesiones MCP activas</div>
            <div class="row">
              <span class="muted" id="sessionsCountMeta">0</span>
              <button id="pruneIdleBtn">Limpiar inactivas</button>
            </div>
          </div>
          <div id="sessionsList" class="list"></div>
        </div>

        <div class="card">
          <div class="row between">
            <div class="label">Uso por herramienta</div>
            <span id="usageMeta" class="muted mono">0 tracked</span>
          </div>
          <div id="usageList" class="list"></div>
        </div>
      </div>

      <div class="card">
        <div class="row between">
          <div class="label">Clientes OAuth 2.1 emparejados</div>
          <div class="row">
            <span id="clientsCountMeta" class="muted">0 cliente(s)</span>
            <button id="revokeAllBtn" class="btn-danger">Revocar todos</button>
          </div>
        </div>
        <div id="clientsList" class="list"></div>
      </div>
    </section>

    <!-- TAB 4: LOGS & AUDIT -->
    <section id="tab-logs" class="panel hidden">
      <div class="card">
        <div class="row between">
          <div class="label">Logs en vivo (remote.log)</div>
          <div class="row">
            <input id="logFilter" type="search" placeholder="Filtrar tunnel, 404, aborted, error..." />
            <button id="refreshLogsBtn">Actualizar</button>
          </div>
        </div>
        <div id="logsList" class="list"></div>
      </div>

      <div class="card">
        <div class="row between">
          <div class="label">Audit Timeline (SHA-256 audit.jsonl)</div>
          <input id="auditFilter" type="search" placeholder="Filtrar acción, dominio, estado..." />
        </div>
        <div id="auditList" class="list"></div>
      </div>
    </section>
  </div>

  <script>
    const state = ${initialStateJson};
    const headers = () => ({
      "Content-Type": "application/json",
      "X-Sakiro-Admin-Token": state.adminToken,
      "X-Zulvako-Admin-Token": state.adminToken,
    });
    const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const fmtUptime = (sec) => {
      const s = Math.max(0, Math.floor(Number(sec || 0)));
      if (s < 60) return s + "s";
      const m = Math.floor(s / 60);
      if (m < 60) return m + "m " + (s % 60) + "s";
      return Math.floor(m / 60) + "h " + (m % 60) + "m";
    };
    const showToast = (msg) => {
      const el = document.getElementById("actionFeedback");
      el.textContent = msg;
      setTimeout(() => { if (el.textContent === msg) el.textContent = ""; }, 2600);
    };

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const target = btn.getAttribute("data-tab");
        document.querySelectorAll("section.panel").forEach((p) => p.classList.add("hidden"));
        document.getElementById("tab-" + target).classList.remove("hidden");
      });
    });

    function renderBridges() {
      const grid = document.getElementById("bridgesGrid");
      const ext = (state.capabilities && state.capabilities.externalMcps) || {};
      const entries = [
        { key: "RobloxStudio", label: "RobloxStudio MCP", desc: "StudioMCP.exe — exec_luau, editar scripts, instancias, capturas y playtest." },
        { key: "Blender", label: "Blender Python MCP", desc: "Blender Lab MCP (127.0.0.1:9876) — exec_python bpy/bmesh, escena y renders." },
      ];
      grid.innerHTML = entries.map((e) => {
        const info = ext[e.key] || {};
        const badgeCls = info.connected ? "pill-ok" : (info.available ? "pill-warn" : "pill-err");
        const statusTxt = info.connected ? ("conectado (" + (info.tools_count || 0) + " tools)") : (info.available ? "standby (lazy)" : "no encontrado");
        return '<div class="tool-card tool-bridge">' +
          '<div class="tool-head"><span>' + esc(e.label) + '</span><span class="pill ' + badgeCls + '">' + esc(statusTxt) + '</span></div>' +
          '<div class="muted">' + esc(e.desc) + '</div>' +
          (info.reason ? '<div class="muted" style="color:#fbbf24">' + esc(info.reason) + '</div>' : '') +
          '<div class="row"><button data-bridge="' + esc(e.key) + '">Conectar / Reconectar</button></div>' +
        '</div>';
      }).join("");
      grid.querySelectorAll("button[data-bridge]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const b = btn.getAttribute("data-bridge");
          btn.disabled = true;
          btn.textContent = "Conectando...";
          await fetch("/admin/bridges/reconnect", { method: "POST", headers: headers(), body: JSON.stringify({ bridge: b }) });
          await refreshStatus();
          showToast(b + " actualizado");
        });
      });
    }

    function renderTools() {
      const full = Array.isArray(state.fullDomains) ? state.fullDomains : [];
      const compact = Array.isArray(state.compactTools) ? state.compactTools : [];
      const ts = state.tokenStats || {};
      if (ts.reductionPct > 0) {
        document.getElementById("tokenMeta").textContent =
          "Modo full unificado (6 dominios). Compact opcional ahorra " + ts.reductionPct + "% (" + ts.compactChars + " vs " + ts.fullChars + " chars).";
      }
      document.getElementById("fullDomainsGrid").innerHTML = full.map((d) =>
        '<div class="tool-card">' +
          '<div class="tool-head"><span>' + esc(d.name) + '</span><span class="pill">' + esc(d.total_actions ?? 0) + ' acciones</span></div>' +
          '<div class="muted">' + esc(d.description) + '</div>' +
        '</div>'
      ).join("") || '<div class="muted">Sin dominios cargados.</div>';

      document.getElementById("compactToolsGrid").innerHTML = compact.map((t) =>
        '<div class="tool-card">' +
          '<div class="tool-head"><span>' + esc(t.name) + '</span><span class="pill pill-violet">compact</span></div>' +
          '<div class="muted">' + esc(t.description) + '</div>' +
        '</div>'
      ).join("") || '<div class="muted">Sin herramientas compactas.</div>';
    }

    function renderSessionsAndClients() {
      const sess = Array.isArray(state.sessions) ? state.sessions : [];
      document.getElementById("sessionsCountMeta").textContent = sess.length + " sesión(es)";
      document.getElementById("sessionsList").innerHTML = sess.length === 0
        ? '<div class="muted">No hay sesiones MCP activas.</div>'
        : sess.map((s) =>
            '<div class="item">' +
              '<span class="mono">' + esc(s.id) + '</span>' +
              '<span>' + esc(s.source || "unknown") + '</span>' +
              '<span class="muted mono">idle ' + esc(s.idleSec) + 's</span>' +
            '</div>'
          ).join("");

      const usage = Array.isArray(state.toolUsage) ? state.toolUsage : [];
      document.getElementById("usageMeta").textContent = usage.length + " tool(s)";
      document.getElementById("usageList").innerHTML = usage.length === 0
        ? '<div class="muted">Sin llamadas remotas todavía.</div>'
        : usage.map((u) => {
            const top = (u.topActions || []).map((a) => a.name + "(" + a.count + ")").join(", ");
            return '<div class="item">' +
              '<span class="mono"><strong>' + esc(u.tool) + '</strong></span>' +
              '<span>' + esc(u.calls) + ' call(s) · ' + esc(u.avgMs) + 'ms' + (top ? ' · ' + esc(top) : '') + '</span>' +
              '<span class="muted">' + (u.errors > 0 ? (u.errors + ' err') : 'OK') + '</span>' +
            '</div>';
          }).join("");

      const clientsArr = Array.isArray(state.clients) ? state.clients : [];
      document.getElementById("clientsCountMeta").textContent = clientsArr.length + " cliente(s)";
      const clist = document.getElementById("clientsList");
      if (clientsArr.length === 0) {
        clist.innerHTML = '<div class="muted">No hay clientes OAuth emparejados.</div>';
      } else {
        clist.innerHTML = clientsArr.map((c) => {
          const dt = c.lastUsedAt ? new Date(c.lastUsedAt).toISOString().slice(0, 16).replace("T", " ") : "--";
          return '<div class="item">' +
            '<span class="mono muted">' + esc(c.shortId || c.id) + '</span>' +
            '<span><strong>' + esc(c.clientName || "MCP Client") + '</strong> · ' + (c.hasActiveToken ? "token activo" : "revocado") + ' · ' + esc(dt) + '</span>' +
            '<button class="btn-danger" data-revoke-id="' + esc(c.id) + '">Revocar</button>' +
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
    }

    function renderLogsAndAudit() {
      const lq = String(document.getElementById("logFilter").value || "").trim().toLowerCase();
      const logs = (state.recentLogs || []).filter((l) => !lq || String(l).toLowerCase().includes(lq));
      document.getElementById("logsList").innerHTML = logs.length === 0
        ? '<div class="muted">Sin entradas de log coincidentes.</div>'
        : logs.map((l) => {
            const low = String(l).toLowerCase();
            const cls = /error|fatal|404|401|500|502/.test(low) ? "log-err"
              : /warn|abort|reconnect|expir/.test(low) ? "log-warn"
              : /connected|initialize|-> 200/.test(low) ? "log-ok" : "";
            return '<div class="log-line ' + cls + '">' + esc(l) + '</div>';
          }).join("");

      const aq = String(document.getElementById("auditFilter").value || "").trim().toLowerCase();
      const audit = (state.auditEvents || []).filter((ev) => !aq || (ev.action + " " + ev.domain + " " + ev.summary + " " + ev.risk).toLowerCase().includes(aq));
      document.getElementById("auditList").innerHTML = audit.length === 0
        ? '<div class="muted">Sin eventos de auditoría coincidentes.</div>'
        : audit.map((ev) =>
            '<div class="item">' +
              '<span class="mono muted">' + esc(String(ev.ts || "").replace("T", " ").slice(0, 19)) + '</span>' +
              '<span><span class="dot ' + (ev.ok ? "dot-g" : "dot-r") + '" style="margin-right:6px;"></span><strong>' + esc(ev.domain ? ev.domain + "." : "") + esc(ev.action) + '</strong> ' + esc(ev.summary) + '</span>' +
              '<span class="muted">' + esc(ev.risk || "") + '</span>' +
            '</div>'
          ).join("");
    }

    function render() {
      const badge = document.getElementById("statusBadge");
      badge.innerHTML = '<span class="dot ' + (state.paused ? "dot-r" : "dot-g") + '"></span>' + (state.paused ? "PAUSED" : "ONLINE");
      badge.className = "badge " + (state.paused ? "badge-off" : "badge-on");

      const tState = String(state.tunnelState || "local");
      const tBadge = document.getElementById("tunnelHealthBadge");
      tBadge.textContent = tState;
      tBadge.className = "pill " + (tState === "connected" ? "pill-ok" : (tState === "reconnecting" ? "pill-warn" : (tState === "error" ? "pill-err" : "")));

      document.getElementById("modePill").textContent = "mode: " + (state.toolMode || "full");
      document.getElementById("tunnelPill").textContent = "tunnel: " + (state.tunnelProvider || "none") + " (" + tState + ")";
      document.getElementById("veloPill").textContent = "velo: " + (state.velo && state.velo.alive ? "online" : "standby");
      document.getElementById("mcpUrlText").textContent = state.mcpUrl || "";

      const st = state.stats || {};
      document.getElementById("mUptime").textContent = fmtUptime(state.uptimeSec);
      document.getElementById("mCalls").textContent = String(st.callsTotal ?? 0);
      document.getElementById("mLatency").textContent = String(st.avgLatencyMs ?? 0) + "ms";
      document.getElementById("mErrors").textContent = String(st.callsError ?? 0);
      document.getElementById("mSessions").textContent = String(state.activeSessions ?? 0);
      document.getElementById("mReconnects").textContent = String(state.tunnelReconnectCount ?? 0);
      document.getElementById("mAborted").textContent = String(st.abortedStreams ?? 0);
      document.getElementById("mExpired").textContent = String(st.expiredSessions ?? 0);
      document.getElementById("lastToolMeta").textContent = st.lastToolLabel || "idle";
      document.getElementById("tunnelErrMeta").textContent = state.tunnelLastError || "sin errores";

      const pBtn = document.getElementById("togglePauseBtn");
      pBtn.textContent = state.paused ? "Reanudar acceso remoto" : "Pausar acceso remoto";
      pBtn.className = "btn-wide " + (state.paused ? "btn-primary" : "btn-danger");

      document.getElementById("pinText").textContent = state.pinDisplay || "------";
      document.getElementById("policySelect").value = state.remotePolicy || "balanced";

      const vcfg = (state.velo && state.velo.config) || {};
      document.getElementById("toggleVeloBtn").textContent = "Velo: " + (vcfg.pulse_x_enabled !== false ? "ON" : "OFF");
      document.getElementById("toggleStreamBtn").textContent = "Stream: " + (state.liveStream && state.liveStream.enabled ? "ON" : "OFF");

      renderBridges();
      renderTools();
      renderSessionsAndClients();
      renderLogsAndAudit();
    }

    function updateCountdown() {
      const el = document.getElementById("pinCountdown");
      if (!state.expiresAt) { el.textContent = "PIN inactivo"; return; }
      const left = Math.max(0, Math.ceil((state.expiresAt - Date.now()) / 1000));
      el.textContent = left > 0 ? ("Expira en " + left + "s") : "PIN expirado";
    }

    async function refreshStatus() {
      const res = await fetch("/admin/status", { headers: headers() });
      if (!res.ok) return;
      const d = await res.json();
      Object.assign(state, {
        paused: Boolean(d.paused),
        remotePolicy: d.remotePolicy || state.remotePolicy,
        activeSessions: d.activeSessions ?? 0,
        sessions: Array.isArray(d.sessions) ? d.sessions : state.sessions,
        toolMode: d.toolMode || state.toolMode,
        mcpUrl: d.publicUrl ? (String(d.publicUrl).replace(/\\/+$/, "") + "/mcp") : state.mcpUrl,
        compactTools: Array.isArray(d.compactTools) ? d.compactTools : state.compactTools,
        fullDomains: Array.isArray(d.fullDomains) ? d.fullDomains : state.fullDomains,
        toolUsage: Array.isArray(d.toolUsage) ? d.toolUsage : state.toolUsage,
        tokenStats: d.tokenStats || state.tokenStats,
        pinDisplay: d.pinInfo?.active ? d.pinInfo.pin : "------",
        expiresAt: d.pinInfo?.expiresAt || 0,
        auditEvents: Array.isArray(d.auditEvents) ? d.auditEvents : state.auditEvents,
        recentLogs: Array.isArray(d.recentLogs) ? d.recentLogs : state.recentLogs,
        tunnelProvider: d.tunnelProvider || state.tunnelProvider,
        tunnelState: d.tunnelState || state.tunnelState,
        tunnelLastError: d.tunnelLastError || "",
        tunnelReconnectCount: d.tunnelReconnectCount ?? state.tunnelReconnectCount,
        uptimeSec: typeof d.uptimeSec === "number" ? d.uptimeSec : state.uptimeSec,
        stats: d.stats || state.stats,
        capabilities: d.capabilities || state.capabilities,
        clients: Array.isArray(d.clients) ? d.clients : state.clients,
        velo: d.velo || state.velo,
        liveStream: d.liveStream || state.liveStream,
      });
      render();
      updateCountdown();
    }

    document.getElementById("copyUrlBtn").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(state.mcpUrl);
        showToast("URL copiada");
      } catch {
        showToast("Usa Ctrl+C");
      }
    });
    document.getElementById("reconnectTunnelBtn").addEventListener("click", async () => {
      showToast("Reconectando túnel...");
      const r = await fetch("/admin/tunnel/reconnect", { method: "POST", headers: headers(), body: "{}" });
      const j = await r.json().catch(() => ({}));
      await refreshStatus();
      showToast(j.ok ? "Túnel conectado" : ("Aviso: " + (j.warning || j.error || "sin controlador")));
    });
    document.getElementById("resetStatsBtn").addEventListener("click", async () => {
      await fetch("/admin/stats/reset", { method: "POST", headers: headers(), body: "{}" });
      await refreshStatus();
      showToast("Métricas reiniciadas");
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
    document.getElementById("toggleVeloBtn").addEventListener("click", async () => {
      const vcfg = (state.velo && state.velo.config) || {};
      const nextOn = vcfg.pulse_x_enabled === false;
      await fetch("/admin/pulse/toggle", { method: "POST", headers: headers(), body: JSON.stringify({ pulse_x_enabled: nextOn, stop_daemon: !nextOn, start_daemon: nextOn }) });
      await refreshStatus();
    });
    document.getElementById("toggleStreamBtn").addEventListener("click", async () => {
      const curOn = Boolean(state.liveStream && state.liveStream.enabled);
      await fetch("/admin/stream/toggle", { method: "POST", headers: headers(), body: JSON.stringify({ enabled: !curOn }) });
      await refreshStatus();
    });
    document.getElementById("reconnectAllBridgesBtn").addEventListener("click", async () => {
      showToast("Reconectando bridges...");
      await fetch("/admin/bridges/reconnect", { method: "POST", headers: headers(), body: JSON.stringify({ bridge: "all" }) });
      await refreshStatus();
      showToast("Bridges actualizados");
    });
    document.getElementById("pruneIdleBtn").addEventListener("click", async () => {
      const r = await fetch("/admin/sessions/prune", { method: "POST", headers: headers(), body: "{}" });
      const j = await r.json().catch(() => ({}));
      await refreshStatus();
      showToast("Sesiones limpiadas: " + (j.removed ?? 0));
    });
    document.getElementById("showFullBtn").addEventListener("click", () => {
      document.getElementById("fullDomainsGrid").classList.remove("hidden");
      document.getElementById("compactToolsGrid").classList.add("hidden");
      document.getElementById("showFullBtn").classList.add("btn-primary");
      document.getElementById("showCompactBtn").classList.remove("btn-primary");
    });
    document.getElementById("showCompactBtn").addEventListener("click", () => {
      document.getElementById("compactToolsGrid").classList.remove("hidden");
      document.getElementById("fullDomainsGrid").classList.add("hidden");
      document.getElementById("showCompactBtn").classList.add("btn-primary");
      document.getElementById("showFullBtn").classList.remove("btn-primary");
    });
    document.getElementById("logFilter").addEventListener("input", renderLogsAndAudit);
    document.getElementById("auditFilter").addEventListener("input", renderLogsAndAudit);
    document.getElementById("refreshLogsBtn").addEventListener("click", refreshStatus);

    render();
    updateCountdown();
    setInterval(updateCountdown, 1000);
    setInterval(refreshStatus, 4000);
  </script>
</body>
</html>`;
}
