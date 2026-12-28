/**
 * SAKIRO — REMOTE LOG & AUDIT READERS + MINIMAL LOOPBACK /ui STATUS PAGE
 * The full interactive operator console now runs natively in the terminal (`src/remote/tui/sakiro-tui.mjs`).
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

export function readRecentAuditEvents(limit = 25) {
  try {
    const filePath = getAuditFilePath();
    if (!fs.existsSync(filePath)) return [];
    const lines = fs.readFileSync(filePath, "utf8").trim().split(/\r?\n/).filter(Boolean);
    const events = [];
    for (const line of lines.slice(-Math.max(1, limit)).reverse()) {
      try {
        const raw = JSON.parse(line);
        if (!raw || typeof raw !== "object") continue;
        events.push({
          ts: String(raw.ts || raw.timestamp || raw.time || ""),
          action: String(raw.action || raw.operation || raw.tool || raw.event || "event"),
          domain: String(raw.domain || raw.category || ""),
          ok: typeof raw.ok === "boolean" ? raw.ok : raw.outcome !== "error" && raw.outcome !== "remote_blocked",
          risk: String(raw.risk || raw.level || ""),
          summary: redactLine(raw.summary || raw.message || raw.reason || raw.error || "").slice(0, 180),
        });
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
  version = "4.4.0",
  tunnelProvider = "none",
  tunnelState = "local",
} = {}) {
  const mcpUrl = `${(publicUrl || `http://127.0.0.1:${port}`).replace(/\/+$/, "")}/mcp`;
  const summary = {
    service: "Sakiro",
    version,
    status: paused ? "PAUSED" : "ONLINE",
    remotePolicy,
    activeSessions,
    tunnel: `${tunnelProvider} (${tunnelState})`,
    mcpUrl,
    note: "La consola web fue reemplazada por la terminal nativa de Sakiro (`npm run remote`).",
    adminApi: "/admin/status (requiere X-Sakiro-Admin-Token loopback)",
    adminToken,
  };
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"/><title>Sakiro v${escapeHtml(version)}</title></head><body style="background:#07090e;color:#e2e8f0;font-family:monospace;padding:24px;"><h2>Sakiro v${escapeHtml(version)} — Remote Terminal (Clientes OAuth 2.1)</h2><p>El dashboard web fue retirado. Controla Tailscale, bridges, sesiones y OAuth desde la terminal: <code>npm run remote</code>.</p><pre>${escapeHtml(JSON.stringify(summary, null, 2))}</pre></body></html>`;
}
