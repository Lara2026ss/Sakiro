/**
 * ZULVAKO v5.0.0 — SIMPLE & ADVANCED COMPOSITE ACTIONS
 * High-level, ergonomic "quick_*" actions layered on top of Host Engine & Studio Kernel.
 */

import path from "node:path";
import net from "node:net";
import { CDP_ACTIONS } from "./cdp-bridge.mjs";

function okEnvelope(domain, action, data) {
  return { ok: true, success: true, domain, action, operation: action, data, error: null };
}

function errEnvelope(domain, action, message, code = "EXECUTION_ERROR") {
  return { ok: false, success: false, domain, action, operation: action, data: null, error: { code, message } };
}

export const SIMPLE_ACTIONS = {
  Workspace: {
    quick_read: {
      description: "Lee automáticamente texto/código, Word (.docx), Excel (.xlsx), PDF (.pdf) o CSV según la extensión.",
      handler: async ({ hostEngine }, params) => {
        const filePath = params.path || params.file_path || params.file;
        if (!filePath) return errEnvelope("Workspace", "quick_read", "Falta el parámetro 'path'.", "INVALID_ARGUMENT");
        const ext = path.extname(String(filePath)).toLowerCase();
        if (ext === ".docx") return hostEngine.execute("Documents", { operation: "word_read", args: { path: filePath, ...params } });
        if (ext === ".xlsx" || ext === ".xls") return hostEngine.execute("Documents", { operation: "excel_read", args: { path: filePath, ...params } });
        if (ext === ".pdf") return hostEngine.execute("Documents", { operation: "pdf_read", args: { path: filePath, ...params } });
        if (ext === ".csv") return hostEngine.execute("Documents", { operation: "csv_read_write", args: { mode: "read", path: filePath, ...params } });
        return hostEngine.execute("Files", { operation: "read_text", args: { path: filePath, ...params } });
      },
    },
    quick_write: {
      description: "Escribe o crea archivos de texto/código, Word (.docx), Excel (.xlsx), PDF (.pdf) o CSV según la extensión.",
      handler: async ({ hostEngine }, params, ctx) => {
        const filePath = params.path || params.file_path || params.file;
        if (!filePath) return errEnvelope("Workspace", "quick_write", "Falta el parámetro 'path'.", "INVALID_ARGUMENT");
        const ext = path.extname(String(filePath)).toLowerCase();
        const meta = ctx?.hostMeta || {};
        if (ext === ".docx") return hostEngine.execute("Documents", { operation: "word_create", args: { path: filePath, ...params }, ...meta });
        if (ext === ".xlsx") return hostEngine.execute("Documents", { operation: "excel_write", args: { path: filePath, ...params }, ...meta });
        if (ext === ".pdf") return hostEngine.execute("Documents", { operation: "pdf_create", args: { path: filePath, ...params }, ...meta });
        if (ext === ".csv") return hostEngine.execute("Documents", { operation: "csv_read_write", args: { mode: "write", path: filePath, ...params }, ...meta });
        return hostEngine.execute("Files", { operation: "write_text", args: { path: filePath, ...params }, ...meta });
      },
    },
  },

  Terminal: {
    run: {
      description: "Ejecuta un comando en terminal (auto pwsh/5.1, o shell='cmd', sesión persistente, tail/grep, UTF-8).",
      handler: async ({ hostEngine }, params, ctx) => {
        const command = params.command || params.cmd || params.script;
        if (!command) return errEnvelope("Terminal", "run", "Falta el parámetro 'command'.", "INVALID_ARGUMENT");
        const shell = String(params.shell || "auto").toLowerCase();
        const op = shell === "cmd" ? "run_cmd" : "run_powershell";
        const { cmd: _c, script: _sc, ...rest } = params;
        const reason = params.reason || `Terminal.run: ${String(command).slice(0, 60)}`;
        return hostEngine.execute("Shell", { operation: op, args: { command, reason, shell, ...rest }, ...(ctx?.hostMeta || {}) });
      },
    },
    exec_file: {
      description: "Vía rápida directa vía execFile sin interpolar shell (git, node, npm, dotnet, python).",
      handler: async ({ hostEngine }, params, ctx) => {
        if (!params.bin) return errEnvelope("Terminal", "exec_file", "Falta el parámetro 'bin'.", "INVALID_ARGUMENT");
        const { argv, args: rawArgs, ...rest } = params;
        const binArgs = Array.isArray(argv) ? argv : Array.isArray(rawArgs) ? rawArgs : [];
        return hostEngine.execute("Shell", { operation: "exec_file", args: { ...rest, bin: params.bin, args: binArgs }, ...(ctx?.hostMeta || {}) });
      },
    },
    list_sessions: {
      description: "Lista las sesiones PowerShell persistentes activas.",
      handler: async ({ hostEngine }) => hostEngine.execute("Shell", { operation: "list_sessions", args: {} }),
    },
    close_session: {
      description: "Cierra una sesión PowerShell persistente o todas (all: true).",
      handler: async ({ hostEngine }, params) => hostEngine.execute("Shell", { operation: "close_session", args: params || {} }),
    },
    run_bg: {
      description: "Inicia un comando en segundo plano y devuelve su job_id para monitorear luego.",
      handler: async ({ hostEngine }, params, ctx) => {
        const command = params.command || params.cmd;
        if (!command) return errEnvelope("Terminal", "run_bg", "Falta el parámetro 'command'.", "INVALID_ARGUMENT");
        const reason = params.reason || `Terminal.run_bg: ${String(command).slice(0, 60)}`;
        return hostEngine.execute("Shell", { operation: "run_background", args: { command, reason, ...params }, ...(ctx?.hostMeta || {}) });
      },
    },
    job_status: {
      description: "Lista jobs en segundo plano o consulta la salida de un job_id específico.",
      handler: async ({ hostEngine }, params) => {
        if (params.job_id || params.id) {
          return hostEngine.execute("Shell", { operation: "get_job_output", args: { job_id: params.job_id || params.id, ...params } });
        }
        return hostEngine.execute("Shell", { operation: "list_jobs", args: params });
      },
    },
    job_stop: {
      description: "Detiene un job en segundo plano por job_id.",
      handler: async ({ hostEngine }, params) => {
        const jobId = params.job_id || params.id;
        if (!jobId) return errEnvelope("Terminal", "job_stop", "Falta 'job_id'.", "INVALID_ARGUMENT");
        return hostEngine.execute("Shell", { operation: "stop_job", args: { job_id: jobId } });
      },
    },
    run_pipeline: {
      description: "Ejecuta una secuencia de pasos de terminal (steps: [{command, cwd?, continue_on_error?}]) y devuelve resumen por paso.",
      handler: async ({ hostEngine }, params, ctx) => {
        const steps = Array.isArray(params.steps) ? params.steps : [];
        if (steps.length === 0) return errEnvelope("Terminal", "run_pipeline", "Falta array 'steps' con al menos 1 comando.", "INVALID_ARGUMENT");
        const results = [];
        let allOk = true;
        const meta = ctx?.hostMeta || {};
        for (let i = 0; i < steps.length; i++) {
          const step = typeof steps[i] === "string" ? { command: steps[i] } : steps[i];
          const op = String(step.shell || "powershell").toLowerCase() === "cmd" ? "run_cmd" : "run_powershell";
          const res = await hostEngine.execute("Shell", {
            operation: op,
            args: {
              command: step.command,
              reason: step.reason || params.reason || `Terminal.run_pipeline step ${i + 1}`,
              cwd: step.cwd || params.cwd,
              timeout_sec: step.timeout_sec || params.timeout_sec,
            },
            ...meta,
          });
          results.push({ step: i + 1, command: step.command, ok: res.ok, data: res.data, error: res.error });
          if (!res.ok) {
            allOk = false;
            if (!step.continue_on_error && !params.continue_on_error) break;
          }
        }
        return allOk
          ? okEnvelope("Terminal", "run_pipeline", { steps_completed: results.length, total_steps: steps.length, results })
          : { ok: false, success: false, domain: "Terminal", action: "run_pipeline", operation: "run_pipeline", data: { steps_completed: results.length, total_steps: steps.length, results }, error: { code: "PIPELINE_FAILED", message: "Uno o más pasos del pipeline fallaron." } };
      },
    },
    git_inspect: {
      description: "Inspecciona estado del repositorio Git y vista previa del diff en una sola acción.",
      handler: async ({ hostEngine }, params, ctx) => {
        const repoPath = params.repo_path || params.cwd || params.path || process.cwd();
        const meta = ctx?.hostMeta || {};
        const [statusRes, diffRes] = await Promise.all([
          hostEngine.execute("Dev", { operation: "inspect_git_repo", args: { repo_path: repoPath }, ...meta }),
          hostEngine.execute("Dev", { operation: "git_diff_preview", args: { repo_path: repoPath, staged: Boolean(params.staged) }, ...meta }),
        ]);
        return okEnvelope("Terminal", "git_inspect", {
          repo: statusRes.ok ? statusRes.data : statusRes.error,
          diff: diffRes.ok ? diffRes.data : diffRes.error,
        });
      },
    },
    project_check: {
      description: "Detecta toolchains del proyecto y ejecuta pruebas o linter automáticamente.",
      handler: async ({ hostEngine }, params, ctx) => {
        const projectPath = params.project_path || params.cwd || params.path || process.cwd();
        const meta = ctx?.hostMeta || {};
        const tc = await hostEngine.execute("Dev", { operation: "detect_toolchains", args: {}, ...meta });
        const testRes = await hostEngine.execute("Dev", {
          operation: "run_tests_or_linter",
          args: { project_path: projectPath, command: params.command },
          ...meta,
        });
        return okEnvelope("Terminal", "project_check", {
          toolchains: tc.ok ? tc.data : tc.error,
          check: testRes.ok ? testRes.data : testRes.error,
        });
      },
    },
  },

  Web: {
    ...CDP_ACTIONS,
    test_connection: {
      description: "Prueba rápida de conectividad TCP o HTTP/HTTPS (url o host+port) devolviendo latencia en ms y estado.",
      handler: async (_engines, params) => {
        const started = Date.now();
        if (params.url) {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), Math.min(Number(params.timeout_ms || 5000), 30_000));
          timer.unref?.();
          try {
            const res = await fetch(params.url, { method: params.method || "HEAD", signal: ctrl.signal });
            return okEnvelope("Web", "test_connection", {
              type: "http",
              url: params.url,
              reachable: true,
              status: res.status,
              ok: res.ok,
              latency_ms: Date.now() - started,
            });
          } catch (err) {
            return okEnvelope("Web", "test_connection", {
              type: "http",
              url: params.url,
              reachable: false,
              error: err?.message || String(err),
              latency_ms: Date.now() - started,
            });
          } finally {
            clearTimeout(timer);
          }
        }
        const host = params.host || "127.0.0.1";
        const port = Number(params.port);
        if (!Number.isFinite(port) || port < 1 || port > 65535) {
          return errEnvelope("Web", "test_connection", "Proporciona 'url' o 'host' + 'port' válidos.", "INVALID_ARGUMENT");
        }
        const timeoutMs = Math.min(Number(params.timeout_ms || 3000), 30_000);
        return new Promise((resolve) => {
          const sock = new net.Socket();
          let done = false;
          const finish = (reachable, error = null) => {
            if (done) return;
            done = true;
            sock.destroy();
            resolve(okEnvelope("Web", "test_connection", { type: "tcp", host, port, reachable, error, latency_ms: Date.now() - started }));
          };
          sock.setTimeout(timeoutMs);
          sock.once("connect", () => finish(true));
          sock.once("timeout", () => finish(false, "TIMEOUT"));
          sock.once("error", (e) => finish(false, e.code || e.message));
          sock.connect(port, host);
        });
      },
    },
  },
};
