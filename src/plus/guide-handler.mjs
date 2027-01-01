/**
 * SAKIRO v4.0 — UNIFIED GUIDE & DOCTOR HANDLER
 * Live catalog, .d.ts search, executable recipes, diagnostics, plugins & auto-repair.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { getSecurityProfile, validateSafePath } from "../../host/src/security/index.mjs";
import { zodSchemaToSimpleJson } from "../../host/src/engine.mjs";
import { SIMPLE_ACTIONS } from "./simple-actions.mjs";
import { VELO_ACTIONS } from "./velo-domain.mjs";
import { getSnippetsDir } from "./snippet-store.mjs";
import { cleanStaleTempArtifacts } from "./temp-gc.mjs";
import { CLOUDFLARE_TOOL_NAMES, COMPACT_TOOL_NAMES } from "./domain-specs.mjs";
import { RECIPES } from "./recipes.mjs";
import { detectPwsh } from "../../host/src/domains/shell-session.mjs";
import { getDiagnostics, getTraceById } from "./diagnostics.mjs";
import { searchCatalogDts } from "./dts/search-and-validate.mjs";

const execFileAsync = promisify(execFile);

const V7_TOPICS = {
  run: { domain: "Runner", action: "run", description: "Execute async JS in hardened node:vm sandbox with parallel/mapLimit/batch/sleep and facades for all 6 Sakiro domains: velo.*, sh(), files.*, docs.*, browser.*, web.*, sys.*, debug.*, state.*, jobs.*, snippets.*, sakiro.<Domain>.<action>()." },
  execute: { domain: "Runner", action: "run", description: "Alias for Runner.run — execute async JS in hardened node:vm sandbox." },
  find: { domain: "Runner", action: "find", description: "Inverted tokenized index (EN/ES synonyms) returning compact .d.ts signatures and examples." },
  search: { domain: "Runner", action: "find", description: "Alias for Runner.find." },
  inspect: { domain: "Runner", action: "inspect", description: "Returns granular .d.ts signatures for targets ('Domain', 'Domain.action')." },
  describe: { domain: "Runner", action: "inspect", description: "Alias for Runner.inspect." },
  macro: { domain: "Runner", action: "macro", description: "Manage reusable JS macros (op: 'save' | 'list' | 'get' | 'run' | 'delete')." },
  batch: { domain: "Runner", action: "batch", description: "Execute an array of { domain, action, args } calls in parallel or sequence." },
  velo: { domain: "Workspace", action: "velo_run", description: "Velo .NET 10 headless desktop engine: UIA+OCR perception, burst steps, capture, and recording." },
  understand: { domain: "Workspace", action: "velo_see", description: "Zero-pixel semantic understanding merging UIA tree + Windows OCR + spatial hierarchy." },
  shell: { domain: "Shell", action: "exec", description: "Pre-warmed persistent PowerShell session (~25-80ms, UTF-8, cwd isolation, shell:'cold' escape)." },
  machine: { domain: "Machine", action: "vitals", description: "Windows host vitals, processes, services, clipboard, safe env, DPAPI vault & security policy." },
  browser: { domain: "Browser", action: "status", description: "Isolated Chrome/Edge CDP automation + SSRF-guarded HTTP fetch & connectivity probe." },
  robloxstudio: { domain: "RobloxStudio", action: "health", description: "Remote bridge to StudioMCP.exe (50 native tools) + Sakiro high-level suite: anim_create_sequence (R6/R15 Motor6D conversion + markers), anim_spawn_dummy, anim_publish_guide, qa_playtest_run, asset_insert_safe." },
  blender: { domain: "Blender", action: "health", description: "Remote bridge to Blender Lab MCP (127.0.0.1:9876, 26 native tools) + Sakiro 5.x suite: job_start/job_status/job_cancel (blender -b), rig_keyframe_action (Slotted Actions 5.x), bake_pbr_maps, export_roblox (manifest+SHA-256), capture_multiview." },
  plugins: { domain: "Guide", action: "plugins", description: "Hot-reloadable ESM user plugins integrated with _runWithSecurity and .d.ts catalog." },
};

export async function executeGuide(plusKernel, action, params = {}, meta = {}) {
  const rawAct = action || "overview";
  const actMap = {
    list_domains: "domains",
    list_actions: "actions",
    search: "find",
    explain: "inspect",
    diagnostics: "traces",
    last_errors: "traces",
  };
  const act = actMap[rawAct] || rawAct;
  const allSpecs = [...plusKernel.domains.values()];

  if (act === "overview" || act === "domains" || act === "capabilities") {
    const domains = allSpecs.map((s) => ({
      name: s.name,
      description: s.description,
      is_plugin: Boolean(s.isPlugin),
      total_actions: plusKernel._collectActionsForSpec(s).length,
      star_capabilities: s.starCapabilities || [],
      execute_one_liner: s.executeOneLiner || `await sakiro.${s.name}.${(s.simpleActions || [])[0] || "status"}()`,
      simple_actions: s.simpleActions || [],
      subdomains: [...(s.hostDomains || []), ...(s.studioSubdomains || [])],
    }));
    if (act === "capabilities") {
      return {
        ok: true,
        success: true,
        domain: "Guide",
        action: "capabilities",
        data: {
          product: meta.productName,
          version: meta.version,
          local_mode: process.env.SAKIRO_TOOL_MODE || process.env.ZULVAKO_TOOL_MODE || "full",
          remote_mode: process.env.SAKIRO_REMOTE_TOOL_MODE || process.env.ZULVAKO_REMOTE_TOOL_MODE || "full",
          domains_match_local_and_remote: (process.env.SAKIRO_TOOL_MODE || process.env.ZULVAKO_TOOL_MODE || "full") === (process.env.SAKIRO_REMOTE_TOOL_MODE || process.env.ZULVAKO_REMOTE_TOOL_MODE || "full"),
          total_domains: domains.length,
          total_actions: domains.reduce((acc, d) => acc + d.total_actions, 0),
          devtools_pro: true,
          mcp_app_ui: "ui://sakiro/dashboard.html",
          domains: domains.map((d) => ({
            name: d.name,
            total_actions: d.total_actions,
            key_actions: d.simple_actions,
          })),
        },
        error: null,
      };
    }
    return {
      ok: true,
      success: true,
      domain: "Guide",
      action: act,
      data: {
        product: meta.productName,
        version: meta.version,
        local_tool_mode: process.env.SAKIRO_TOOL_MODE || process.env.ZULVAKO_TOOL_MODE || "full",
        remote_tool_mode_default: process.env.SAKIRO_REMOTE_TOOL_MODE || process.env.ZULVAKO_REMOTE_TOOL_MODE || "full",
        cloudflare_tools: [...CLOUDFLARE_TOOL_NAMES],
        compact_tools: [...COMPACT_TOOL_NAMES],
        full_domains: allSpecs.filter((d) => !d.isPlugin).map((d) => d.name),
        tool_modes: ["full", "compact", "cloudflare"],
        security_profile: getSecurityProfile(),
        code_mode_facades: [
          "velo / desktop (understand, fastDiff, see, ocr, captureScreen, hud, mouse, keys, window)",
          "sh (pre-warmed PowerShell, sh.exec, sh.git, sh.bg, sh.pipeline)",
          "files (readLines, patch, multiPatch, outline, grep, tree, applyAndCheck)",
          "docs (wordRead, wordCreate, pdfRead, pdfCreate, excelRead, excelWrite, csv)",
          "browser (CDP launch, open, dom, click, fill, eval, screenshot) & web (fetch, dnsResolve)",
          "sys (telemetry, processes, services, clipboard, env, lastErrors) & debug (diagnostics, trace)",
          "parallel, mapLimit, batch, retry, sleep, state, jobs, snippets",
        ],
        plugins_loaded: plusKernel.pluginReport?.loaded?.length || 0,
        domains,
      },
      error: null,
    };
  }

  if (act === "actions") {
    const target = params.domain || params.target;
    if (target && plusKernel.domains.has(target)) {
      const spec = plusKernel.domains.get(target);
      return {
        ok: true,
        success: true,
        domain: "Guide",
        action: act,
        data: { domain: target, simple_actions: spec.simpleActions || [], all_actions: plusKernel._collectActionsForSpec(spec) },
        error: null,
      };
    }
    const all = {};
    for (const s of allSpecs) all[s.name] = plusKernel._collectActionsForSpec(s);
    return { ok: true, success: true, domain: "Guide", action: act, data: { actions_by_domain: all }, error: null };
  }

  if (act === "find") {
    const q = String(params.query || params.q || "").trim();
    const limit = Math.min(60, Math.max(1, Number(params.max_results || params.limit || 20)));
    const catalog = searchCatalogDts(plusKernel, q, { maxResults: limit, includeDts: params.include_dts !== false });
    const matches = (catalog?.matches || []).map((m) => ({
      domain: m.domain,
      action: m.action,
      kind: m.kind,
      score: m.score,
      description: m.description,
      example: m.example,
    }));
    return {
      ok: true,
      success: true,
      domain: "Guide",
      action: act,
      data: {
        query: q,
        count: matches.length,
        matches,
        dts: catalog?.dts || "",
      },
      error: null,
    };
  }

  if (act === "recipes") {
    return { ok: true, success: true, domain: "Guide", action: act, data: { recipes: RECIPES }, error: null };
  }

  if (act === "traces") {
    if (params.trace_id || params.id) {
      const tr = getTraceById(params.trace_id || params.id);
      if (!tr.ok) return { ok: false, success: false, domain: "Guide", action: act, error: tr.error };
      return { ok: true, success: true, domain: "Guide", action: act, data: tr, error: null };
    }
    return {
      ok: true,
      success: true,
      domain: "Guide",
      action: act,
      data: getDiagnostics({
        limit: params.limit,
        only_errors: rawAct === "last_errors" ? true : Boolean(params.only_errors),
        min_duration_ms: params.min_duration_ms,
      }),
      error: null,
    };
  }

  if (act === "plugins") {
    const op = String(params.op || "list").toLowerCase();
    if (op === "list") {
      const detailed = [...plusKernel.plugins.values()].map((p) => ({
        name: p.name,
        version: p.version,
        description: p.description,
        actions_count: p.actionNames.length,
        actions: p.actionNames.map((a) => ({
          name: a,
          risk: p.actions[a].rawRisk || "low",
          description: p.actions[a].description,
          params: p.actions[a].params,
        })),
      }));
      return {
        ok: true,
        success: true,
        domain: "Guide",
        action: act,
        data: {
          op: "list",
          plugins_dir: plusKernel.pluginReport?.plugins_dir,
          loaded_count: detailed.length,
          failed_count: plusKernel.pluginReport?.failed?.length || 0,
          loaded: detailed,
          failed: plusKernel.pluginReport?.failed || [],
        },
        error: null,
      };
    }

    if (op === "reload") {
      const report = await plusKernel.reloadPlugins(params.target_dir || undefined);
      return {
        ok: true,
        success: true,
        domain: "Guide",
        action: act,
        data: {
          op: "reload",
          reindexed: true,
          plugins_dir: report.plugins_dir,
          loaded_count: report.loaded.length,
          failed_count: report.failed.length,
          loaded: report.loaded,
          failed: report.failed,
        },
        error: null,
      };
    }

    if (op === "scaffold") {
      const rawName = String(params.name || "MyCustomPlugin").replace(/[^A-Za-z0-9_-]/g, "") || "MyCustomPlugin";
      const safeName = /^[A-Za-z]/.test(rawName) ? rawName : `Plugin${rawName}`;
      const slug = safeName.toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
      const template = `/**
 * Sakiro User Plugin — ${safeName}
 * Drop this .mjs file into SAKIRO_PLUGINS_DIR or ~/.sakiro/plugins and run Guide.plugins({ op: "reload" }).
 */
export default {
  name: "${safeName}",
  version: "1.0.0",
  description: "Plugin personalizado ${safeName} para Sakiro.",
  actions: {
    hello: {
      description: "Acción de ejemplo con validación de parámetros.",
      risk: "low", // "low" | "write" | "sensitive" | "critical"
      params: {
        name: { type: "string", required: true },
      },
      async handler(args, ctx) {
        return {
          greeting: \`Hola \${args.name} desde \${ctx.plugin.name} v\${ctx.plugin.version}\`,
        };
      },
    },
  },
};
`;
      let filePath = null;
      let written = false;
      if (params.target_dir) {
        const safeDir = validateSafePath(String(params.target_dir));
        fs.mkdirSync(safeDir, { recursive: true });
        filePath = path.join(safeDir, `${slug}.mjs`);
        if (fs.existsSync(filePath) && !params.overwrite) {
          return {
            ok: false,
            success: false,
            domain: "Guide",
            action: act,
            error: { code: "ALREADY_EXISTS", message: `Ya existe '${filePath}'. Usa overwrite: true para reemplazar.` },
          };
        }
        fs.writeFileSync(filePath, template, "utf8");
        written = true;
      }
      return {
        ok: true,
        success: true,
        domain: "Guide",
        action: act,
        data: { op: "scaffold", name: safeName, file_path: filePath, written, template },
        error: null,
      };
    }

    return {
      ok: false,
      success: false,
      domain: "Guide",
      action: act,
      error: { code: "INVALID_ARGUMENT", message: `op '${op}' no soportado en Guide.plugins. Usa: list, reload, scaffold.` },
    };
  }

  if (act === "doctor") {
    const checkBin = async (cmd, args = ["--version"]) => {
      try {
        const { stdout } = await execFileAsync(cmd, args, { timeout: 3000, windowsHide: true });
        return { available: true, version: String(stdout || "").trim().split(/\r?\n/)[0] };
      } catch (err) {
        return { available: false, error: err.code || err.message };
      }
    };
    const [python, ffmpeg, git, ytdlpRaw, dotnetRaw] = await Promise.all([
      checkBin("python", ["--version"]),
      checkBin("ffmpeg", ["-version"]),
      checkBin("git", ["--version"]),
      checkBin("yt-dlp", ["--version"]),
      checkBin("dotnet", ["--version"]),
    ]);
    let ytDlp = ytdlpRaw;
    if (!ytDlp.available && python.available) {
      const pyYt = await checkBin("python", ["-m", "yt_dlp", "--version"]);
      if (pyYt.available) ytDlp = { ...pyYt, via: "python -m yt_dlp" };
    }
    let dotnetInfo = dotnetRaw;
    if (!dotnetInfo.available) {
      const localAppDotnet = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
      const fallbackDotnet = path.join(localAppDotnet, "Microsoft", "dotnet", "dotnet.exe");
      if (fs.existsSync(fallbackDotnet)) {
        const fb = await checkBin(fallbackDotnet, ["--version"]);
        if (fb.available) dotnetInfo = { ...fb, path: fallbackDotnet, source: "localappdata" };
      }
    }
    const pwsh = detectPwsh();
    const cuStatus = await VELO_ACTIONS.velo_service.handler({ mode: "status", auto_start: false });

    const actionsTaken = [];
    const repairCommands = [];
    if (!cuStatus.data?.service_exe_exists) {
      repairCommands.push("dotnet publish services/velo-service -c Release -r win-x64 --self-contained true -o services/velo-service/bin/publish");
    }

    if (params.fix === true) {
      const gc = cleanStaleTempArtifacts({ maxAgeHours: params.max_age_hours ?? 6, rootDir: plusKernel.rootDir });
      actionsTaken.push({
        action: "clean_stale_temp_artifacts",
        removed_stage_count: gc.removed_stage_count,
        removed_tmp_count: gc.removed_tmp_count,
      });
      const snippetsDir = getSnippetsDir();
      if (!fs.existsSync(snippetsDir)) {
        fs.mkdirSync(snippetsDir, { recursive: true });
        actionsTaken.push({ action: "create_snippets_dir", path: snippetsDir });
      }
      const auditDir = path.dirname(plusKernel.hostEngine.audit.logPath);
      if (!fs.existsSync(auditDir)) {
        fs.mkdirSync(auditDir, { recursive: true });
        actionsTaken.push({ action: "create_audit_dir", path: auditDir });
      }
    }

    return {
      ok: true,
      success: true,
      domain: "Guide",
      action: act,
      data: {
        product: meta.productName,
        version: meta.version,
        node: process.version,
        security_profile: getSecurityProfile(),
        tool_mode_default: process.env.SAKIRO_TOOL_MODE || process.env.ZULVAKO_TOOL_MODE || "full",
        host_domains: plusKernel.hostEngine.domains.size,
        studio_subdomains: plusKernel.studioKernel?.subdomains?.size || 0,
        compressed_domains: plusKernel.domains.size,
        plugins: plusKernel.getPluginsMetadata(),
        tools: {
          python,
          ffmpeg,
          git,
          yt_dlp: ytDlp,
          dotnet: dotnetInfo,
          pwsh: pwsh.available
            ? { available: true, version: pwsh.version, path: pwsh.path }
            : { available: false, fallback: "powershell.exe 5.1" },
        },
        velo: cuStatus.data,
        fix_applied: params.fix === true,
        actions_taken: actionsTaken,
        repair_commands: repairCommands,
      },
      error: null,
    };
  }

  if (act === "inspect" || params.operation || params.action_name || params.topic) {
    const opQuery = String(params.operation || params.action_name || params.topic || "").trim();
    const normalized = opQuery;
    if (V7_TOPICS[normalized.toLowerCase()]) {
      return {
        ok: true,
        success: true,
        domain: "Guide",
        action: "explain",
        data: { version: meta.version, ...V7_TOPICS[normalized.toLowerCase()] },
        error: null,
      };
    }
    if (VELO_ACTIONS[normalized]) {
      return {
        ok: true,
        success: true,
        domain: "Guide",
        action: "explain",
        data: { domain: "Workspace", action: normalized, engine: "pulse-x", description: VELO_ACTIONS[normalized].description },
        error: null,
      };
    }
    for (const [domName, actionMap] of Object.entries(SIMPLE_ACTIONS)) {
      if (actionMap[normalized]) {
        return {
          ok: true,
          success: true,
          domain: "Guide",
          action: "explain",
          data: { domain: domName, action: normalized, description: actionMap[normalized].description },
          error: null,
        };
      }
    }
    // Check user plugins (accepts "action" or "PluginName.action")
    const [plugQ, plugActQ] = opQuery.includes(".") ? opQuery.split(".", 2) : [null, normalized];
    for (const plug of plusKernel.plugins.values()) {
      if (plugQ && plug.name.toLowerCase() !== plugQ.toLowerCase()) continue;
      const a = plug.actions[plugActQ];
      if (a) {
        return {
          ok: true,
          success: true,
          domain: "Guide",
          action: "explain",
          data: {
            engine: "plugin",
            domain: plug.name,
            action: a.name,
            plugin_version: plug.version,
            risk: a.risk,
            description: a.description,
            params: a.params,
          },
          error: null,
        };
      }
    }
    // Direct Host domain introspection (accepts "op" or "HostDomain.op")
    const [hostQ, hostOpQ] = opQuery.includes(".") ? opQuery.split(".", 2) : [null, opQuery];
    for (const [hName, hDef] of plusKernel.hostEngine.domains.entries()) {
      if (hostQ && hName.toLowerCase() !== hostQ.toLowerCase()) continue;
      const sp = hDef.operations.get(hostOpQ);
      if (sp) {
        return {
          ok: true,
          success: true,
          domain: "Guide",
          action: "explain",
          data: {
            engine: "host",
            host_domain: hName,
            operation: sp.name,
            description: sp.description,
            risk: sp.risk,
            json_schema: zodSchemaToSimpleJson(sp.inputSchema),
          },
          error: null,
        };
      }
    }
    // Direct Studio subdomain introspection (accepts "op" or "Subdomain.op")
    const [subQ, opQ] = opQuery.includes(".") ? opQuery.split(".", 2) : [null, opQuery];
    for (const [sName, sd] of (plusKernel.studioKernel?.subdomains?.entries() || [])) {
      if (subQ && sName.toLowerCase() !== subQ.toLowerCase()) continue;
      if (sd.operations?.[opQ]) {
        const opDef = sd.operations[opQ];
        return {
          ok: true,
          success: true,
          domain: "Guide",
          action: "explain",
          data: { engine: "studio", subdomain: sName, operation: opQ, description: opDef.description, params: opDef.params || {} },
          error: null,
        };
      }
    }
    return {
      ok: false,
      success: false,
      domain: "Guide",
      action: "explain",
      error: { code: "NOT_FOUND", message: `Operación o tema '${opQuery}' no encontrado.` },
    };
  }

  return executeGuide(plusKernel, "overview", params, meta);
}
