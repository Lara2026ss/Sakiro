/**
 * SAKIRO v4.0 — MODERN COMPOSITE ACTIONS
 * Fast, zero-bloat ergonomic actions layered on top of Host Engine & CDP bridge.
 * Domains: Workspace, Shell, Machine, Browser.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { CDP_ACTIONS, DEVTOOLS_ACTIONS, cdpStatus, cdpEval } from "./cdp-bridge.mjs";

const execFileAsync = promisify(execFile);

function okEnvelope(domain, action, data) {
  return { ok: true, success: true, domain, action, operation: action, data, error: null };
}

function errEnvelope(domain, action, message, code = "EXECUTION_ERROR") {
  return { ok: false, success: false, domain, action, operation: action, data: null, error: { code, message } };
}

// Re-map CDP_ACTIONS cleanly into Browser domain names (short, intuitive, LLM-friendly)
const BROWSER_CDP_ACTIONS = {
  status: CDP_ACTIONS.cdp_status,
  launch: CDP_ACTIONS.cdp_launch,
  tabs: CDP_ACTIONS.cdp_targets,
  open: CDP_ACTIONS.cdp_open,
  dom: CDP_ACTIONS.cdp_dom,
  click: CDP_ACTIONS.cdp_click,
  fill: CDP_ACTIONS.cdp_fill,
  eval: CDP_ACTIONS.cdp_eval,
  shot: CDP_ACTIONS.cdp_screenshot,
  close_tab: CDP_ACTIONS.cdp_closeTab,
  stop: CDP_ACTIONS.cdp_stop,
};

export const SIMPLE_ACTIONS = {
  Workspace: {
    file_read: {
      description: "Smart file reader: auto-detects text/code, .docx, .xlsx, .pdf, or .csv by extension.",
      handler: async ({ hostEngine }, params) => {
        const filePath = params.path || params.file_path || params.file;
        if (!filePath) return errEnvelope("Workspace", "file_read", "Missing 'path'.", "INVALID_ARGUMENT");
        const ext = path.extname(String(filePath)).toLowerCase();
        if (ext === ".docx") return hostEngine.execute("Documents", { operation: "word_read", args: { path: filePath, ...params } });
        if (ext === ".xlsx" || ext === ".xls") return hostEngine.execute("Documents", { operation: "excel_read", args: { path: filePath, ...params } });
        if (ext === ".pdf") return hostEngine.execute("Documents", { operation: "pdf_read", args: { path: filePath, ...params } });
        if (ext === ".csv") return hostEngine.execute("Documents", { operation: "csv_read_write", args: { mode: "read", path: filePath, ...params } });
        return hostEngine.execute("Files", { operation: "read_text", args: { path: filePath, ...params } });
      },
    },
    file_write: {
      description: "Smart file writer: creates/writes text/code, .docx, .xlsx, .pdf, or .csv by extension.",
      handler: async ({ hostEngine }, params, ctx) => {
        const filePath = params.path || params.file_path || params.file;
        if (!filePath) return errEnvelope("Workspace", "file_write", "Missing 'path'.", "INVALID_ARGUMENT");
        const ext = path.extname(String(filePath)).toLowerCase();
        const meta = ctx?.hostMeta || {};
        if (ext === ".docx") return hostEngine.execute("Documents", { operation: "word_create", args: { path: filePath, ...params }, ...meta });
        if (ext === ".xlsx") return hostEngine.execute("Documents", { operation: "excel_write", args: { path: filePath, ...params }, ...meta });
        if (ext === ".pdf") return hostEngine.execute("Documents", { operation: "pdf_create", args: { path: filePath, ...params }, ...meta });
        if (ext === ".csv") return hostEngine.execute("Documents", { operation: "csv_read_write", args: { mode: "write", path: filePath, ...params }, ...meta });
        return hostEngine.execute("Files", { operation: "write_text", args: { path: filePath, ...params }, ...meta });
      },
    },
    file_patch: {
      description: "Atomic search-and-replace patch on a text/code file with automatic backup.",
      handler: async ({ hostEngine }, params, ctx) => {
        const filePath = params.path || params.file_path || params.file;
        if (!filePath) return errEnvelope("Workspace", "file_patch", "Missing 'path'.", "INVALID_ARGUMENT");
        return hostEngine.execute("Files", { operation: "patch_atomic", args: { path: filePath, ...params }, ...(ctx?.hostMeta || {}) });
      },
    },
    file_tree: {
      description: "Fast bounded directory tree snapshot.",
      handler: async ({ hostEngine }, params) => {
        const { path: p, dir, root, directory, max_depth, ...rest } = params || {};
        const target = directory || p || dir || root || process.cwd();
        return hostEngine.execute("Files", {
          operation: "directory_tree",
          args: { directory: target, ...(max_depth !== undefined ? { max_depth } : {}), ...rest },
        });
      },
    },
    file_search: {
      description: "Fast content/filename search inside a workspace directory.",
      handler: async ({ hostEngine }, params) => {
        const { path: p, dir, root, directory, ...rest } = params || {};
        const target = directory || p || dir || root || process.cwd();
        return hostEngine.execute("Files", { operation: "search_fast", args: { directory: target, ...rest } });
      },
    },
    file_batch_read: {
      description: "Read multiple files in parallel in 1 call (returns content, bytes, line_count, and graceful missing flags).",
      handler: async (_engines, params) => {
        const paths = Array.isArray(params.paths) ? params.paths.slice(0, 20) : [];
        if (paths.length === 0) return errEnvelope("Workspace", "file_batch_read", "Provide non-empty 'paths' array.", "INVALID_ARGUMENT");
        const maxChars = Math.min(Math.max(Number(params.max_chars_per_file || 8000), 200), 32000);
        const results = await Promise.all(
          paths.map(async (rawPath) => {
            const p = path.resolve(String(rawPath));
            try {
              const stat = fs.statSync(p);
              if (!stat.isFile()) return { path: p, ok: false, error: "NOT_A_FILE" };
              const raw = fs.readFileSync(p, "utf8");
              return {
                path: p,
                ok: true,
                bytes: stat.size,
                lines: raw.split(/\r?\n/).length,
                truncated: raw.length > maxChars,
                content: raw.slice(0, maxChars),
              };
            } catch (e) {
              return { path: p, ok: false, error: e?.code || e?.message || "READ_ERROR" };
            }
          })
        );
        return okEnvelope("Workspace", "file_batch_read", { count: results.length, ok_count: results.filter((r) => r.ok).length, files: results });
      },
    },
    file_outline: {
      description: "Fast lightweight symbol/structure outline (exports, functions, classes, markdown headings) without parsing overhead.",
      handler: async (_engines, params) => {
        const rawPath = params.path || params.file_path || params.file;
        if (!rawPath) return errEnvelope("Workspace", "file_outline", "Missing 'path'.", "INVALID_ARGUMENT");
        const p = path.resolve(String(rawPath));
        try {
          const lines = fs.readFileSync(p, "utf8").split(/\r?\n/);
          const symbols = [];
          const ext = path.extname(p).toLowerCase();
          for (let i = 0; i < lines.length && symbols.length < 120; i++) {
            const ln = lines[i];
            if (ext === ".md") {
              const m = ln.match(/^(#{1,4})\s+(.+)/);
              if (m) symbols.push({ line: i + 1, kind: `h${m[1].length}`, name: m[2].trim().slice(0, 80) });
            } else {
              const m = ln.match(/^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(function|class|const|let|def)\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
              if (m) symbols.push({ line: i + 1, kind: m[1], name: m[2] });
            }
          }
          return okEnvelope("Workspace", "file_outline", { path: p, total_lines: lines.length, count: symbols.length, symbols });
        } catch (e) {
          return errEnvelope("Workspace", "file_outline", e?.message || String(e), e?.code || "READ_ERROR");
        }
      },
    },
    workspace_brief: {
      description: "One-shot project orientation: top-level entries, manifest summary (package.json/pyproject.toml), and key config flags.",
      handler: async (_engines, params) => {
        const root = path.resolve(String(params.path || params.dir || process.cwd()));
        try {
          const entries = fs.readdirSync(root, { withFileTypes: true }).slice(0, 60).map((d) => ({
            name: d.name,
            type: d.isDirectory() ? "dir" : "file",
          }));
          let pkg = null;
          const pkgPath = path.join(root, "package.json");
          if (fs.existsSync(pkgPath)) {
            const parsed = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
            pkg = {
              name: parsed.name,
              version: parsed.version,
              type: parsed.type || "commonjs",
              scripts: Object.keys(parsed.scripts || {}).slice(0, 20),
              deps_count: Object.keys(parsed.dependencies || {}).length,
            };
          }
          return okEnvelope("Workspace", "workspace_brief", {
            root,
            entries_count: entries.length,
            has_git: fs.existsSync(path.join(root, ".git")),
            has_package_json: Boolean(pkg),
            has_pyproject: fs.existsSync(path.join(root, "pyproject.toml")),
            package: pkg,
            entries,
          });
        } catch (e) {
          return errEnvelope("Workspace", "workspace_brief", e?.message || String(e), e?.code || "IO_ERROR");
        }
      },
    },
    file_to_markdown: {
      description: "Convert .docx, .xlsx, .pdf, .csv, .html, or plain text into clean bounded LLM-ready Markdown in 1 call.",
      handler: async ({ hostEngine }, params) => {
        const filePath = params.path || params.file_path || params.file;
        if (!filePath) return errEnvelope("Workspace", "file_to_markdown", "Missing 'path'.", "INVALID_ARGUMENT");
        const abs = path.resolve(String(filePath));
        const ext = path.extname(abs).toLowerCase();
        const maxChars = Math.min(Math.max(Number(params.max_chars || 16000), 500), 60000);
        try {
          let rawText = "";
          if (ext === ".docx") {
            const r = await hostEngine.execute("Documents", { operation: "word_read", args: { path: abs } });
            rawText = String(r?.data?.text || r?.data?.content || JSON.stringify(r?.data || {}));
          } else if (ext === ".xlsx" || ext === ".xls") {
            const r = await hostEngine.execute("Documents", { operation: "excel_read", args: { path: abs } });
            rawText = JSON.stringify(r?.data || {}, null, 2);
          } else if (ext === ".pdf") {
            const r = await hostEngine.execute("Documents", { operation: "pdf_read", args: { path: abs } });
            rawText = String(r?.data?.text || r?.data?.content || JSON.stringify(r?.data || {}));
          } else if (ext === ".csv") {
            const r = await hostEngine.execute("Documents", { operation: "csv_read_write", args: { mode: "read", path: abs } });
            const rows = Array.isArray(r?.data?.rows) ? r.data.rows : [];
            if (rows.length > 0) {
              const cols = Object.keys(rows[0]);
              rawText = [
                `| ${cols.join(" | ")} |`,
                `| ${cols.map(() => "---").join(" | ")} |`,
                ...rows.slice(0, 100).map((row) => `| ${cols.map((c) => String(row[c] ?? "").replace(/\|/g, "\\|")).join(" | ")} |`),
              ].join("\n");
            }
          } else {
            const r = await hostEngine.execute("Files", { operation: "read_text", args: { path: abs } });
            rawText = String(r?.data?.content || r?.data?.text || "");
            if (ext === ".html" || ext === ".htm") {
              rawText = rawText
                .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, "")
                .replace(/<[^>]+>/g, " ")
                .replace(/\s{2,}/g, " ")
                .trim();
            }
          }
          const md = `# ${path.basename(abs)}\n\n${rawText.slice(0, maxChars)}`;
          return okEnvelope("Workspace", "file_to_markdown", {
            path: abs,
            format: ext || "text",
            truncated: rawText.length > maxChars,
            chars: md.length,
            markdown: md,
          });
        } catch (e) {
          return errEnvelope("Workspace", "file_to_markdown", e?.message || String(e), e?.code || "CONVERT_ERROR");
        }
      },
    },
  },

  Shell: {
    exec: {
      description: "Run command in pre-warmed PowerShell (~25-80ms, UTF-8), cmd, or cold shell. Supports cwd, tail, grep, timeout_ms.",
      handler: async ({ hostEngine }, params, ctx) => {
        const command = params.command || params.cmd || params.script;
        if (!command) return errEnvelope("Shell", "exec", "Missing 'command' or 'cmd'.", "INVALID_ARGUMENT");
        const shell = String(params.shell || "auto").toLowerCase();
        const op = shell === "cmd" ? "run_cmd" : "run_powershell";
        const { cmd: _c, script: _sc, ...rest } = params;
        const reason = params.reason || `Shell.exec: ${String(command).slice(0, 60)}`;
        return hostEngine.execute("Shell", { operation: op, args: { command, reason, shell, ...rest }, ...(ctx?.hostMeta || {}) });
      },
    },
    bg: {
      description: "Start a long-running command in the background and return its job_id.",
      handler: async ({ hostEngine }, params, ctx) => {
        const command = params.command || params.cmd;
        if (!command) return errEnvelope("Shell", "bg", "Missing 'command' or 'cmd'.", "INVALID_ARGUMENT");
        const reason = params.reason || `Shell.bg: ${String(command).slice(0, 60)}`;
        return hostEngine.execute("Shell", { operation: "run_background", args: { command, reason, ...params }, ...(ctx?.hostMeta || {}) });
      },
    },
    jobs: {
      description: "List background jobs or fetch logs/status for a specific job_id.",
      handler: async ({ hostEngine }, params) => {
        if (params.job_id || params.id) {
          return hostEngine.execute("Shell", { operation: "get_job_output", args: { job_id: params.job_id || params.id, ...params } });
        }
        return hostEngine.execute("Shell", { operation: "list_jobs", args: params });
      },
    },
    stop: {
      description: "Stop a background job by job_id.",
      handler: async ({ hostEngine }, params) => {
        const jobId = params.job_id || params.id;
        if (!jobId) return errEnvelope("Shell", "stop", "Missing 'job_id'.", "INVALID_ARGUMENT");
        return hostEngine.execute("Shell", { operation: "stop_job", args: { job_id: jobId } });
      },
    },
    pipeline: {
      description: "Run an ordered list of shell commands (steps: [{ command, cwd?, continue_on_error? }]) with per-step summary.",
      handler: async ({ hostEngine }, params, ctx) => {
        const steps = Array.isArray(params.steps) ? params.steps : [];
        if (steps.length === 0) return errEnvelope("Shell", "pipeline", "Missing non-empty 'steps' array.", "INVALID_ARGUMENT");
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
              reason: step.reason || params.reason || `Shell.pipeline step ${i + 1}`,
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
          ? okEnvelope("Shell", "pipeline", { steps_completed: results.length, total_steps: steps.length, results })
          : {
              ok: false,
              success: false,
              domain: "Shell",
              action: "pipeline",
              operation: "pipeline",
              data: { steps_completed: results.length, total_steps: steps.length, results },
              error: { code: "PIPELINE_FAILED", message: "One or more pipeline steps failed." },
            };
      },
    },
    git: {
      description: "Inspect Git repo status and diff preview in a single parallel call.",
      handler: async ({ hostEngine }, params, ctx) => {
        const repoPath = params.repo_path || params.cwd || params.path || process.cwd();
        const meta = ctx?.hostMeta || {};
        const [statusRes, diffRes] = await Promise.all([
          hostEngine.execute("Dev", { operation: "inspect_git_repo", args: { repo_path: repoPath }, ...meta }),
          hostEngine.execute("Dev", { operation: "git_diff_preview", args: { repo_path: repoPath, staged: Boolean(params.staged) }, ...meta }),
        ]);
        return okEnvelope("Shell", "git", {
          repo: statusRes.ok ? statusRes.data : statusRes.error,
          diff: diffRes.ok ? diffRes.data : diffRes.error,
        });
      },
    },
    check: {
      description: "Detect installed toolchains and run project tests/linter in 1 call.",
      handler: async ({ hostEngine }, params, ctx) => {
        const projectPath = params.project_path || params.cwd || params.path || process.cwd();
        const meta = ctx?.hostMeta || {};
        const [tc, testRes] = await Promise.all([
          hostEngine.execute("Dev", { operation: "detect_toolchains", args: {}, ...meta }),
          hostEngine.execute("Dev", {
            operation: "run_tests_or_linter",
            args: { project_path: projectPath, command: params.command },
            ...meta,
          }),
        ]);
        return okEnvelope("Shell", "check", {
          toolchains: tc.ok ? tc.data : tc.error,
          check: testRes.ok ? testRes.data : testRes.error,
        });
      },
    },
    sessions: {
      description: "List active persistent PowerShell sessions.",
      handler: async ({ hostEngine }) => hostEngine.execute("Shell", { operation: "list_sessions", args: {} }),
    },
    close_session: {
      description: "Close one persistent PowerShell session or all (all: true).",
      handler: async ({ hostEngine }, params) => hostEngine.execute("Shell", { operation: "close_session", args: params || {} }),
    },
    git_summary: {
      description: "Ultra-fast Git digest (branch, short status, last 5 commits) in one shell-less call.",
      handler: async (_engines, params) => {
        const cwd = path.resolve(String(params.repo_path || params.cwd || process.cwd()));
        const runGit = async (args) => {
          try {
            const { stdout } = await execFileAsync("git", args, { cwd, timeout: 4000, windowsHide: true });
            return stdout.trim();
          } catch (e) {
            return { error: e?.message || String(e) };
          }
        };
        const [branch, status, log] = await Promise.all([
          runGit(["rev-parse", "--abbrev-ref", "HEAD"]),
          runGit(["status", "--short"]),
          runGit(["log", "-n", String(Math.min(Number(params.limit || 5), 15)), "--oneline"]),
        ]);
        const changedFiles = typeof status === "string" && status ? status.split(/\r?\n/).filter(Boolean) : [];
        return okEnvelope("Shell", "git_summary", {
          cwd,
          branch,
          changed_count: changedFiles.length,
          status: changedFiles.slice(0, 30),
          recent_commits: typeof log === "string" && log ? log.split(/\r?\n/) : [],
        });
      },
    },
    ports: {
      description: "List active listening TCP ports on the Windows host (dev servers, MCP gateways, DBs).",
      handler: async ({ hostEngine }, params, ctx) =>
        hostEngine.execute("Dev", { operation: "list_listening_ports", args: params || {}, ...(ctx?.hostMeta || {}) }),
    },
    which: {
      description: "Fast parallel lookup & version check for common CLI binaries (node, python, git, dotnet, ffmpeg, etc.).",
      handler: async (_engines, params) => {
        const bins = Array.isArray(params.bins) && params.bins.length > 0
          ? params.bins.slice(0, 12)
          : ["node", "python", "git", "dotnet", "ffmpeg", "yt-dlp"];
        const checks = await Promise.all(
          bins.map(async (b) => {
            const name = String(b).replace(/[^A-Za-z0-9._-]/g, "");
            if (!name) return { bin: b, available: false };
            try {
              const args = name === "ffmpeg" ? ["-version"] : ["--version"];
              const { stdout } = await execFileAsync(name, args, { timeout: 2500, windowsHide: true });
              return { bin: name, available: true, version: String(stdout || "").trim().split(/\r?\n/)[0].slice(0, 80) };
            } catch {
              return { bin: name, available: false };
            }
          })
        );
        return okEnvelope("Shell", "which", { count: checks.length, available: checks.filter((c) => c.available).length, binaries: checks });
      },
    },
    tail_file: {
      description: "Ultra-fast shell-less log/file tailer with optional substring grep filter.",
      handler: async (_engines, params) => {
        const rawPath = params.path || params.file_path || params.file;
        if (!rawPath) return errEnvelope("Shell", "tail_file", "Missing 'path'.", "INVALID_ARGUMENT");
        const abs = path.resolve(String(rawPath));
        const limit = Math.min(Math.max(Number(params.lines || 50), 1), 500);
        const grep = params.grep ? String(params.grep).toLowerCase() : "";
        try {
          if (!fs.existsSync(abs)) return errEnvelope("Shell", "tail_file", `File not found: ${abs}`, "NOT_FOUND");
          const stat = fs.statSync(abs);
          const readBytes = Math.min(stat.size, 256 * 1024);
          const buf = Buffer.alloc(readBytes);
          const fd = fs.openSync(abs, "r");
          try {
            fs.readSync(fd, buf, 0, readBytes, Math.max(0, stat.size - readBytes));
          } finally {
            fs.closeSync(fd);
          }
          let lines = buf.toString("utf8").split(/\r?\n/);
          if (grep) lines = lines.filter((l) => l.toLowerCase().includes(grep));
          const sliced = lines.slice(-limit);
          return okEnvelope("Shell", "tail_file", { path: abs, total_matched: lines.length, returned: sliced.length, lines: sliced });
        } catch (e) {
          return errEnvelope("Shell", "tail_file", e?.message || String(e), e?.code || "IO_ERROR");
        }
      },
    },
  },

  Machine: {
    vitals: {
      description: "Fast live Windows telemetry (CPU, RAM, disks, uptime, host summary).",
      handler: async ({ hostEngine }, params, ctx) =>
        hostEngine.execute("System", { operation: "get_telemetry", args: params || {}, ...(ctx?.hostMeta || {}) }),
    },
    procs: {
      description: "List running Windows processes (supports optional filter/sort/limit).",
      handler: async ({ hostEngine }, params, ctx) =>
        hostEngine.execute("System", { operation: "list_processes", args: params || {}, ...(ctx?.hostMeta || {}) }),
    },
    kill: {
      description: "Terminate a process by pid or name.",
      handler: async ({ hostEngine }, params, ctx) =>
        hostEngine.execute("System", { operation: "terminate_process", args: params || {}, ...(ctx?.hostMeta || {}) }),
    },
    clip_get: {
      description: "Read current Windows clipboard text.",
      handler: async ({ hostEngine }, params, ctx) =>
        hostEngine.execute("System", { operation: "get_clipboard", args: params || {}, ...(ctx?.hostMeta || {}) }),
    },
    clip_set: {
      description: "Write text to Windows clipboard.",
      handler: async ({ hostEngine }, params, ctx) =>
        hostEngine.execute("System", { operation: "set_clipboard", args: params || {}, ...(ctx?.hostMeta || {}) }),
    },
    env: {
      description: "Inspect sanitized host environment info (OS, runtime, safe vars).",
      handler: async ({ hostEngine }, params, ctx) =>
        hostEngine.execute("System", { operation: "get_environment_info", args: params || {}, ...(ctx?.hostMeta || {}) }),
    },
    security: {
      description: "Inspect active security policy, approval mode, and command rules.",
      handler: async ({ hostEngine }, params, ctx) =>
        hostEngine.execute("Security", { operation: "policy_status", args: params || {}, ...(ctx?.hostMeta || {}) }),
    },
    audit: {
      description: "Verify SHA-256 audit log chain integrity and fetch recent entries.",
      handler: async ({ hostEngine }, params, ctx) => {
        const meta = ctx?.hostMeta || {};
        const [integrity, recent] = await Promise.all([
          hostEngine.execute("Security", { operation: "verify_audit_integrity", args: {}, ...meta }),
          hostEngine.execute("Security", { operation: "read_audit_log", args: { limit: params.limit || 20 }, ...meta }),
        ]);
        return okEnvelope("Machine", "audit", {
          integrity: integrity.ok ? integrity.data : integrity.error,
          entries: recent.ok ? recent.data : recent.error,
        });
      },
    },
    snapshot: {
      description: "One-shot Windows snapshot: live vitals, top processes, and active security profile in parallel.",
      handler: async ({ hostEngine }, params, ctx) => {
        const meta = ctx?.hostMeta || {};
        const [vitals, procs, sec] = await Promise.all([
          hostEngine.execute("System", { operation: "get_telemetry", args: {}, ...meta }),
          hostEngine.execute("System", { operation: "list_processes", args: { limit: params.top_procs || 10 }, ...meta }),
          hostEngine.execute("Security", { operation: "policy_status", args: {}, ...meta }),
        ]);
        return okEnvelope("Machine", "snapshot", {
          vitals: vitals.ok ? vitals.data : vitals.error,
          processes: procs.ok ? procs.data : procs.error,
          security: sec.ok ? sec.data : sec.error,
        });
      },
    },
    disks: {
      description: "Fast logical drive free/used storage summary for Windows.",
      handler: async () => {
        if (process.platform === "win32") {
          try {
            const ps = "Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Used -ne $null -or $_.Free -ne $null } | Select-Object Name,@{N='used_gb';E={[math]::Round($_.Used/1GB,2)}},@{N='free_gb';E={[math]::Round($_.Free/1GB,2)}} | ConvertTo-Json -Compress";
            const { stdout } = await execFileAsync("powershell.exe", ["-NoProfile", "-Command", ps], { timeout: 4000, windowsHide: true });
            const parsed = JSON.parse(stdout.trim() || "[]");
            return okEnvelope("Machine", "disks", { drives: Array.isArray(parsed) ? parsed : [parsed] });
          } catch (e) {
            return errEnvelope("Machine", "disks", e?.message || String(e), "DISK_ERROR");
          }
        }
        return okEnvelope("Machine", "disks", { drives: [] });
      },
    },
    service_status: {
      description: "Check Windows service(s) status with optional name filter.",
      handler: async (_engines, params) => {
        const filter = String(params.filter || params.name || "").replace(/[^A-Za-z0-9._*-]/g, "");
        try {
          const ps = filter
            ? `Get-Service -Name '*${filter}*' -ErrorAction SilentlyContinue | Select-Object -First 25 Name,Status,StartType | ConvertTo-Json -Compress`
            : "Get-Service | Where-Object { $_.Status -eq 'Running' } | Select-Object -First 25 Name,Status,StartType | ConvertTo-Json -Compress";
          const { stdout } = await execFileAsync("powershell.exe", ["-NoProfile", "-Command", ps], { timeout: 4000, windowsHide: true });
          const raw = stdout.trim();
          const parsed = raw ? JSON.parse(raw) : [];
          const services = Array.isArray(parsed) ? parsed : [parsed];
          return okEnvelope("Machine", "service_status", { filter: filter || null, count: services.length, services });
        } catch (e) {
          return errEnvelope("Machine", "service_status", e?.message || String(e), "SERVICE_ERROR");
        }
      },
    },
    network_info: {
      description: "Fast host network snapshot: hostname, IPv4/IPv6 interfaces, and live Tailscale status.",
      handler: async () => {
        const ifaces = os.networkInterfaces();
        const addresses = [];
        for (const [name, list] of Object.entries(ifaces)) {
          for (const a of list || []) {
            if (!a.internal) addresses.push({ iface: name, family: a.family, address: a.address });
          }
        }
        let tailscale = { available: false };
        try {
          const { stdout } = await execFileAsync("tailscale", ["status", "--json"], { timeout: 2500, windowsHide: true });
          const ts = JSON.parse(stdout || "{}");
          tailscale = {
            available: true,
            online: Boolean(ts?.Self?.Online),
            dns_name: String(ts?.Self?.DNSName || "").replace(/\.$/, ""),
            ips: ts?.Self?.TailscaleIPs || [],
            backend_state: ts?.BackendState || "unknown",
          };
        } catch {}
        return okEnvelope("Machine", "network_info", { hostname: os.hostname(), addresses, tailscale });
      },
    },
  },

  Browser: {
    ...BROWSER_CDP_ACTIONS,
    ...DEVTOOLS_ACTIONS,
    markdown: {
      description: "Extract clean, LLM-ready Markdown from the active CDP tab (strips scripts, styles, nav, footer, SVG).",
      handler: async (_engines, params, ctx) => {
        const maxChars = Math.min(Math.max(Number(params.max_chars || 12000), 500), 60000);
        const expr = `(() => {
          const root = document.querySelector('main, article, [role="main"]') || document.body;
          const clone = root.cloneNode(true);
          clone.querySelectorAll('script,style,noscript,svg,iframe,nav,footer,aside').forEach(n => n.remove());
          const lines = [];
          if (document.title) lines.push('# ' + document.title.trim());
          lines.push('URL: ' + location.href, '');
          const text = (clone.innerText || clone.textContent || '').replace(/\\n{3,}/g, '\\n\\n').trim();
          lines.push(text.slice(0, ${maxChars}));
          return { title: document.title || '', url: location.href, markdown: lines.join('\\n'), truncated: text.length > ${maxChars} };
        })()`;
        const res = await cdpEval({ ...params, expr }, ctx);
        return okEnvelope("Browser", "markdown", res?.value || res);
      },
    },
    health: {
      description: "Fast combined CDP browser health check (running, browser version, tab count, latency_ms).",
      handler: async (_engines, params, ctx) => {
        const t0 = Date.now();
        const st = await cdpStatus(params, ctx);
        return okEnvelope("Browser", "health", { ...st, latency_ms: Date.now() - t0 });
      },
    },
    fetch: {
      description: "SSRF-guarded HTTP/HTTPS request diagnostic with status, headers, and timing.",
      handler: async ({ hostEngine }, params, ctx) =>
        hostEngine.execute("Network", { operation: "http_diagnose", args: params || {}, ...(ctx?.hostMeta || {}) }),
    },
    probe: {
      description: "Fast TCP or HTTP/HTTPS connectivity check (url or host+port) returning latency_ms and status.",
      handler: async (_engines, params) => {
        const started = Date.now();
        if (params.url) {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), Math.min(Number(params.timeout_ms || 5000), 30_000));
          timer.unref?.();
          try {
            const res = await fetch(params.url, { method: params.method || "HEAD", signal: ctrl.signal });
            return okEnvelope("Browser", "probe", {
              type: "http",
              url: params.url,
              reachable: true,
              status: res.status,
              ok: res.ok,
              latency_ms: Date.now() - started,
            });
          } catch (err) {
            return okEnvelope("Browser", "probe", {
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
          return errEnvelope("Browser", "probe", "Provide valid 'url' or 'host' + 'port'.", "INVALID_ARGUMENT");
        }
        const timeoutMs = Math.min(Number(params.timeout_ms || 3000), 30_000);
        return new Promise((resolve) => {
          const sock = new net.Socket();
          let done = false;
          const finish = (reachable, error = null) => {
            if (done) return;
            done = true;
            sock.destroy();
            resolve(okEnvelope("Browser", "probe", { type: "tcp", host, port, reachable, error, latency_ms: Date.now() - started }));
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
