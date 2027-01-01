#!/usr/bin/env node
/**
 * SAKIRO (by Saniko) — REMOTE GATEWAY CLI v2.0.0 (`sakiro remote`)
 * Minimalist 7-line Clack-style UI:
 * - Routes 100% of verbose HTTP/MCP/tunnel/debug logs strictly to rotating
 *   %LOCALAPPDATA%\SakiroHost\logs\remote.log (2 MB max, 3 rotated files: .1/.2/.3).
 * - Preserves NO_COLOR, --plain, --json (pure JSON on stdout), and all gateway flags.
 * - Interactive TTY hotkeys (4 essential keys): P pause/resume, C copy URL, U /ui, Q/Ctrl+C exit.
 */
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { RemoteGateway } from "./remote-gateway.mjs";
import { resolveBinaryPath, startResilientTunnel } from "./tunnel-adapter.mjs";
import { OAuthStore } from "./oauth-store.mjs";
import { callVeloService, ensureVeloService, notifyHudStateBestEffort } from "../plus/velo-domain.mjs";
import { createUi, redactTerminalText } from "../cli/terminal-ui.mjs";
import { createSakiroTui } from "./tui/sakiro-tui.mjs";
import { VERSION } from "../../host/src/version.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..", "..");
const SHUNX_EXE = path.join(ROOT_DIR, "services", "velo-service", "bin", "publish", "SakiroVelo.exe");
const LEGACY_PULSE_EXE = path.join(ROOT_DIR, "services", "velo-service", "bin", "publish", "SakiroVelo.exe");
const LOG_DIR = path.join(process.env.LOCALAPPDATA || os.tmpdir(), "SakiroHost", "logs");
const LOG_FILE = path.join(LOG_DIR, "remote.log");
const MAX_LOG_BYTES = 2 * 1024 * 1024;
const MAX_ROTATED_FILES = 3;

function resolveShunxExe() {
  if (fs.existsSync(SHUNX_EXE)) return SHUNX_EXE;
  if (fs.existsSync(LEGACY_PULSE_EXE)) return LEGACY_PULSE_EXE;
  return SHUNX_EXE;
}

function rotateLogsIfNeeded() {
  if (!fs.existsSync(LOG_FILE)) return;
  const stat = fs.statSync(LOG_FILE);
  if (stat.size < MAX_LOG_BYTES) return;
  for (let i = MAX_ROTATED_FILES; i >= 1; i--) {
    const src = i === 1 ? LOG_FILE : `${LOG_FILE}.${i - 1}`;
    const dst = `${LOG_FILE}.${i}`;
    try {
      if (i === MAX_ROTATED_FILES && fs.existsSync(dst)) fs.unlinkSync(dst);
      if (fs.existsSync(src)) fs.renameSync(src, dst);
    } catch {}
  }
}

function appendLogFile(line) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    rotateLogsIfNeeded();
    fs.appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${redactTerminalText(line)}\n`, "utf8");
  } catch {}
}

function parseArgs(argv) {
  const opts = {
    tunnel: "auto",
    tray: false,
    checkOnly: false,
    json: false,
    plain: false,
    interactive: true,
    verbose: false,
    port: undefined,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--port" && argv[i + 1]) {
      const v = argv[++i];
      opts.port = v === "auto" ? 0 : Number(v);
    } else if (a === "--public-url" && argv[i + 1]) opts.publicUrl = argv[++i];
    else if (a === "--policy" && argv[i + 1]) opts.remotePolicy = argv[++i];
    else if (a === "--tool-mode" && argv[i + 1]) opts.toolMode = argv[++i];
    else if (a === "--tunnel" && argv[i + 1]) opts.tunnel = argv[++i];
    else if (a === "--local-only") opts.tunnel = "none";
    else if (a === "--tray") opts.tray = true;
    else if (a === "--no-tray") opts.tray = false;
    else if (a === "--new-pin") opts.forceNewPin = true;
    else if (a === "--check-only") opts.checkOnly = true;
    else if (a === "--json") opts.json = true;
    else if (a === "--plain") opts.plain = true;
    else if (a === "--no-interactive") opts.interactive = false;
    else if (a === "--verbose" || a === "-v") opts.verbose = true;
  }
  return opts;
}

function probePortBind(port, host) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", (err) => resolve({ free: false, code: err?.code || "IN_USE" }));
    srv.listen(port, host, () => {
      const addr = srv.address();
      srv.close(() => resolve({ free: true, port: addr && typeof addr === "object" ? addr.port : port }));
    });
  });
}

export async function checkPortFree(port) {
  const [v4, v6] = await Promise.all([
    probePortBind(port, "127.0.0.1"),
    probePortBind(port, "::1").catch(() => ({ free: true })),
  ]);
  if (v4.free && v6.free) return { free: true, state: "free", port };
  try {
    const ctrl = new AbortController();
    const tm = setTimeout(() => ctrl.abort(), 700);
    tm.unref?.();
    const res = await fetch(`http://127.0.0.1:${port}/`, { signal: ctrl.signal });
    clearTimeout(tm);
    const json = await res.json().catch(() => null);
    if (json?.service === "sakiro-remote" || json?.service === "zulvako-remote") {
      return { free: false, state: "sakiro_active", code: "SAKIRO_ALREADY_RUNNING" };
    }
  } catch {}
  return { free: false, state: "foreign_in_use", code: v4.code || v6.code || "EADDRINUSE" };
}

async function copyToClipboard(text) {
  if (process.platform !== "win32") return false;
  return new Promise((resolve) => {
    try {
      const child = spawn("clip.exe", [], { windowsHide: true, stdio: ["pipe", "ignore", "ignore"] });
      child.once("error", () => resolve(false));
      child.once("close", (code) => resolve(code === 0));
      child.stdin.write(String(text || ""));
      child.stdin.end();
    } catch {
      resolve(false);
    }
  });
}

function openUrlInBrowser(url) {
  if (process.platform !== "win32") return;
  try {
    const child = spawn("cmd.exe", ["/c", "start", "", String(url)], { detached: true, stdio: "ignore", windowsHide: true });
    child.unref();
  } catch {}
}

async function syncTrayBestEffort(payload) {
  try {
    await callVeloService("/tray/remote", payload, 4000);
  } catch {}
}

function resolveEnvToolMode(opts) {
  return (
    opts.toolMode ||
    process.env.SAKIRO_REMOTE_TOOL_MODE ||
    process.env.ZULVAKO_REMOTE_TOOL_MODE ||
    "full"
  );
}

function resolveEnvPolicy(opts) {
  return opts.remotePolicy || process.env.SAKIRO_REMOTE_POLICY || process.env.ZULVAKO_REMOTE_POLICY || "balanced";
}

function resolveEnvSecurity() {
  return process.env.SAKIRO_SECURITY_PROFILE || process.env.ZULVAKO_SECURITY_PROFILE || "personal";
}

export async function runPreflight(opts = {}) {
  const port =
    opts.port !== undefined && opts.port > 0
      ? opts.port
      : Number(process.env.SAKIRO_REMOTE_PORT || process.env.ZULVAKO_REMOTE_PORT || 8765);
  const exePath = resolveShunxExe();
  const shunxExists = fs.existsSync(exePath);
  const [portStatus, shunxHealth] = await Promise.all([
    opts.port === 0 ? Promise.resolve({ free: true, port: 0 }) : checkPortFree(port),
    shunxExists ? callVeloService("/health", {}, 1500).catch(() => null) : Promise.resolve(null),
  ]);

  const tsBin = resolveBinaryPath("tailscale");
  const cfBin = resolveBinaryPath("cloudflared");
  const ngBin = resolveBinaryPath("ngrok");
  const store = new OAuthStore();
  const paired = store.getPairedStats();

  const checks = [
    {
      id: "node",
      label: "Node.js",
      status: Number(process.versions.node.split(".")[0]) >= 22 ? "OK" : "FAIL",
      detail: `v${process.versions.node}`,
      fix: "Instala Node.js >= 22.0.0",
    },
    {
      id: "shunx_exe",
      label: "ShunX Binary",
      status: shunxExists ? "OK" : "WARN",
      detail: shunxExists ? path.basename(exePath) : "no encontrado en bin/publish",
      fix: "Publica services/velo-service para win-x64",
    },
    {
      id: "shunx_health",
      label: "ShunX Daemon",
      status: shunxHealth?.ok ? "OK" : "WARN",
      detail: shunxHealth?.ok
        ? `activo v${shunxHealth.version} (75 FPS)`
        : "apagado (auto-arranca al usar desktop.*)",
      fix: "Inicia con: sakiro shunx start",
    },
    {
      id: "port",
      label: `Puerto Local ${port}`,
      status: portStatus.free ? "OK" : "WARN",
      detail: portStatus.free
        ? "disponible (IPv4 + IPv6)"
        : portStatus.state === "sakiro_active"
        ? `gateway Sakiro ya activo en :${port} (usa --port auto para segunda instancia)`
        : `ocupado por otro proceso (${portStatus.code}) — usa --port auto`,
      fix: "sakiro remote --port auto",
    },
    {
      id: "tunnel",
      label: "Túneles HTTPS",
      status: tsBin || cfBin || ngBin || opts.publicUrl ? "OK" : "WARN",
      detail:
        [
          tsBin ? "tailscale" : null,
          cfBin ? "cloudflared" : null,
          ngBin ? "ngrok" : null,
          opts.publicUrl ? "public-url" : null,
        ]
          .filter(Boolean)
          .join(", ") || "ninguno en PATH (solo modo local)",
      fix: "Instala Tailscale o cloudflared",
    },
    {
      id: "oauth_vault",
      label: "Conexiones OAuth",
      status: "OK",
      detail: `${paired.uniqueDevicesCount ?? paired.activeClientsCount ?? 0} dispositivo(s) activo(s) (${paired.activeTokensCount} token(s) vigentes)`,
    },
    {
      id: "policies",
      label: "Políticas MCP",
      status: "OK",
      detail: `mode=${resolveEnvToolMode(opts)} | remote=${resolveEnvPolicy(opts)} | sec=${resolveEnvSecurity()}`,
    },
  ];

  const hasFail = checks.some((c) => c.status === "FAIL");
  return { ok: !hasFail, version: VERSION, logFile: LOG_FILE, checks };
}

function printPreflight(res, ui) {
  const rows = res.checks.map((c) => {
    const icon = c.status === "OK" ? ui.ok("●") : c.status === "WARN" ? ui.warn("●") : ui.err("●");
    return [c.label, `${icon} ${c.detail}`];
  });
  console.log(
    ui.clack({
      title: `Sakiro v${res.version}`,
      subtitle: "Preflight Remoto",
      rows,
      footer: res.ok ? "Resultado: OK" : "Resultado: FAIL",
    })
  );
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const ui = createUi({ plain: opts.plain, json: opts.json });

  if (opts.checkOnly) {
    const pre = await runPreflight(opts);
    if (opts.json) console.log(JSON.stringify(pre, null, 2));
    else printPreflight(pre, ui);
    process.exit(pre.ok ? 0 : 1);
  }

  let tui = null;
  const gw = new RemoteGateway({
    port: opts.port,
    publicUrl: opts.publicUrl,
    remotePolicy: opts.remotePolicy,
    toolMode: opts.toolMode,
    forceNewPin: opts.forceNewPin,
    verbose: true,
    onLog: (line) => {
      // Strictly route all verbose HTTP/MCP/tunnel/debug logs to rotating remote.log
      appendLogFile(line);
      tui?.pushEvent(line);
    },
    onPinIssued: (pinInfo) => {
      appendLogFile(`[oauth] Nuevo Pairing PIN emitido (expira en ${pinInfo.expiresInSec}s)`);
      tui?.pushEvent(`OAuth PIN rotado (${pinInfo.expiresInSec}s)`);
      if (info?.pin !== undefined) {
        info.pin = pinInfo.pin;
        info.pinExpiresInSec = pinInfo.expiresInSec;
      }
      tui?.render(true);
    },
  });

  let info;
  try {
    info = await gw.start();
  } catch (err) {
    appendLogFile(`[fatal] No se pudo iniciar RemoteGateway: ${err?.message || err}`);
    if (err?.code === "EADDRINUSE") {
      if (opts.json) {
        console.log(JSON.stringify({ ok: false, error: "EADDRINUSE", hint: "sakiro remote --port auto" }));
      } else {
        console.error(`${ui.err("[FAIL]")} Puerto ocupado. Reintenta con: ${ui.accent("sakiro remote --port auto")}`);
      }
      process.exit(1);
    }
    throw err;
  }

  const veloSt = await ensureVeloService().catch(() => null);
  gw.pulseXAlive = Boolean(veloSt?.ok);

  const getMcpUrl = () => `${gw.getPublicBaseUrl()}/mcp`;
  const effMode = resolveEnvToolMode(opts);
  const toolCount = effMode === "cloudflare" ? 2 : effMode === "full" ? 8 : 4;

  tui = createSakiroTui({
    plain: opts.plain,
    json: opts.json,
    getSnapshot: () => {
      const avgLatencyMs = gw.stats.callsTotal > 0 ? Math.round(gw.stats.totalLatencyMs / gw.stats.callsTotal) : 0;
      const rawPin = gw.store.getActivePinInfo();
      return {
        version: VERSION,
        paused: gw.paused,
        remotePolicy: gw.remotePolicy,
        toolMode: effMode,
        toolCount,
        uptimeSec: Math.max(0, Math.floor((Date.now() - gw.startedAt) / 1000)),
        mcpUrl: getMcpUrl(),
        tunnelProvider: gw.tunnelProvider,
        tunnelState: gw.tunnelState,
        tunnelReconnectCount: gw.tunnelReconnectCount || 0,
        activeSessions: gw.sessions.size,
        veloAlive: Boolean(gw.pulseXAlive),
        externalMcps: gw.externalBridge ? gw.externalBridge.getAllStatus() : {},
        pinInfo: rawPin,
        stats: {
          callsTotal: gw.stats.callsTotal,
          callsError: gw.stats.callsError,
          avgLatencyMs,
          abortedStreams: gw.stats.abortedStreams || 0,
          expiredSessions: gw.stats.expiredSessions || 0,
          blockedProbes: gw.stats.blockedProbes || 0,
        },
      };
    },
  });

  const tunnelRes = await startResilientTunnel({
    tunnel: opts.tunnel,
    port: info.port,
    publicUrl: opts.publicUrl,
    onStateChanged: ({ state, attempt, delayMs, provider, warning }) => {
      gw.tunnelProvider = provider || opts.tunnel;
      gw.tunnelState = state;
      gw.tunnelAttempt = attempt ?? 0;
      if (state === "connected") {
        gw.tunnelConnectedAt = Date.now();
        gw.tunnelLastError = "";
      } else if (state === "reconnecting") {
        gw.tunnelReconnectCount = (gw.tunnelReconnectCount || 0) + 1;
        if (warning) gw.tunnelLastError = String(warning).slice(0, 180);
      } else if (state === "error" && warning) {
        gw.tunnelLastError = String(warning).slice(0, 180);
      }
      const line = `[tunnel] state=${state} provider=${provider || opts.tunnel} attempt=${attempt ?? 0} delayMs=${delayMs ?? 0}${warning ? ` msg=${warning}` : ""}`;
      appendLogFile(line);
      tui?.pushEvent(line);
    },
    onUrlChanged: (newUrl) => {
      if (!opts.publicUrl) {
        gw.publicUrlOverride = newUrl;
        gw.tunnelState = "connected";
        appendLogFile(`[tunnel] URL actualizada: ${newUrl}/mcp`);
        tui?.pushEvent(`Endpoint listo: ${newUrl}/mcp`);
        if (opts.tray) {
          syncTrayBestEffort({
            enable: true,
            paused: gw.paused,
            admin_url: `http://${gw.host}:${info.port}`,
            admin_token: info.adminToken,
            public_url: `${newUrl}/mcp`,
          }).catch(() => {});
        }
        tui?.render(true);
      }
    },
  });

  gw.tunnelProvider = tunnelRes.provider;
  gw.tunnelState = tunnelRes.state;
  gw._reconnectTunnel = tunnelRes.reconnect;
  if (tunnelRes.ok && tunnelRes.publicUrl && !opts.publicUrl) {
    gw.publicUrlOverride = tunnelRes.publicUrl;
  }
  if (tunnelRes.warning) appendLogFile(`[tunnel] warning: ${tunnelRes.warning}`);
  if (!tunnelRes.ok && tunnelRes.installCmd) appendLogFile(`[tunnel] install: ${tunnelRes.installCmd}`);

  if (opts.tray) {
    await syncTrayBestEffort({
      enable: true,
      paused: gw.paused,
      admin_url: `http://${gw.host}:${info.port}`,
      admin_token: info.adminToken,
      public_url: getMcpUrl(),
    });
  }

  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          service: "sakiro-remote",
          version: VERSION,
          endpoint: getMcpUrl(),
          dashboard_url: info.localUiUrl,
          policy: gw.remotePolicy,
          tool_mode: effMode,
          tunnel: tunnelRes.provider,
          tunnel_state: gw.tunnelState,
          velo_alive: gw.pulseXAlive,
          log_file: LOG_FILE,
        },
        null,
        2
      )
    );
  } else {
    await tui.start();
  }

  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    try {
      if (process.stdin.isTTY) process.stdin.setRawMode?.(false);
    } catch {}
    tui?.stop();
    appendLogFile("[gateway] Cerrando Sakiro Remote...");
    if (opts.tray) await syncTrayBestEffort({ enable: false });
    await notifyHudStateBestEffort("idle", "", { isRemote: true }).catch(() => {});
    await tunnelRes.stop();
    await gw.stop();
    process.exit(0);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  process.once("SIGHUP", shutdown);

  // Full 8-key interactive terminal console (no web dashboard required)
  if (opts.interactive && process.stdin.isTTY && typeof process.stdin.setRawMode === "function") {
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding("utf8");
    const policies = ["balanced", "full", "readonly"];
    process.stdin.on("data", async (key) => {
      const k = String(key || "").toLowerCase();
      if (key === "\u0003" || k === "q") {
        await shutdown();
        return;
      }
      if (k === "p") {
        const nextPaused = gw.setPaused(!gw.paused);
        tui.setNotice(nextPaused ? "Acceso remoto PAUSADO (kill-switch)" : "Acceso remoto REANUDADO");
        tui.pushEvent(`Kill-switch: ${nextPaused ? "paused" : "online"}`);
        appendLogFile(`[tui] Acceso remoto ${nextPaused ? "pausado" : "reanudado"}`);
        if (opts.tray) syncTrayBestEffort({ enable: true, paused: nextPaused }).catch(() => {});
        tui.render(true);
      } else if (k === "c") {
        const okCopy = await copyToClipboard(getMcpUrl());
        tui.setNotice(okCopy ? "URL /mcp copiada al portapapeles" : "No se pudo copiar URL");
        tui.render(true);
      } else if (k === "t") {
        tui.setNotice("Reconectando Tailscale Funnel...");
        tui.render(true);
        const r = await tunnelRes.reconnect().catch((e) => ({ ok: false, error: e?.message }));
        await tui.refreshTailscale();
        tui.setNotice(r?.ok ? "Tailscale Funnel conectado" : `Tailscale aviso: ${r?.warning || r?.error || "error"}`);
        tui.render(true);
      } else if (k === "b") {
        if (!gw.externalBridge) {
          tui.setNotice("Bridges externos deshabilitados");
          tui.render(true);
          return;
        }
        tui.setNotice("Conectando RobloxStudio & Blender...");
        tui.render(true);
        await Promise.allSettled([
          gw.externalBridge.callTool("RobloxStudio", { action: "reconnect" }, { remotePolicy: "full" }),
          gw.externalBridge.callTool("Blender", { action: "reconnect" }, { remotePolicy: "full" }),
        ]);
        tui.pushEvent("Bridges actualizados (RobloxStudio/Blender)");
        tui.setNotice("Bridges actualizados");
        tui.render(true);
      } else if (k === "r") {
        const p = gw.store.issuePin();
        tui.pushEvent(`PIN OAuth rotado (${p.expiresInSec}s)`);
        tui.setNotice(`Nuevo PIN OAuth: ${p.pin}`);
        tui.render(true);
      } else if (k === "m") {
        const nextIdx = (policies.indexOf(gw.remotePolicy) + 1) % policies.length;
        gw.remotePolicy = policies[nextIdx];
        tui.pushEvent(`Policy -> ${gw.remotePolicy}`);
        tui.setNotice(`Política remota: ${gw.remotePolicy}`);
        tui.render(true);
      } else if (k === "x") {
        const now = Date.now();
        let removed = 0;
        for (const [sid, entry] of gw.sessions.entries()) {
          if (now - entry.lastUsedAt > 5 * 60_000) {
            gw.sessions.delete(sid);
            Promise.resolve(entry.transport.close()).catch(() => {});
            Promise.resolve(entry.server.close()).catch(() => {});
            removed += 1;
          }
        }
        tui.pushEvent(`Sessions pruned: ${removed}`);
        tui.setNotice(`Sesiones inactivas limpiadas: ${removed}`);
        tui.render(true);
      }
    });
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  main().catch((err) => {
    appendLogFile(`[fatal] ${err?.stack || err?.message || err}`);
    console.error(`[sakiro remote] Fatal: ${err?.message || err}`);
    process.exit(1);
  });
}
