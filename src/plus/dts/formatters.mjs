/**
 * ZULVAKO v7.1 — COMPACT TYPESCRIPT (.d.ts) SIGNATURE GENERATOR & TOKENIZED SEARCH ENGINE
 * - Tokenized keyword + prefix + ES/EN synonym search across all ~596 actions, helpers, and recipes.
 * - Generates minimal, token-efficient TypeScript interfaces for `search` and `describe`,
 *   with `include_dts: true` (default) and `max_chars` cap (default 3500).
 */

import { SIMPLE_ACTIONS } from "../simple-actions.mjs";
import { VELO_ACTIONS } from "../velo-domain.mjs";
import { SYNONYM_GROUPS, RUNTIME_HELPERS } from "../dts-synonyms.mjs";

export function normalizeText(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function tokenize(str) {
  return normalizeText(str)
    .split(/[^a-z0-9]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

export function expandTokens(tokens) {
  const expanded = new Set();
  for (const tok of tokens) {
    for (const group of SYNONYM_GROUPS) {
      if (group.some((g) => g === tok || (tok.length >= 3 && (g.startsWith(tok) || tok.startsWith(g))))) {
        for (const syn of group) expanded.add(syn);
      }
    }
  }
  return expanded;
}

function zodTypeToTs(schema) {
  if (!schema || !schema._def) return "unknown";
  const def = schema._def;
  switch (def.typeName) {
    case "ZodDefault":
    case "ZodOptional":
    case "ZodNullable":
      return zodTypeToTs(def.innerType);
    case "ZodString":
      return "string";
    case "ZodNumber":
      return "number";
    case "ZodBoolean":
      return "boolean";
    case "ZodEnum":
      return (def.values || []).map((v) => JSON.stringify(v)).join(" | ") || "string";
    case "ZodArray":
      return `${zodTypeToTs(def.type)}[]`;
    case "ZodRecord":
      return "Record<string, unknown>";
    case "ZodObject": {
      const shape = typeof def.shape === "function" ? def.shape() : def.shape;
      const fields = Object.entries(shape || {}).map(([k, v]) => {
        const vn = v?._def?.typeName;
        const opt = vn === "ZodOptional" || vn === "ZodDefault" || vn === "ZodNullable" ? "?" : "";
        return `${k}${opt}: ${zodTypeToTs(v)}`;
      });
      return `{ ${fields.join("; ")} }`;
    }
    default:
      return "unknown";
  }
}

function studioParamsToTs(params) {
  if (!params || typeof params !== "object") return "args?: Record<string, unknown>";
  const entries = Object.entries(params);
  if (entries.length === 0) return "args?: Record<string, unknown>";
  const fields = entries.map(([k, desc]) => {
    const d = String(desc || "").toLowerCase();
    const tsType = d.includes("number") ? "number" : d.includes("boolean") ? "boolean" : d.includes("array") || d.includes("[]") ? "unknown[]" : d.includes("object") ? "Record<string, unknown>" : "string";
    const opt = d.includes("requerido") || d.includes("required") ? "" : "?";
    return `${k}${opt}: ${tsType}`;
  });
  return `args: { ${fields.join("; ")} }`;
}

export function safeIdent(name) {
  return /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(name) ? name : JSON.stringify(name);
}

export function getActionMeta(plusKernel, domainName, actionName) {
  const spec = plusKernel.domains.get(domainName);
  if (!spec) return { description: "", aliases: [], tags: [] };

  if (spec.isPlugin && plusKernel.plugins?.has(domainName)) {
    const plug = plusKernel.plugins.get(domainName);
    const act = plug.actions[actionName];
    if (act) {
      return {
        description: act.description || "",
        aliases: [],
        tags: ["plugin", domainName.toLowerCase()],
      };
    }
  }

  if (domainName === "Workspace" && VELO_ACTIONS[actionName]) {
    const aliases = actionName.startsWith("velo_")
      ? [actionName.replace(/^shunx_/, "pulse_"), actionName.replace(/^shunx_/, "desktop_")]
      : [actionName.replace(/^pulse_/, "shunx_"), actionName.replace(/^pulse_/, "desktop_")];
    return {
      description: VELO_ACTIONS[actionName].description || "",
      aliases,
      tags: ["shunx", "sakiro", "75fps", "pulse", "desktop", "pantalla", "screen", "window", "ventana", "click", "click_text", "ocr", "ui", "background"],
    };
  }

  const simpleMap = SIMPLE_ACTIONS[domainName];
  if (simpleMap && simpleMap[actionName]) {
    const extraTags = [];
    if ((domainName === "Shell" || domainName === "Terminal") && (actionName === "exec" || actionName === "run")) extraTags.push("shell", "terminal", "powershell", "cmd", "git", "status", "npm", "node", "sh");
    if ((domainName === "Shell" || domainName === "Terminal") && (actionName === "git" || actionName === "git_inspect")) extraTags.push("git", "status", "diff", "branch", "repo");
    if (domainName === "Machine" && actionName === "vitals") extraTags.push("system", "telemetry", "cpu", "ram", "disk", "uptime");
    if (domainName === "Browser" && actionName === "shot") extraTags.push("screenshot", "capture", "cdp", "browser", "web");
    if (domainName === "Browser" && ["console", "network", "perf", "a11y", "storage", "emulate", "hover", "scroll", "press", "wait_for", "styles", "reload", "element_shot", "audit"].includes(actionName)) {
      extraTags.push("devtools", "chrome", "cdp", "debug", "browser", actionName);
    }
    if (domainName === "Workspace" && (actionName === "quick_read" || actionName === "quick_write")) extraTags.push("files", "archivo", "leer", "escribir");
    return {
      description: simpleMap[actionName].description || "",
      aliases: [],
      tags: extraTags,
    };
  }

  // Host domains
  let hostSub = null;
  let hostOp = actionName;
  if (spec.prefixMap) {
    for (const [pfx, mapped] of Object.entries(spec.prefixMap)) {
      if (actionName.startsWith(pfx)) {
        hostSub = mapped;
        hostOp = actionName.slice(pfx.length);
        break;
      }
    }
  }
  const candidateHosts = hostSub ? [hostSub] : spec.hostDomains;
  for (const hName of candidateHosts) {
    const hd = plusKernel.hostEngine.domains.get(hName);
    const opDef = hd?.operations.get(hostOp);
    if (opDef) {
      return {
        description: String(opDef.description || ""),
        aliases: [hostOp, `${hName}.${hostOp}`],
        tags: [hName.toLowerCase()],
      };
    }
  }

  // Studio subdomains
  let sName = null;
  let sOp = actionName;
  if (actionName.includes(".")) {
    const [p, ...rest] = actionName.split(".");
    sName = p;
    sOp = rest.join(".");
  }
  const candidateStudios = sName ? [sName] : spec.studioSubdomains;
  for (const sub of candidateStudios) {
    const sd = plusKernel.studioKernel?.subdomains?.get(sub);
    const opDef = sd?.operations?.[sOp];
    if (opDef) {
      return {
        description: String(opDef.description || ""),
        aliases: [sOp],
        tags: [sub.toLowerCase()],
      };
    }
  }

  return { description: spec.description || "", aliases: [], tags: [] };
}

export function buildUsageExample(domainName, actionName) {
  if ((domainName === "Shell" || domainName === "Terminal") && (actionName === "exec" || actionName === "run")) return 'await sh("git status --short")';
  if ((domainName === "Shell" || domainName === "Terminal") && (actionName === "git" || actionName === "git_inspect")) return 'await sakiro.Shell.git({ repo_path: "." })';
  if (domainName === "Workspace" && actionName === "velo_run") return 'await velo.run([{ verb: "attach", window_title: "Bloc" }, { verb: "read" }])';
  if (domainName === "Workspace" && actionName === "velo_see") return 'await velo.windows()';
  if (domainName === "Workspace" && actionName === "velo_act") return 'await sakiro.Workspace.velo_act({ do: "click_text", text: "OK" })';
  if (domainName === "Workspace" && actionName === "velo_service") return 'await sakiro.Workspace.velo_service({ mode: "status" })';
  if (domainName === "Workspace" && actionName === "velo_record") return 'await velo.record({ op: "start" })';
  if ((domainName === "Machine" || domainName === "System") && (actionName === "vitals" || actionName === "get_telemetry")) return 'await sys.telemetry()';
  if (actionName.startsWith(`${domainName}.`)) {
    const inner = actionName.slice(domainName.length + 1);
    const innerAccess = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(inner) ? `.${inner}` : `[${JSON.stringify(inner)}]`;
    return `await sakiro.${domainName}${innerAccess}({})`;
  }
  const access = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(actionName) ? `.${actionName}` : `[${JSON.stringify(actionName)}]`;
  return `await sakiro.${domainName}${access}({})`;
}

export function buildActionDtsLine(plusKernel, domainName, actionName) {
  const spec = plusKernel.domains.get(domainName);
  if (!spec) return null;

  if (spec.isPlugin && plusKernel.plugins?.has(domainName)) {
    const plug = plusKernel.plugins.get(domainName);
    const act = plug.actions[actionName];
    if (act) {
      const entries = Object.entries(act.params || {});
      const fields = entries.map(([k, pDef]) => {
        const t = typeof pDef === "object" && pDef ? (pDef.type || "unknown") : "unknown";
        const opt = typeof pDef === "object" && pDef?.required ? "" : "?";
        return `${k}${opt}: ${t}`;
      });
      const sig = fields.length > 0 ? `args: { ${fields.join("; ")} }` : "args?: Record<string, unknown>";
      return `/** [plugin:${plug.name}@${plug.version} ${act.risk}] ${act.description.slice(0, 110)} */\n${safeIdent(actionName)}(${sig}): Promise<Envelope>;`;
    }
  }

  if (domainName === "Workspace" && VELO_ACTIONS[actionName]) {
    const pulseRunSig = "(args: { code?: string; steps?: Array<{ verb?: 'launch'|'attach'|'find'|'click'|'click_text'|'double_click'|'right_click'|'fill'|'type'|'paste_prompt'|'hotkey'|'scroll'|'wait_until'|'assert'|'read'|'close'; [k: string]: unknown }>; window_title?: string; hwnd?: number; hud?: boolean; capture_at_end?: boolean; screenshot_on_fail?: boolean; timeout_ms?: number }) => Promise<PulseRunResult>";
    const pulseSeeSig = "(args?: { what?: 'windows'|'snapshot'|'text'|'ocr'|'capture'|'scene_map'|'find_color_blobs'|'capture_diff'|'all'; fallback_map?: boolean; window_title?: string; hwnd?: number; monitor?: 'primary'|'virtual'|'window'|number; monitor_index?: number; compact?: boolean; query?: string; format?: 'png'|'jpeg'; max_width?: number; quality?: number }) => Promise<Envelope>";
    const pulseActSig = "(args: { do?: 'click'|'click_text'|'double_click'|'right_click'|'type'|'fill'|'paste_prompt'|'hotkey'|'scroll'|'wait'|'launch'|'close'; ref?: string; target?: string; x?: number; y?: number; text?: string; keys?: string|string[]; window_title?: string; hwnd?: number; submit?: boolean; submit_key?: 'enter'|'ctrl_enter'; restore_clipboard?: boolean; hud?: boolean }) => Promise<Envelope>";
    const pulseServiceSig = "(args?: { mode?: 'status'|'displays'|'launch_vdd'|'stop'; auto_start?: boolean }) => Promise<Envelope>";
    const sigMap = {
      velo_run: pulseRunSig,
      shunx_run: pulseRunSig,
      velo_see: pulseSeeSig,
      shunx_see: pulseSeeSig,
      velo_act: pulseActSig,
      shunx_act: pulseActSig,
      velo_record: "(args?: { op?: 'start'|'stop'|'status'; include_hotkeys?: boolean; redact_passwords?: boolean; max_duration_sec?: number }) => Promise<Envelope>",
      velo_service: pulseServiceSig,
      
    };
    return `/** ${VELO_ACTIONS[actionName].description.slice(0, 120)} */\n${safeIdent(actionName)}${sigMap[actionName] || "(args?: Record<string, unknown>) => Promise<Envelope>"};`;
  }

  const simpleMap = SIMPLE_ACTIONS[domainName];
  if (simpleMap && simpleMap[actionName]) {
    return `/** ${simpleMap[actionName].description.slice(0, 120)} */\n${safeIdent(actionName)}(args?: Record<string, unknown>): Promise<Envelope>;`;
  }

  if (domainName === "Guide" && actionName === "plugins") {
    return `/** Administra plugins ESM de usuario (list, reload en caliente, scaffold). */\nplugins(args?: { op?: 'list'|'reload'|'scaffold'; name?: string; target_dir?: string; overwrite?: boolean }): Promise<Envelope>;`;
  }

  if (domainName === "Code") {
    const codeSigs = {
      execute: "(args: { code: string; timeout_ms?: number; max_calls?: number; max_output_chars?: number }) => Promise<Envelope>",
      batch: "(args: { calls: Array<{ tool: string; action: string; args?: Record<string, unknown> }>; parallel?: boolean; stop_on_error?: boolean }) => Promise<Envelope>",
      search: "(args: { query: string; limit?: number; include_dts?: boolean; max_chars?: number }) => Promise<Envelope>",
      describe: "(args: { target: string | string[]; max_chars?: number }) => Promise<Envelope>",
      snippet: "(args: { op: 'save'|'list'|'get'|'run'|'delete'; name?: string; code?: string; description?: string }) => Promise<Envelope>",
    };
    if (codeSigs[actionName]) return `${actionName}${codeSigs[actionName]};`;
  }

  // Host domains
  let hostSub = null;
  let hostOp = actionName;
  if (spec.prefixMap) {
    for (const [pfx, mapped] of Object.entries(spec.prefixMap)) {
      if (actionName.startsWith(pfx)) {
        hostSub = mapped;
        hostOp = actionName.slice(pfx.length);
        break;
      }
    }
  }
  const candidateHosts = hostSub ? [hostSub] : spec.hostDomains;
  for (const hName of candidateHosts) {
    const hd = plusKernel.hostEngine.domains.get(hName);
    const opDef = hd?.operations.get(hostOp);
    if (opDef) {
      const argType = opDef.inputSchema ? zodTypeToTs(opDef.inputSchema) : "Record<string, unknown>";
      const opt = argType === "{  }" ? "?" : "";
      return `/** [${opDef.risk}] ${String(opDef.description || "").slice(0, 110)} */\n${safeIdent(actionName)}(args${opt}: ${argType === "{  }" ? "Record<string, unknown>" : argType}): Promise<Envelope>;`;
    }
  }

  // Studio subdomains (Subdomain.op or op)
  let sName = null;
  let sOp = actionName;
  if (actionName.includes(".")) {
    const [p, ...rest] = actionName.split(".");
    sName = p;
    sOp = rest.join(".");
  }
  const candidateStudios = sName ? [sName] : spec.studioSubdomains;
  for (const sub of candidateStudios) {
    const sd = plusKernel.studioKernel?.subdomains?.get(sub);
    const opDef = sd?.operations?.[sOp];
    if (opDef) {
      const sig = studioParamsToTs(opDef.params);
      return `/** ${String(opDef.description || "").slice(0, 110)} */\n${safeIdent(actionName)}(${sig}): Promise<Envelope>;`;
    }
  }

  return null;
}

