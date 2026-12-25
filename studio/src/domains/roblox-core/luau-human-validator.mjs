/**
 * 100% Human Idiomatic Luau Validator.
 * Enforces --!strict, bans AI-slop banners/dividers, bans deprecated Roblox APIs,
 * checks Parallel Luau safety, and warns on uncleaned RBXScriptConnections.
 */

const AI_BANNER_RULES = [
  { rule: "ai_divider", re: /^\s*--\s*(={3,}|-{3,}|\*{3,}|#{3,}|~{3,})/ },
  { rule: "ai_region", re: /^\s*--\s*#(?:end)?region\b/i },
  { rule: "ai_bracket_header", re: /^\s*--\s*\[[A-Z][A-Z0-9 _-]{2,}\]/ },
  {
    rule: "ai_category_banner",
    re: /^\s*--\s*(?:SERVICES|CONSTANTS|CONFIGURATION|STATE|VARIABLES|HELPERS|FUNCTIONS|EVENTS|INITIALIZATION|MAIN|CATEGORY)\s*$/i,
  },
];

const DEPRECATED_API_RULES = [
  { rule: "deprecated_wait", re: /(?<![.\w:])wait\s*\(/, msg: "Use task.wait() instead of deprecated wait()." },
  { rule: "deprecated_spawn", re: /(?<![.\w:])spawn\s*\(/, msg: "Use task.spawn() instead of deprecated spawn()." },
  { rule: "deprecated_delay", re: /(?<![.\w:])delay\s*\(/, msg: "Use task.delay() instead of deprecated delay()." },
  { rule: "deprecated_body_mover", re: /\bBody(?:Velocity|Gyro|Position|Force|Thrust)\b/, matchStrings: true, msg: "Use modern MoverConstraints (LinearVelocity, AlignOrientation, AlignPosition) instead of legacy BodyMovers." },
  { rule: "deprecated_rocket", re: /\bRocketPropulsion\b/, matchStrings: true, msg: "Use LineForce/AlignPosition instead of deprecated RocketPropulsion." },
  { rule: "deprecated_load_library", re: /\bLoadLibrary\s*\(/, msg: "LoadLibrary() was removed; use ModuleScripts." },
  { rule: "deprecated_connect", re: /:connect\s*\(/, msg: "Use PascalCase :Connect() instead of deprecated :connect()." },
  { rule: "deprecated_ypcall", re: /\bypcall\s*\(/, msg: "Use pcall() instead of deprecated ypcall()." },
];

const CLEANUP_HINT_RE = /:Disconnect\s*\(|:Destroy\s*\(|Destroying|cleanup|Cleanup|Maid|Trove|Janitor|:Once\s*\(/;

function stripStringAndCommentText(line) {
  return line.replace(/--.*$/, "").replace(/"(?:\\.|[^"])*"|'(?:\\.|[^'])*'/g, '""');
}

export function validateHumanLuau(source) {
  const text = String(source ?? "").replace(/^\uFEFF/, "");
  const lines = text.split(/\r?\n/);
  const errors = [];
  const warnings = [];

  const firstNonEmptyIdx = lines.findIndex((l) => l.trim().length > 0);
  const hasStrict = firstNonEmptyIdx === 0 && lines[0].trim() === "--!strict";
  if (!hasStrict) {
    errors.push({
      line: firstNonEmptyIdx >= 0 ? firstNonEmptyIdx + 1 : 1,
      rule: "missing_strict",
      message: "Luau source must start with `--!strict` on line 1.",
    });
  }

  let inDesync = false;
  let connectCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const lineNo = i + 1;

    for (const banner of AI_BANNER_RULES) {
      if (banner.re.test(raw)) {
        errors.push({
          line: lineNo,
          rule: banner.rule,
          message: `AI-slop category banner/divider detected: "${raw.trim().slice(0, 60)}"`,
        });
        break;
      }
    }

    const noComment = raw.replace(/--.*$/, "");
    const codeOnly = stripStringAndCommentText(raw);
    if (!noComment.trim()) continue;

    for (const dep of DEPRECATED_API_RULES) {
      const target = dep.matchStrings ? noComment : codeOnly;
      if (dep.re.test(target)) {
        errors.push({ line: lineNo, rule: dep.rule, message: dep.msg });
      }
    }

    if (/\btask\.desynchronize\s*\(/.test(codeOnly)) inDesync = true;
    if (/\btask\.synchronize\s*\(/.test(codeOnly)) inDesync = false;
    if (inDesync && /\brequire\s*\(/.test(codeOnly)) {
      errors.push({
        line: lineNo,
        rule: "parallel_require",
        message: "Do not call require() inside task.desynchronize(); require modules before desynchronizing.",
      });
    }

    if (/:Connect\s*\(/.test(codeOnly)) {
      connectCount++;
    }
  }

  if (connectCount > 0 && !CLEANUP_HINT_RE.test(text)) {
    warnings.push({
      line: 1,
      rule: "uncleaned_connection",
      message: `Found ${connectCount} :Connect() call(s) without visible :Disconnect(), :Destroy(), or cleanup handling.`,
    });
  }

  return {
    ok: errors.length === 0,
    strict: hasStrict,
    errors,
    warnings,
    summary: {
      errorCount: errors.length,
      warningCount: warnings.length,
      lineCount: lines.length,
    },
  };
}

export const LUAU_HUMAN_VALIDATOR_OPS = {
  validate_human_style: {
    description:
      "Valida código Luau contra el estándar humano idiomático: --!strict obligatorio, cero banners AI-slop, cero APIs deprecadas, seguridad Parallel Luau y limpieza de conexiones.",
    params: {
      source: "string (opcional si se pasa path)",
      path: "string (ruta de script en Studio)",
    },
    local: async ({ bridge, args, sessionId, signal }) => {
      let source = args.source;
      if (typeof source !== "string") {
        if (!args.path) {
          return { ok: false, error: "Se requiere 'source' (string) o 'path' (string)." };
        }
        const readRes = await bridge.dispatch("Scripts", "read", { path: args.path }, { sessionId, signal });
        if (!readRes.ok) return readRes;
        source = readRes.data?.source ?? "";
      }
      const report = validateHumanLuau(source);
      return {
        ok: report.ok,
        path: args.path || null,
        ...report,
      };
    },
  },
};
