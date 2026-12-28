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

const CONNECT_TIMEOUT_MS = 20_000;
const CALL_TIMEOUT_MS = 120_000;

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
  const host = process.env.BLENDER_MCP_HOST || "127.0.0.1";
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
      "Remote bridge to official Roblox Studio MCP (StudioMCP.exe). Edit places, run Luau (`execute_luau` / `exec_luau`), inspect/edit scripts (`script_read`, `multi_edit`, `script_search`), search/inspect instances (`search_game_tree`, `inspect_instance`), capture screenshots (`screen_capture`), playtest (`start_stop_play`), and more. Pass `action: 'list_tools'` to inspect all native tools or call any native tool name directly as `action`.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          description:
            "Meta action ('status' | 'list_tools' | 'reconnect' | 'call' | 'exec_luau') or any native Roblox Studio MCP tool name (e.g. 'get_studio_state', 'execute_luau', 'search_game_tree', 'multi_edit', 'screen_capture', 'start_stop_play').",
        },
        tool: { type: "string", description: "Upstream tool name when action='call'." },
        code: { type: "string", description: "Luau code shortcut when action='exec_luau' or 'execute_luau'." },
        args: { type: "object", description: "Arguments passed to the native Roblox Studio MCP tool." },
      },
      required: ["action"],
    },
  },
  {
    name: "Blender",
    description:
      "Remote bridge to official Blender Lab MCP plugin (Python bpy/bmesh + scene inspection + viewport renders). Run Python directly via `action: 'exec_python'` (with `code`, or `blend_file_path` for headless CLI), inspect objects (`get_objects_summary`, `get_object_detail_summary`), capture screenshots (`get_screenshot_of_window_as_image`), render (`render_viewport_to_path`), or call any native Blender MCP tool directly as `action`. Pass `action: 'list_tools'` to see all tools.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          description:
            "Meta action ('status' | 'list_tools' | 'reconnect' | 'call' | 'exec_python') or any native Blender MCP tool name (e.g. 'execute_blender_code', 'execute_blender_code_for_cli', 'get_objects_summary', 'get_screenshot_of_window_as_image', 'render_viewport_to_path').",
        },
        tool: { type: "string", description: "Upstream tool name when action='call'." },
        code: { type: "string", description: "Python bpy/bmesh code when action='exec_python' or 'execute_blender_code'." },
        blend_file_path: { type: "string", description: "Optional .blend path to run via execute_blender_code_for_cli." },
        args: { type: "object", description: "Arguments passed to the native Blender MCP tool." },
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
    this._clients = new Map(); // name -> { client, transport, tools, connectedAt }
    this._connecting = new Map(); // name -> Promise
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
      ...(spec.reason ? { reason: spec.reason } : {}),
      ...(name === "Blender" ? { host: spec.env?.BLENDER_MCP_HOST || "127.0.0.1", port: Number(spec.env?.BLENDER_MCP_PORT || 9876) } : {}),
    };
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
        await client.connect(transport);
        const listRes = await client.listTools();
        const tools = Array.isArray(listRes?.tools) ? listRes.tools : [];
        const entry = { client, transport, tools, connectedAt: Date.now() };
        this._clients.set(name, entry);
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
    const { action: _a, tool: _t, args: nestedArgs, ...inlineRest } = rawArgs || {};
    let upstreamArgs = {
      ...inlineRest,
      ...(nestedArgs && typeof nestedArgs === "object" && !Array.isArray(nestedArgs) ? nestedArgs : {}),
    };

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
