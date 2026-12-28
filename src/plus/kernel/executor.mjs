/**
 * SAKIRO v4.0 — KERNEL TOOL EXECUTOR
 * Routes the 6 modern domains (Workspace, Shell, Machine, Browser, Runner, Guide),
 * Compact 4-tool mode (Find, Run, Shell, Dispatch), Cloudflare 2-tool mode (search, execute),
 * plus silent backward-compatible aliases for legacy callers/tests.
 */

import { RiskLevel } from "../../../host/src/contracts.mjs";
import { redactData } from "../../../host/src/security/index.mjs";
import { SIMPLE_ACTIONS } from "../simple-actions.mjs";
import { LEGACY_DOMAIN_ALIASES } from "../domain-specs.mjs";
import { runCodeMode, runBatchMode, runCodeSearch, runCodeDescribe, runCodeSnippet } from "../code-mode.mjs";
import { VELO_ACTIONS } from "../velo-domain.mjs";
import { buildStructuredError } from "../diagnostics.mjs";

const LEGACY_ACTION_ALIASES = Object.freeze({
  Workspace: {
    quick_read: "file_read",
    quick_write: "file_write",
  },
  Shell: {
    run: "exec",
    run_bg: "bg",
    job_status: "jobs",
    job_stop: "stop",
    run_pipeline: "pipeline",
    git_inspect: "git",
    project_check: "check",
    list_sessions: "sessions",
    session: "run_session",
  },
  Browser: {
    cdp_status: "status",
    cdp_launch: "launch",
    cdp_targets: "tabs",
    cdp_open: "open",
    cdp_dom: "dom",
    cdp_click: "click",
    cdp_fill: "fill",
    cdp_eval: "eval",
    cdp_screenshot: "shot",
    cdp_closeTab: "close_tab",
    cdp_stop: "stop",
    test_connection: "probe",
  },
  Runner: {
    execute: "run",
    run_code: "run",
    search: "find",
    describe: "inspect",
    snippet: "macro",
  },
  Guide: {
    list_domains: "domains",
    list_actions: "actions",
    search: "find",
    explain: "inspect",
    diagnostics: "traces",
    last_errors: "traces",
  },
});

const READ_SIMPLE_ACTIONS = new Set([
  "file_read", "file_tree", "file_search", "file_batch_read", "file_outline", "workspace_brief",
  "jobs", "git", "git_summary", "ports", "which", "check", "sessions",
  "vitals", "procs", "clip_get", "env", "security", "audit", "snapshot", "disks", "service_status",
  "status", "health", "tabs", "dom", "shot", "element_shot", "probe", "fetch",
  "console", "network", "perf", "a11y", "styles", "wait_for",
  "find", "inspect", "capabilities",
]);

function resolveDomainName(name) {
  return LEGACY_DOMAIN_ALIASES[name] || name;
}

function resolveActionAlias(domain, action) {
  const map = LEGACY_ACTION_ALIASES[domain];
  return (map && map[action]) || action;
}

export async function executeKernelTool(kernel, rawToolName, rawArgs = {}, ctx = {}) {
  const toolName = String(rawToolName || "").trim();

  // Top-level cloudflare & compact shortcuts
  if (toolName === "search" || toolName === "Search" || toolName === "Find") {
    const { mergedParams, hostMeta } = kernel._extractActionAndParams(rawArgs);
    return kernel._runWithSecurity("Runner", "find", RiskLevel.READ, mergedParams, hostMeta, () => runCodeSearch(kernel, mergedParams), ctx);
  }
  if (toolName === "execute" || toolName === "Run") {
    const { mergedParams, hostMeta } = kernel._extractActionAndParams(rawArgs);
    return kernel._runWithSecurity("Runner", "run", RiskLevel.WRITE, mergedParams, hostMeta, () => runCodeMode(kernel, mergedParams, ctx), ctx);
  }

  // Compact mode dispatcher: Dispatch (alias: Plus)
  if (toolName === "Dispatch" || toolName === "Plus") {
    const rawDomain = String(rawArgs?.domain || "").trim();
    const domain = resolveDomainName(rawDomain);
    const action = String(rawArgs?.action || rawArgs?.operation || "").trim();
    if (!domain || !kernel.domains.has(domain)) {
      return buildStructuredError({
        domain: "Dispatch",
        action: rawDomain || action || "unknown",
        error_code: "NOT_FOUND",
        message: rawDomain
          ? `Unknown domain '${rawDomain}'. Use: ${[...kernel.domains.keys()].join(", ")}`
          : `Missing 'domain'. Use: ${[...kernel.domains.keys()].join(", ")}`,
        candidateActions: [...kernel.domains.keys()],
      });
    }
    if (!action) {
      return buildStructuredError({
        domain,
        action: "missing_action",
        error_code: "INVALID_ARGUMENT",
        message: `Missing 'action' for domain '${domain}'.`,
        candidateActions: kernel._collectActionsForSpec(kernel.domains.get(domain)).slice(0, 20),
      });
    }
    const { domain: _d, action: _a, operation: _o, args: nestedArgs, dry_run, ...rest } = rawArgs || {};
    const forwarded = {
      action,
      ...(rest || {}),
      ...(nestedArgs && typeof nestedArgs === "object" ? nestedArgs : {}),
      ...(dry_run !== undefined ? { dry_run } : {}),
    };
    return kernel.execute(domain, forwarded, ctx);
  }

  // Canonical domain lookup (with silent legacy alias resolution)
  const canonicalDomain = resolveDomainName(toolName);

  // Normalize Shell / Terminal ergonomic inputs
  if (canonicalDomain === "Shell" && rawArgs && typeof rawArgs === "object") {
    const normalized = { ...rawArgs };
    if (normalized.cmd !== undefined && normalized.command === undefined) {
      normalized.command = normalized.cmd;
      delete normalized.cmd;
    }
    if (!normalized.action && !normalized.operation && (normalized.command || normalized.file)) {
      normalized.action = "exec";
    }
    const tAct = String(normalized.action || normalized.operation || "").trim().toLowerCase();
    if (tAct === "session") normalized.action = "run_session";
    if (tAct === "job_status" || tAct === "job_logs" || tAct === "job_kill") {
      const { mergedParams, hostMeta } = kernel._extractActionAndParams(normalized);
      const jRisk = tAct === "job_kill" ? RiskLevel.WRITE : RiskLevel.READ;
      return kernel._runWithSecurity("Shell", tAct, jRisk, mergedParams, hostMeta, async () => {
        const id = String(mergedParams.job_id || mergedParams.id || "").trim();
        const res =
          tAct === "job_status"
            ? id
              ? kernel.jobManager.status(id)
              : { ok: true, jobs: kernel.jobManager.list() }
            : tAct === "job_logs"
            ? kernel.jobManager.logs(id)
            : kernel.jobManager.cancel(id);
        return {
          ok: res?.ok !== false,
          success: res?.ok !== false,
          domain: "Shell",
          action: tAct,
          data: res,
          error: res?.ok === false ? { code: "NOT_FOUND", message: res.error || "Job not found" } : null,
        };
      }, ctx);
    }
    rawArgs = normalized;
  }

  const spec = kernel.domains.get(canonicalDomain);
  if (!spec) {
    return buildStructuredError({
      domain: toolName,
      action: String(rawArgs?.action || rawArgs?.operation || "unknown"),
      error_code: "NOT_FOUND",
      message: `Unknown domain '${toolName}'. Use: ${[...kernel.domains.keys()].join(", ")}`,
      candidateActions: [...kernel.domains.keys()],
    });
  }

  const { resolvedAction: rawAction, subtool, mergedParams, hostMeta, studioMeta } = kernel._extractActionAndParams(rawArgs);
  const resolvedAction = resolveActionAlias(canonicalDomain, rawAction);

  // Guide domain (kept name!)
  if (canonicalDomain === "Guide") {
    const act = resolvedAction || "overview";
    return kernel._runWithSecurity("Guide", act, RiskLevel.READ, mergedParams, hostMeta, () => kernel._executeGuide(rawAction || "overview", mergedParams), ctx);
  }

  // User-loaded ESM plugin domain
  if (spec.isPlugin && kernel.plugins.has(canonicalDomain)) {
    const plugin = kernel.plugins.get(canonicalDomain);
    if (!resolvedAction) {
      return {
        ok: false,
        success: false,
        domain: canonicalDomain,
        error: { code: "INVALID_ARGUMENT", message: `Missing 'action' in plugin '${canonicalDomain}'. Actions: ${plugin.actionNames.join(", ")}` },
      };
    }
    const actDef = plugin.actions[resolvedAction];
    if (!actDef) {
      return {
        ok: false,
        success: false,
        domain: canonicalDomain,
        action: resolvedAction,
        error: { code: "NOT_FOUND", message: `Action '${resolvedAction}' not found in plugin '${canonicalDomain}'. Actions: ${plugin.actionNames.join(", ")}` },
      };
    }
    return kernel._runWithSecurity(canonicalDomain, resolvedAction, actDef.risk, mergedParams, hostMeta, async () => {
      const rawResult = await actDef.handler(mergedParams, {
        ...ctx,
        plugin: { name: plugin.name, version: plugin.version },
        hostMeta,
      });
      if (rawResult && typeof rawResult === "object" && typeof rawResult.ok === "boolean" && "data" in rawResult) {
        return { ...rawResult, domain: canonicalDomain, action: resolvedAction, data: redactData(rawResult.data) };
      }
      return { ok: true, success: true, domain: canonicalDomain, action: resolvedAction, data: redactData(rawResult), error: null };
    }, ctx);
  }

  // Runner domain (renamed from Code)
  if (canonicalDomain === "Runner") {
    const act = resolvedAction || "run";
    if (act === "find") return kernel._runWithSecurity("Runner", "find", RiskLevel.READ, mergedParams, hostMeta, () => runCodeSearch(kernel, mergedParams), ctx);
    if (act === "inspect") return kernel._runWithSecurity("Runner", "inspect", RiskLevel.READ, mergedParams, hostMeta, () => runCodeDescribe(kernel, mergedParams), ctx);
    if (act === "macro") {
      const snOp = String(mergedParams.op || "list").toLowerCase();
      const snRisk = snOp === "list" || snOp === "get" ? RiskLevel.READ : RiskLevel.WRITE;
      return kernel._runWithSecurity("Runner", `macro.${snOp}`, snRisk, mergedParams, hostMeta, () => runCodeSnippet(kernel, mergedParams, ctx), ctx);
    }
    if (act === "run") return kernel._runWithSecurity("Runner", "run", RiskLevel.WRITE, mergedParams, hostMeta, () => runCodeMode(kernel, mergedParams, ctx), ctx);
    if (act === "batch") return kernel._runWithSecurity("Runner", "batch", RiskLevel.WRITE, mergedParams, hostMeta, () => runBatchMode(kernel, mergedParams, ctx), ctx);
    if (act === "benchmark") {
      return kernel._runWithSecurity("Runner", "benchmark", RiskLevel.WRITE, mergedParams, hostMeta, async () => {
        const iterations = Math.min(Math.max(Number(mergedParams.iterations || 3), 1), 10);
        const code = String(mergedParams.code || "return await sakiro.Guide.capabilities();");
        const samples = [];
        for (let i = 0; i < iterations; i++) {
          const t0 = performance.now();
          const res = await runCodeMode(kernel, { ...mergedParams, code, compact: true }, ctx);
          samples.push({ run: i + 1, ok: res?.ok !== false, ms: Number((performance.now() - t0).toFixed(2)) });
        }
        const times = samples.map((s) => s.ms).sort((a, b) => a - b);
        const avg = Number((times.reduce((a, b) => a + b, 0) / times.length).toFixed(2));
        const p95 = times[Math.min(times.length - 1, Math.floor(times.length * 0.95))];
        return {
          ok: samples.every((s) => s.ok),
          success: samples.every((s) => s.ok),
          domain: "Runner",
          action: "benchmark",
          data: { iterations, min_ms: times[0], avg_ms: avg, p95_ms: p95, max_ms: times[times.length - 1], samples },
          error: null,
        };
      }, ctx);
    }
    if (act === "workflow") {
      return kernel._runWithSecurity("Runner", "workflow", RiskLevel.WRITE, mergedParams, hostMeta, async () => {
        const wf = String(mergedParams.name || mergedParams.workflow || "workspace_health").toLowerCase();
        const templates = {
          workspace_health: [
            { domain: "Workspace", action: "workspace_brief", args: { path: mergedParams.path || "." } },
            { domain: "Shell", action: "git_summary", args: { repo_path: mergedParams.path || "." } },
            { domain: "Machine", action: "vitals", args: {} },
          ],
          full_audit: [
            { domain: "Machine", action: "snapshot", args: {} },
            { domain: "Shell", action: "which", args: {} },
            { domain: "Browser", action: "health", args: {} },
            { domain: "Guide", action: "capabilities", args: {} },
          ],
          browser_audit: [
            { domain: "Browser", action: "health", args: {} },
            { domain: "Browser", action: "audit", args: {} },
          ],
        };
        const calls = templates[wf];
        if (!calls) {
          return {
            ok: false,
            success: false,
            domain: "Runner",
            action: "workflow",
            error: { code: "NOT_FOUND", message: `Unknown workflow '${wf}'. Available: ${Object.keys(templates).join(", ")}` },
          };
        }
        return runBatchMode(kernel, { calls, parallel: true }, ctx);
      }, ctx);
    }
    return {
      ok: false,
      success: false,
      domain: "Runner",
      action: act,
      error: { code: "NOT_FOUND", message: `Unknown action '${act}' in Runner. Use: run, batch, find, inspect, macro, benchmark, workflow.` },
    };
  }

  // Workspace Velo actions (kept name!)
  if (canonicalDomain === "Workspace" && VELO_ACTIONS[resolvedAction]) {
    const svcMode = String(mergedParams.mode || "status").toLowerCase();
    const actDo = String(mergedParams.do || mergedParams.act || "click").toLowerCase();
    const isSensitive =
      (resolvedAction === "velo_service" && (svcMode === "stop" || svcMode === "launch_vdd")) ||
      (resolvedAction === "velo_act" && actDo === "close" && mergedParams.force === true);
    const risk =
      resolvedAction === "velo_see" || (resolvedAction === "velo_service" && !isSensitive)
        ? RiskLevel.READ
        : isSensitive
        ? RiskLevel.SENSITIVE
        : RiskLevel.WRITE;
    return kernel._runWithSecurity("Workspace", resolvedAction, risk, mergedParams, hostMeta, () => VELO_ACTIONS[resolvedAction].handler(mergedParams, ctx), ctx);
  }

  if (!resolvedAction) {
    return {
      ok: false,
      success: false,
      domain: canonicalDomain,
      error: {
        code: "INVALID_ARGUMENT",
        message: `Missing 'action' in ${canonicalDomain}. Use Guide(action='actions', domain='${canonicalDomain}') to list actions.`,
      },
    };
  }

  // 1. Simple / composite actions
  const simpleMap = SIMPLE_ACTIONS[canonicalDomain];
  if (simpleMap && simpleMap[resolvedAction]) {
    const simpleRisk = READ_SIMPLE_ACTIONS.has(resolvedAction) ? RiskLevel.READ : RiskLevel.WRITE;
    const runSimple = () =>
      simpleMap[resolvedAction].handler(
        { hostEngine: kernel.hostEngine, studioKernel: kernel.studioKernel, plusKernel: kernel },
        mergedParams,
        { ...ctx, hostMeta, studioMeta }
      );
    if (canonicalDomain === "Browser" || ctx?.isRemote) {
      return kernel._runWithSecurity(canonicalDomain, resolvedAction, simpleRisk, mergedParams, hostMeta, runSimple, ctx);
    }
    return runSimple();
  }

  // 2. Parse Subdomain.op if dotted
  let targetSub = subtool || null;
  let targetOp = resolvedAction;
  if (resolvedAction.includes(".")) {
    const [prefix, ...rest] = resolvedAction.split(".");
    targetSub = prefix;
    targetOp = rest.join(".");
  }

  // 3. Route to Host Engine
  if (targetSub && spec.hostDomains.includes(targetSub)) {
    const hd = kernel.hostEngine.domains.get(targetSub);
    const opRisk = hd?.operations.get(targetOp)?.risk || RiskLevel.WRITE;
    if (ctx?.isRemote) {
      return kernel._runWithSecurity(targetSub, targetOp, opRisk, mergedParams, hostMeta, () =>
        kernel.hostEngine.execute(targetSub, { operation: targetOp, args: mergedParams, ...hostMeta }), ctx);
    }
    return kernel.hostEngine.execute(targetSub, { operation: targetOp, args: mergedParams, ...hostMeta });
  }
  if (!targetSub) {
    for (const hName of spec.hostDomains) {
      const hd = kernel.hostEngine.domains.get(hName);
      if (hd && hd.operations.has(targetOp)) {
        const opRisk = hd.operations.get(targetOp)?.risk || RiskLevel.WRITE;
        if (ctx?.isRemote) {
          return kernel._runWithSecurity(hName, targetOp, opRisk, mergedParams, hostMeta, () =>
            kernel.hostEngine.execute(hName, { operation: targetOp, args: mergedParams, ...hostMeta }), ctx);
        }
        return kernel.hostEngine.execute(hName, { operation: targetOp, args: mergedParams, ...hostMeta });
      }
    }
  }

  return buildStructuredError({
    domain: canonicalDomain,
    action: rawAction || resolvedAction,
    error_code: "NOT_FOUND",
    message: `Action '${rawAction}' not found in ${canonicalDomain}. Use Guide(action='actions', domain='${canonicalDomain}') to list options.`,
    candidateActions: kernel._collectActionsForSpec(spec),
  });
}
