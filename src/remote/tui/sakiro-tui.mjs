/**
 * SAKIRO — DEDICATED TAILSCALE-CONNECTED REMOTE TERMINAL TUI
 * Zero-dependency, flicker-free interactive console for Sakiro Remote MCP Gateway.
 * Supports ANSI TTY rendering, --plain, NO_COLOR, and non-blocking Tailscale live probe.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { formatDuration, redactTerminalText, shouldUseColor } from "../../cli/terminal-ui.mjs";

const execFileAsync = promisify(execFile);

const ANSI = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  cyan: "\x1b[36m",
  magenta: "\x1b[35m",
  gray: "\x1b[90m",
  white: "\x1b[97m",
};

export async function probeTailscaleStatus({ timeoutMs = 2500 } = {}) {
  try {
    const { stdout } = await execFileAsync("tailscale", ["status", "--json"], {
      timeout: timeoutMs,
      windowsHide: true,
    });
    const ts = JSON.parse(stdout || "{}");
    const ips = Array.isArray(ts?.Self?.TailscaleIPs) ? ts.Self.TailscaleIPs : [];
    return {
      available: true,
      online: Boolean(ts?.Self?.Online),
      dnsName: String(ts?.Self?.DNSName || "").replace(/\.$/, ""),
      ip: ips[0] || "",
      backendState: String(ts?.BackendState || "unknown"),
    };
  } catch {
    return {
      available: false,
      online: false,
      dnsName: "",
      ip: "",
      backendState: "unavailable",
    };
  }
}

export function renderSakiroTuiFrame(snapshot = {}, { plain = false, color = true, width = 78 } = {}) {
  const useColor = !plain && Boolean(color);
  const paint = (code, text) => (useColor ? `${code}${text}${ANSI.reset}` : String(text ?? ""));
  const w = Math.max(60, Math.min(96, Number(width) || 78));
  const inner = w - 2;
  const lineTop = useColor ? paint(ANSI.gray, `┌${"─".repeat(inner)}┐`) : `+${"-".repeat(inner)}+`;
  const lineMid = useColor ? paint(ANSI.gray, `├${"─".repeat(inner)}┤`) : `+${"-".repeat(inner)}+`;
  const lineBot = useColor ? paint(ANSI.gray, `└${"─".repeat(inner)}┘`) : `+${"-".repeat(inner)}+`;

  const version = snapshot.version || "4.4.0";
  const paused = Boolean(snapshot.paused);
  const statusBadge = paused
    ? paint(ANSI.yellow + ANSI.bold, "● PAUSED")
    : paint(ANSI.green + ANSI.bold, "● ONLINE");
  const policy = snapshot.remotePolicy || "balanced";
  const mode = snapshot.toolMode || "full";
  const toolCount = snapshot.toolCount || (mode === "cloudflare" ? 2 : mode === "compact" ? 4 : 8);
  const uptime = formatDuration(snapshot.uptimeSec || 0);

  const ts = snapshot.tailscale || { available: false, backendState: "probing" };
  const tunnelState = snapshot.tunnelState || "local";
  const tunnelColor =
    tunnelState === "connected" ? ANSI.green : tunnelState === "reconnecting" ? ANSI.yellow : ANSI.red;
  const tsNode = ts.available
    ? `${ts.dnsName || "tailnet"} (${ts.ip || "no-ip"}) · ${ts.backendState}`
    : "tailscale CLI no detectado";

  const stats = snapshot.stats || {};
  const pinInfo = snapshot.pinInfo || {};
  const pinText = pinInfo.active && pinInfo.pin ? `${pinInfo.pin} (${pinInfo.expiresInSec || 0}s)` : "inactivo (emparejado)";

  const ext = snapshot.externalMcps || {};
  const bridgeBadge = (key) => {
    const b = ext[key];
    if (!b) return paint(ANSI.gray, `${key}: off`);
    if (b.connected) return paint(ANSI.green, `${key}: connected(${b.tools_count || 0})`);
    if (b.available) return paint(ANSI.yellow, `${key}: standby`);
    return paint(ANSI.red, `${key}: missing`);
  };
  const veloBadge = snapshot.veloAlive
    ? paint(ANSI.green, "Velo: headless OK")
    : paint(ANSI.yellow, "Velo: standby");

  const events = Array.isArray(snapshot.events) ? snapshot.events.slice(-8) : [];
  const row = (label, value) => `  ${paint(ANSI.gray, label.padEnd(14))} ${value}`;
  const secTitle = (t) => `  ${paint(ANSI.cyan + ANSI.bold, t)}`;

  const lines = [
    lineTop,
    `  ${paint(ANSI.bold + ANSI.cyan, `SAKIRO v${version}`)} ${paint(ANSI.gray, "· REMOTE TERMINAL")}   ${statusBadge}   ${paint(ANSI.gray, `policy=${policy} · ${mode}(${toolCount}) · up ${uptime}`)}`,
    lineMid,
    secTitle("TAILSCALE & CONNECTION"),
    row("Endpoint", paint(ANSI.cyan, snapshot.mcpUrl || "http://127.0.0.1:8765/mcp")),
    row("Tailnet", tsNode),
    row("Tunnel", `${paint(tunnelColor + ANSI.bold, tunnelState)} (${snapshot.tunnelProvider || "none"}) · reconnects=${snapshot.tunnelReconnectCount || 0} · SSE=25s`),
    row("Sessions", `${snapshot.activeSessions || 0} / 64 LRU (4h TTL) · OAuth PIN: ${paint(ANSI.white + ANSI.bold, pinText)}`),
    row("Metrics", `calls=${stats.callsTotal || 0} · avg=${stats.avgLatencyMs || 0}ms · err=${stats.callsError || 0} · aborted=${stats.abortedStreams || 0} · exp404=${stats.expiredSessions || 0} · probes=${stats.blockedProbes || 0}`),
    lineMid,
    secTitle("TOOLS & BRIDGES"),
    row("Core (6)", "Workspace · Shell · Machine · Browser · Runner · Guide"),
    row("Native", `${veloBadge} · ${bridgeBadge("RobloxStudio")} · ${bridgeBadge("Blender")}`),
    lineMid,
    secTitle("LIVE ACTIVITY"),
  ];

  if (events.length === 0) {
    lines.push(`  ${paint(ANSI.gray, "  esperando actividad remota...")}`);
  } else {
    for (const ev of events) {
      const clean = redactTerminalText(String(ev)).slice(0, inner - 2);
      const low = clean.toLowerCase();
      const col = /error|fatal|404|401|500|503/.test(low)
        ? ANSI.red
        : /warn|abort|reconnect|paused|expir/.test(low)
        ? ANSI.yellow
        : /connected|initialize|ok|ready|rotated|pruned/.test(low)
        ? ANSI.green
        : ANSI.gray;
      lines.push(`  ${paint(col, clean)}`);
    }
  }

  if (snapshot.notice) {
    lines.push(lineMid);
    lines.push(`  ${paint(ANSI.yellow + ANSI.bold, ">>")} ${paint(ANSI.white, redactTerminalText(snapshot.notice).slice(0, inner - 4))}`);
  }

  lines.push(lineMid);
  lines.push(
    `  ${paint(ANSI.bold, "[P]")}Pause  ${paint(ANSI.bold, "[C]")}Copy URL  ${paint(ANSI.bold, "[T]")}Tailscale  ${paint(ANSI.bold, "[B]")}Bridges  ${paint(ANSI.bold, "[R]")}PIN  ${paint(ANSI.bold, "[M]")}Policy  ${paint(ANSI.bold, "[X]")}Prune  ${paint(ANSI.bold, "[Q]")}Quit`
  );
  lines.push(lineBot);

  return lines.join("\n");
}

export function createSakiroTui({
  getSnapshot,
  plain = false,
  json = false,
  stream = process.stdout,
  pollTailscaleMs = 10_000,
  refreshMs = 2_000,
} = {}) {
  const color = shouldUseColor({ plain, json, stream });
  let tailscale = { available: false, online: false, dnsName: "", ip: "", backendState: "probing" };
  let events = [];
  let notice = "";
  let noticeTimer = null;
  let tsTimer = null;
  let uiTimer = null;
  let stopped = false;

  const pushEvent = (msg) => {
    const stamp = new Date().toLocaleTimeString([], { hour12: false });
    events.push(`${stamp}  ${redactTerminalText(String(msg || ""))}`);
    if (events.length > 8) events = events.slice(-8);
  };

  const setNotice = (msg, ttlMs = 3500) => {
    notice = String(msg || "");
    if (noticeTimer) clearTimeout(noticeTimer);
    if (notice && ttlMs > 0) {
      noticeTimer = setTimeout(() => {
        notice = "";
        if (!stopped && stream?.isTTY && !plain && !json) render(true);
      }, ttlMs);
      noticeTimer.unref?.();
    }
  };

  const refreshTailscale = async () => {
    if (stopped) return;
    tailscale = await probeTailscaleStatus({ timeoutMs: 2500 });
  };

  const render = (clear = true) => {
    if (json || stopped) return;
    const base = typeof getSnapshot === "function" ? getSnapshot() : {};
    const frame = renderSakiroTuiFrame(
      { ...base, tailscale, events, notice },
      { plain, color, width: Math.min(92, Number(stream?.columns || 80) - 2) }
    );
    if (clear && stream?.isTTY && !plain) {
      stream.write("\x1b[2J\x1b[H" + frame + "\n");
    } else {
      stream.write(frame + "\n");
    }
  };

  const start = async () => {
    if (json) return;
    await refreshTailscale();
    render(Boolean(stream?.isTTY && !plain));
    tsTimer = setInterval(() => {
      refreshTailscale().catch(() => {});
    }, pollTailscaleMs);
    tsTimer.unref?.();
    if (stream?.isTTY && !plain) {
      uiTimer = setInterval(() => render(true), refreshMs);
      uiTimer.unref?.();
    }
  };

  const stop = () => {
    stopped = true;
    if (tsTimer) clearInterval(tsTimer);
    if (uiTimer) clearInterval(uiTimer);
    if (noticeTimer) clearTimeout(noticeTimer);
    tsTimer = null;
    uiTimer = null;
    noticeTimer = null;
  };

  return { start, stop, render, pushEvent, setNotice, refreshTailscale, getTailscale: () => tailscale };
}
