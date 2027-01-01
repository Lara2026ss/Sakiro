/**
 * SAKIRO — REMOTE EXTERNAL MCP BRIDGE (Roblox Studio + Blender Lab)
 * Lazily bridges official local STDIO MCP servers into Sakiro's remote Streamable HTTP gateway:
 *   1. RobloxStudio -> Official Roblox Studio MCP (`StudioMCP.exe` / `mcp.bat`)
 *   2. Blender      -> Official Blender Lab MCP (`blender` plugin `launch.mjs --transport stdio`)
 *
 * Security & Lifecycle:
 * - Loopback-only downstream (Blender MCP binds 127.0.0.1:9876; Roblox StudioMCP uses local IPC).
 * - Enforces remote kill-switch (`isPaused`) and `readonly` / `balanced` / `full` remote policy.
 * - Lazy spawn on first call + clean `closeAll()` teardown on gateway stop (zero orphan processes).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { getRemotePolicy, RemotePolicy } from "./remote-policy.mjs";
import {
  ROBLOX_HIGH_LEVEL_ACTIONS,
  isReadonlyRobloxAction,
  runRobloxHighLevelAction,
} from "./bridges/roblox-actions.mjs";
import {
  BLENDER_HIGH_LEVEL_ACTIONS,
  isReadonlyBlenderAction,
  runBlenderHighLevelAction,
} from "./bridges/blender-actions.mjs";

const CONNECT_TIMEOUT_MS = 20_000;
const CALL_TIMEOUT_MS = 120_000;
const WATCHDOG_INTERVAL_MS = 30_000;
const BACKOFF_SCHEDULE_MS = [2000, 5000, 10_000, 20_000, 30_000];

const READONLY_TOOL_PREFIXES = [
  "get_",
  "list_",
  "search_",
  "inspect_",
  "screen_capture",
  "script_read",
  "script_grep",
  "script_search",
  "capture_plugin_gui",
  "render_",
];

function isReadonlyExternalTool(toolName) {
  const t = String(toolName || "").trim().toLowerCase();
  return READONLY_TOOL_PREFIXES.some((p) => t === p || t.startsWith(p));
}

export function resolveRobloxMcpCommand() {
  const envExe = process.env.SAKIRO_ROBLOX_MCP_EXE;
  if (envExe && fs.existsSync(envExe)) {
    return { available: true, command: envExe, args: [], env: {} };
  }

  const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  const versionsDir = path.join(localApp, "Roblox", "Versions");
  if (fs.existsSync(versionsDir)) {
    try {
      const candidates = fs
        .readdirSync(versionsDir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => {
          const exe = path.join(versionsDir, d.name, "StudioMCP.exe");
          if (!fs.existsSync(exe)) return null;
          return { exe, mtimeMs: fs.statSync(exe).mtimeMs };
        })
        .filter(Boolean)
        .sort((a, b) => b.mtimeMs - a.mtimeMs);
      if (candidates.length > 0) {
        return { available: true, command: candidates[0].exe, args: [], env: {} };
      }
    } catch {}
  }

  const batPath = path.join(localApp, "Roblox", "mcp.bat");
  if (fs.existsSync(batPath)) {
    return {
      available: true,
      command: "cmd.exe",
      args: ["/c", batPath],
      env: {},
    };
  }

  return {
    available: false,
    command: null,
    args: [],
    env: {},
    reason: "StudioMCP.exe / mcp.bat no encontrado en %LOCALAPPDATA%\\Roblox.",
  };
}

export function resolveBlenderMcpCommand() {
  const rawHost = String(process.env.BLENDER_MCP_HOST || "127.0.0.1").trim();
  const host = rawHost === "localhost" || rawHost === "::1" || rawHost === "[::1]" ? "127.0.0.1" : rawHost;
  const port = process.env.BLENDER_MCP_PORT || "9876";
  const baseEnv = {
    BLENDER_MCP_HOST: host,
    BLENDER_MCP_PORT: port,
  };

  const envScript = process.env.SAKIRO_BLENDER_MCP_SCRIPT;
  if (envScript && fs.existsSync(envScript)) {
    return {
      available: true,
      command: process.execPath,
      args: [envScript, "--transport", "stdio"],
      env: baseEnv,
    };
  }

  const pluginLaunch = path.join(os.homedir(), ".gemini", "config", "plugins", "blender", "scripts", "launch.mjs");
  if (fs.existsSync(pluginLaunch)) {
    return {
      available: true,
      command: process.execPath,
      args: [pluginLaunch, "--transport", "stdio"],
      env: baseEnv,
    };
  }

  const venvBin = path.join(
    os.homedir(),
    ".blender-mcp",
    process.platform === "win32" ? "Scripts" : "bin",
    process.platform === "win32" ? "blender-mcp.exe" : "blender-mcp"
  );
  if (fs.existsSync(venvBin)) {
    return {
      available: true,
      command: venvBin,
      args: ["--transport", "stdio"],
      env: baseEnv,
    };
  }

  return {
    available: false,
    command: null,
    args: [],
    env: baseEnv,
    reason: "Plugin Blender Lab MCP no encontrado en ~/.gemini/config/plugins/blender ni ~/.blender-mcp.",
  };
}

export const EXTERNAL_BRIDGE_TOOLS = Object.freeze([
  {
    name: "RobloxStudio",
    description:
      "Remote bridge to official Roblox Studio MCP (StudioMCP.exe, 50 native tools) + Sakiro high-level suite: R6/R15 KeyframeSequence (`anim_create_sequence` w/ exact Motor6D conversion & markers), `anim_spawn_dummy`, `anim_publish_guide`, `qa_playtest_run` (WASD/Shift/Space + filtered console + capture), `asset_insert_safe` (ChangeHistoryService), plus `health`, `status`, `list_tools`, `reconnect`, `exec_luau`.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          description:
            "Meta ('status' | 'health' | 'list_tools' | 'reconnect' | 'reconnect_all' | 'call' | 'exec_luau'), suite ('anim_create_sequence' | 'anim_spawn_dummy' | 'anim_publish_guide' | 'qa_playtest_run' | 'asset_insert_safe'), or any native StudioMCP tool name.",
        },
        tool: { type: "string", description: "Upstream tool name when action='call'." },
        code: { type: "string", description: "Luau code shortcut when action='exec_luau' or 'execute_luau'." },
        args: { type: "object", description: "Arguments passed to the native or high-level action." },
      },
      required: ["action"],
    },
  },
  {
    name: "Blender",
    description:
      "Remote bridge to official Blender Lab MCP plugin (127.0.0.1:9876, 26 native tools) + Sakiro high-level 5.x suite: async `blender -b` jobs (`job_start`, `job_status`, `job_cancel`), `rig_keyframe_action` (Slotted Actions 5.x), `bake_pbr_maps` (Color/Normal OpenGL/Roughness), `export_roblox` (.fbx/.glb 1u=1stud -Y manifest+SHA-256), `capture_multiview`, plus `health`, `status`, `list_tools`, `reconnect`, `exec_python`.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          description:
            "Meta ('status' | 'health' | 'list_tools' | 'reconnect' | 'reconnect_all' | 'call' | 'exec_python'), suite ('job_start' | 'job_status' | 'job_cancel' | 'rig_keyframe_action' | 'bake_pbr_maps' | 'export_roblox' | 'capture_multiview'), or any native Blender MCP tool name.",
        },
        tool: { type: "string", description: "Upstream tool name when action='call'." },
        code: { type: "string", description: "Python bpy/bmesh code when action='exec_python' or 'job_start'." },
        blend_file_path: { type: "string", description: "Optional .blend path to run via execute_blender_code_for_cli or job_start." },
        args: { type: "object", description: "Arguments passed to the native or high-level action." },
      },
      required: ["action"],
    },
  },
]);

function jsonMcpResult(payload, isError = false) {
  return {
    ...(isError ? { isError: true } : {}),
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
  };
}

export class ExternalMcpBridge {
  constructor(options = {}) {
    this.onLog = typeof options.onLog === "function" ? options.onLog : null;
    this.resolvers = {
      RobloxStudio: options.resolveRoblox || resolveRobloxMcpCommand,
      Blender: options.resolveBlender || resolveBlenderMcpCommand,
    };
    this._clients = new Map(); // name -> { client, transport, tools, connectedAt, lastLatencyMs }
    this._connecting = new Map(); // name -> Promise
    this._backoffAttempts = new Map(); // name -> number
    this._retryTimers = new Map(); // name -> Timeout
    this._stopped = false;
    this._watchdogTimer = null;
    if (options.enableWatchdog) {
      this.startWatchdog(options.watchdogIntervalMs || WATCHDOG_INTERVAL_MS);
    }
  }

  startWatchdog(intervalMs = WATCHDOG_INTERVAL_MS) {
    if (this._watchdogTimer) return;
    this._stopped = false;
    this._watchdogTimer = setInterval(() => {
      if (this._stopped) return;
      for (const name of [...this._clients.keys()]) {
        const entry = this._clients.get(name);
        if (!entry) continue;
        const t0 = Date.now();
        entry.client.listTools().then(
          (res) => {
            entry.lastLatencyMs = Date.now() - t0;
            if (Array.isArray(res?.tools)) entry.tools = res.tools;
            this._backoffAttempts.set(name, 0);
          },
          () => {
            this.onLog?.(`[bridge:${name}] watchdog heartbeat failed, scheduling reconnect`);
            this.close(name).catch(() => {});
            this._scheduleReconnect(name);
          }
        );
      }
    }, Math.max(5000, Number(intervalMs) || WATCHDOG_INTERVAL_MS));
    this._watchdogTimer.unref?.();
  }

  _scheduleReconnect(name) {
    if (this._stopped || this._retryTimers.has(name)) return;
    const attempt = this._backoffAttempts.get(name) || 0;
    const delay = BACKOFF_SCHEDULE_MS[Math.min(attempt, BACKOFF_SCHEDULE_MS.length - 1)];
    this._backoffAttempts.set(name, attempt + 1);
    const t = setTimeout(async () => {
      this._retryTimers.delete(name);
      if (this._stopped) return;
      try {
        await this._ensureConnected(name);
        this._backoffAttempts.set(name, 0);
      } catch {
        this._scheduleReconnect(name);
      }
    }, delay);
    t.unref?.();
    this._retryTimers.set(name, t);
  }

  getToolDefinitions() {
    return EXTERNAL_BRIDGE_TOOLS;
  }

  isBridgeTool(name) {
    return name === "RobloxStudio" || name === "Blender";
  }

  getStatus(name) {
    const resolver = this.resolvers[name];
    if (!resolver) return { ok: false, error: `Unknown bridge '${name}'` };
    const spec = resolver();
    const entry = this._clients.get(name);
    return {
      ok: true,
      bridge: name,
      available: Boolean(spec.available),
      connected: Boolean(entry),
      tools_count: entry?.tools?.length || 0,
      last_latency_ms: entry?.lastLatencyMs ?? null,
      reconnect_attempt: this._backoffAttempts.get(name) || 0,
      ...(spec.reason ? { reason: spec.reason } : {}),
      ...(name === "Blender" ? { host: "127.0.0.1", port: Number(spec.env?.BLENDER_MCP_PORT || 9876) } : {}),
    };
  }

  async getHealth(name) {
    const t0 = Date.now();
    const base = this.getStatus(name);
    if (!base.available) return { ...base, healthy: false, latency_ms: Date.now() - t0 };
    try {
      const entry = await this._ensureConnected(name);
      const t1 = Date.now();
      const listRes = await entry.client.listTools();
      entry.lastLatencyMs = Date.now() - t1;
      if (Array.isArray(listRes?.tools)) entry.tools = listRes.tools;
      return { ...this.getStatus(name), healthy: true, latency_ms: entry.lastLatencyMs };
    } catch (err) {
      return {
        ...this.getStatus(name),
        healthy: false,
        latency_ms: Date.now() - t0,
        error: err?.message || String(err),
      };
    }
  }

  getAllStatus() {
    return {
      RobloxStudio: this.getStatus("RobloxStudio"),
      Blender: this.getStatus("Blender"),
    };
  }

  async _ensureConnected(name) {
    const existing = this._clients.get(name);
    if (existing) return existing;
    if (this._connecting.has(name)) return this._connecting.get(name);

    const resolver = this.resolvers[name];
    const spec = resolver();
    if (!spec.available || !spec.command) {
      throw new Error(spec.reason || `${name} MCP no está disponible en este equipo.`);
    }

    const connectPromise = (async () => {
      const transport = new StdioClientTransport({
        command: spec.command,
        args: spec.args || [],
        env: { ...process.env, ...(spec.env || {}) },
        stderr: "pipe",
      });
      const client = new Client({ name: `sakiro-remote-bridge-${name.toLowerCase()}`, version: "4.2.0" }, { capabilities: {} });

      transport.onclose = () => {
        if (this._clients.get(name)?.transport === transport) {
          this._clients.delete(name);
          this.onLog?.(`[bridge:${name}] STDIO transport closed`);
          if (!this._stopped) this._scheduleReconnect(name);
        }
      };
      transport.onerror = (err) => {
        this.onLog?.(`[bridge:${name}] transport error: ${err?.message || err}`);
      };

      const connectTimer = setTimeout(() => {
        try { transport.close(); } catch {}
      }, CONNECT_TIMEOUT_MS);
      connectTimer.unref?.();

      try {
        const t0 = Date.now();
        await client.connect(transport);
        const listRes = await client.listTools();
        const tools = Array.isArray(listRes?.tools) ? listRes.tools : [];
        const entry = { client, transport, tools, connectedAt: Date.now(), lastLatencyMs: Date.now() - t0 };
        this._clients.set(name, entry);
        this._backoffAttempts.set(name, 0);
        this.onLog?.(`[bridge:${name}] connected (${tools.length} tools)`);
        return entry;
      } catch (err) {
        try { await transport.close(); } catch {}
        throw err;
      } finally {
        clearTimeout(connectTimer);
      }
    })().finally(() => {
      this._connecting.delete(name);
    });

    this._connecting.set(name, connectPromise);
    return connectPromise;
  }

  async close(name) {
    const entry = this._clients.get(name);
    this._clients.delete(name);
    if (!entry) return;
    try { await entry.client.close(); } catch {}
    try { await entry.transport.close(); } catch {}
  }

  async closeAll() {
    this._stopped = true;
    if (this._watchdogTimer) {
      clearInterval(this._watchdogTimer);
      this._watchdogTimer = null;
    }
    for (const [, t] of this._retryTimers.entries()) clearTimeout(t);
    this._retryTimers.clear();
    await Promise.all([...this._clients.keys()].map((k) => this.close(k)));
  }

  async callTool(bridgeName, rawArgs = {}, { remotePolicy = null, isPaused = null, signal = null } = {}) {
    const paused = typeof isPaused === "function" ? Boolean(isPaused()) : Boolean(isPaused);
    if (paused) {
      return jsonMcpResult({
        ok: false,
        bridge: bridgeName,
        error: { code: "REMOTE_PAUSED", message: "El acceso remoto está pausado por el kill-switch local." },
      }, true);
    }

    const action = String(rawArgs?.action || "status").trim();
    const policy = getRemotePolicy(typeof remotePolicy === "function" ? remotePolicy() : remotePolicy);

    if (action === "status") {
      return jsonMcpResult(this.getStatus(bridgeName));
    }

    if (action === "health") {
      const [roblox, blender] = await Promise.all([this.getHealth("RobloxStudio"), this.getHealth("Blender")]);
      return jsonMcpResult({
        ok: true,
        bridge: bridgeName,
        ipv4_enforced: true,
        bridges: { RobloxStudio: roblox, Blender: blender },
      });
    }

    if (action === "reconnect_all") {
      const out = {};
      for (const n of ["RobloxStudio", "Blender"]) {
        await this.close(n);
        try {
          const e = await this._ensureConnected(n);
          out[n] = { ok: true, tools_count: e.tools.length };
        } catch (err) {
          out[n] = { ok: false, error: err?.message || String(err) };
        }
      }
      return jsonMcpResult({ ok: true, bridges: out });
    }

    const { action: _a, tool: _t, args: nestedArgs, ...inlineRest } = rawArgs || {};
    const mergedArgs = {
      ...inlineRest,
      ...(nestedArgs && typeof nestedArgs === "object" && !Array.isArray(nestedArgs) ? nestedArgs : {}),
    };

    const callNative = async (toolName, toolArgs = {}) => {
      const entry = await this._ensureConnected(bridgeName);
      const t0 = Date.now();
      const result = await entry.client.callTool(
        { name: toolName, arguments: toolArgs },
        undefined,
        { timeout: CALL_TIMEOUT_MS, ...(signal ? { signal } : {}) }
      );
      entry.lastLatencyMs = Date.now() - t0;
      if (result && Array.isArray(result.content) && result.content.length > 0) {
        return { ...(result.isError ? { isError: true } : {}), content: result.content };
      }
      return jsonMcpResult({ ok: true, bridge: bridgeName, tool: toolName, result });
    };

    // Sakiro high-level suites for RobloxStudio & Blender
    if (bridgeName === "RobloxStudio" && ROBLOX_HIGH_LEVEL_ACTIONS.has(action)) {
      if (policy === RemotePolicy.READONLY && !isReadonlyRobloxAction(action)) {
        return jsonMcpResult({
          ok: false,
          bridge: bridgeName,
          tool: action,
          error: { code: "REMOTE_READONLY_BLOCKED", message: `Política remota 'readonly' bloquea '${bridgeName}.${action}'.` },
        }, true);
      }
      try {
        return await runRobloxHighLevelAction(action, mergedArgs, callNative, jsonMcpResult);
      } catch (err) {
        return jsonMcpResult({ ok: false, bridge: bridgeName, tool: action, error: { code: "BRIDGE_CALL_FAILED", message: err?.message || String(err) } }, true);
      }
    }

    if (bridgeName === "Blender" && BLENDER_HIGH_LEVEL_ACTIONS.has(action)) {
      if (policy === RemotePolicy.READONLY && !isReadonlyBlenderAction(action)) {
        return jsonMcpResult({
          ok: false,
          bridge: bridgeName,
          tool: action,
          error: { code: "REMOTE_READONLY_BLOCKED", message: `Política remota 'readonly' bloquea '${bridgeName}.${action}'.` },
        }, true);
      }
      try {
        return await runBlenderHighLevelAction(action, mergedArgs, callNative, jsonMcpResult);
      } catch (err) {
        return jsonMcpResult({ ok: false, bridge: bridgeName, tool: action, error: { code: "BRIDGE_CALL_FAILED", message: err?.message || String(err) } }, true);
      }
    }

    if (action === "reconnect") {
      await this.close(bridgeName);
      try {
        const entry = await this._ensureConnected(bridgeName);
        return jsonMcpResult({
          ok: true,
          bridge: bridgeName,
          reconnected: true,
          tools_count: entry.tools.length,
        });
      } catch (err) {
        return jsonMcpResult({
          ok: false,
          bridge: bridgeName,
          error: { code: "BRIDGE_CONNECT_FAILED", message: err?.message || String(err) },
        }, true);
      }
    }

    if (action === "list_tools") {
      try {
        const entry = await this._ensureConnected(bridgeName);
        return jsonMcpResult({
          ok: true,
          bridge: bridgeName,
          count: entry.tools.length,
          tools: entry.tools.map((t) => ({
            name: t.name,
            description: String(t.description || "").slice(0, 180),
            required: t.inputSchema?.required || [],
          })),
        });
      } catch (err) {
        return jsonMcpResult({
          ok: false,
          bridge: bridgeName,
          error: { code: "BRIDGE_CONNECT_FAILED", message: err?.message || String(err) },
        }, true);
      }
    }

    // Resolve target upstream tool name and arguments
    let upstreamTool = action === "call" ? String(rawArgs?.tool || "").trim() : action;
    let upstreamArgs = { ...mergedArgs };

    // Ergonomic shortcuts for Blender Python & Roblox Luau
    if (bridgeName === "Blender" && (action === "exec_python" || action === "python" || action === "run_python")) {
      upstreamTool = upstreamArgs.blend_file_path ? "execute_blender_code_for_cli" : "execute_blender_code";
    } else if (bridgeName === "RobloxStudio" && (action === "exec_luau" || action === "luau")) {
      upstreamTool = "execute_luau";
    }

    if (!upstreamTool) {
      return jsonMcpResult({
        ok: false,
        bridge: bridgeName,
        error: { code: "INVALID_ARGUMENT", message: "Proporciona 'action' (nombre de herramienta nativa) o 'tool' cuando action='call'." },
      }, true);
    }

    if (policy === RemotePolicy.READONLY && !isReadonlyExternalTool(upstreamTool)) {
      return jsonMcpResult({
        ok: false,
        bridge: bridgeName,
        tool: upstreamTool,
        error: {
          code: "REMOTE_READONLY_BLOCKED",
          message: `Política remota 'readonly' bloquea la herramienta '${bridgeName}.${upstreamTool}'.`,
        },
      }, true);
    }

    try {
      const entry = await this._ensureConnected(bridgeName);
      const result = await entry.client.callTool(
        { name: upstreamTool, arguments: upstreamArgs },
        undefined,
        { timeout: CALL_TIMEOUT_MS, ...(signal ? { signal } : {}) }
      );
      if (result && Array.isArray(result.content) && result.content.length > 0) {
        return {
          ...(result.isError ? { isError: true } : {}),
          content: result.content,
        };
      }
      return jsonMcpResult({ ok: true, bridge: bridgeName, tool: upstreamTool, result });
    } catch (err) {
      // If transport dropped mid-call, clear cached client so next call reconnects cleanly
      const msg = err?.message || String(err);
      if (/closed|eof|broken pipe|not connected/i.test(msg)) {
        await this.close(bridgeName);
      }
      return jsonMcpResult({
        ok: false,
        bridge: bridgeName,
        tool: upstreamTool,
        error: { code: "BRIDGE_CALL_FAILED", message: msg },
      }, true);
    }
  }
}
