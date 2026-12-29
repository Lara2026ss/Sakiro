/**
 * SAKIRO v4.0 — LLM-OPTIMIZED TOOL SCHEMA BUILDER
 * Modes:
 *   - `full`       (6 tools): Workspace, Shell, Machine, Browser, Runner, Guide (local default in Antigravity)
 *   - `compact`    (4 tools): Find, Run, Shell, Dispatch (default in Remote Mode & shown on dashboard)
 *   - `cloudflare` (2 tools): search, execute (ultra-minimal opt-in)
 */

export function collectActionsForSpec(kernel, spec) {
  const actions = new Set(spec.simpleActions || []);
  for (const hName of spec.hostDomains || []) {
    const hd = kernel.hostEngine.domains.get(hName);
    if (!hd) continue;
    for (const op of hd.operations.keys()) {
      actions.add(op);
    }
  }
  for (const sName of spec.studioSubdomains || []) {
    const sd = kernel.studioKernel?.subdomains?.get(sName);
    if (!sd) continue;
    for (const op of sd.opsList) {
      actions.add(`${sName}.${op}`);
    }
  }
  return [...actions];
}

export function buildToolsList(kernel, options = {}) {
  const mode = String(
    options.mode || process.env.SAKIRO_TOOL_MODE || process.env.ZULVAKO_TOOL_MODE || "full"
  ).toLowerCase();

  if (mode === "cloudflare") {
    return [
      {
        name: "search",
        description: "Search 163+ actions across Sakiro's 6 domains (Workspace, Shell, Machine, Browser, Runner, Guide) and return compact .d.ts signatures.",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "Keywords in EN/ES." },
            limit: { type: "number" },
            include_dts: { type: "boolean" },
            max_chars: { type: "number" },
          },
        },
      },
      {
        name: "execute",
        description: "Sandboxed async JS (node:vm): sakiro.*, velo.{understand,run,form,actUntil,waitText,smartOpen,safety,replay}, sh/tail/batch, files.{patch,toMarkdown}, browser.markdown, sys.networkInfo, parallel(), state.getOrSet().",
        inputSchema: {
          type: "object",
          required: ["code"],
          properties: {
            code: { type: "string" },
            session_id: { type: "string" },
            timeout_ms: { type: "number" },
            max_calls: { type: "number" },
            max_output_chars: { type: "number" },
            compact: { type: "boolean" },
          },
        },
      },
    ];
  }

  if (mode === "compact") {
    return [
      {
        name: "Find",
        description: "Tokenized EN/ES search + compact .d.ts signatures across all 6 Sakiro domains (Workspace, Shell, Machine, Browser, Runner, Guide).",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "Keywords (e.g. 'velo ocr', 'git diff', 'vitals', 'browser shot')." },
            limit: { type: "number" },
            include_dts: { type: "boolean" },
            max_chars: { type: "number" },
          },
        },
      },
      {
        name: "Run",
        description: "Sandboxed async JS orchestrator (compact: true saves tokens) with velo.*, sh(), files.*, docs.*, browser.*, sys.*, parallel(), batch(), state.*, jobs.*.",
        inputSchema: {
          type: "object",
          required: ["code"],
          properties: {
            code: { type: "string", description: "Async JS block to execute." },
            timeout_ms: { type: "number" },
            max_calls: { type: "number" },
            max_output_chars: { type: "number" },
            session_id: { type: "string" },
            compact: { type: "boolean" },
          },
        },
      },
      {
        name: "Shell",
        description: "Fast Windows PowerShell (pre-warmed ~25-80ms, UTF-8), shell-less exec_file, or async background jobs.",
        inputSchema: {
          type: "object",
          properties: {
            action: {
              type: "string",
              enum: ["exec", "exec_file", "bg", "jobs", "stop", "pipeline", "git", "check", "sessions", "close_session"],
            },
            cmd: { type: "string", description: "Command to run on Windows." },
            args: { type: "array", items: { type: "string" } },
            cwd: { type: "string" },
            session_id: { type: "string" },
            shell: { type: "string", description: "'auto' | 'cold' | 'pwsh' | 'powershell' | 'cmd'." },
            tail: { type: "number" },
            timeout_ms: { type: "number" },
            dry_run: { type: "boolean" },
          },
        },
      },
      {
        name: "Dispatch",
        description: "Direct router to any of the 6 Sakiro domains: Workspace | Shell | Machine | Browser | Runner | Guide.",
        inputSchema: {
          type: "object",
          required: ["domain", "action"],
          properties: {
            domain: {
              type: "string",
              enum: ["Workspace", "Shell", "Machine", "Browser", "Runner", "Guide"],
              description: "Target Sakiro domain.",
            },
            action: { type: "string", description: "Action name inside the domain." },
            args: { type: "object", additionalProperties: true },
            dry_run: { type: "boolean" },
          },
        },
      },
    ];
  }

  // Full 6-domain mode
  const specs = [...kernel.domains.values()];
  return specs.map((spec) => {
    const allActions = collectActionsForSpec(kernel, spec);
    const sample = allActions.slice(0, 14).join(", ");
    const subtools = [...(spec.hostDomains || []), ...(spec.studioSubdomains || [])];

    const properties = {
      action: {
        type: "string",
        description: `Action in ${spec.name} (${allActions.length} total): ${sample}${allActions.length > 14 ? "..." : ""}.`,
      },
      args: {
        type: "object",
        additionalProperties: true,
        description: "Action parameters (flat root params also accepted).",
      },
      dry_run: {
        type: "boolean",
        description: "Simulate without mutating state (host actions).",
      },
    };

    if (subtools.length > 0) {
      properties.subtool = {
        type: "string",
        description: `Optional subtool: ${subtools.join(", ")}.`,
      };
    }

    return {
      name: spec.name,
      description: `${spec.description} (${allActions.length} actions).`,
      inputSchema: {
        type: "object",
        additionalProperties: true,
        properties,
      },
    };
  });
}
