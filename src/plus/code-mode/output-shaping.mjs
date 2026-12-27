/**
 * ZULVAKO v9.7.3 — CODE MODE OUTPUT SHAPING & DIAGNOSTICS
 * Extracted from code-mode.mjs without altering behavior.
 */

import { redactData } from "../../../host/src/security/redactor.mjs";

export function appendSandboxHint(rawMsg) {
  const s = String(rawMsg || "");
  if (/setTimeout is not defined|setInterval is not defined/.test(s)) {
    return `${s} — usa \`await sleep(ms)\` (helper seguro del sandbox, sin PowerShell).`;
  }
  if (/fetch is not defined/.test(s)) {
    return `${s} — usa \`zulvako.Web.*\` o \`browser.*\` dentro del sandbox.`;
  }
  if (/require is not defined/.test(s)) {
    return `${s} — no hay require() en el sandbox; usa \`files.*\`, \`sh()\`, \`desktop.*\`, \`browser.*\` o \`zulvako.<Dominio>.<accion>()\`.`;
  }
  if (/\bfs is not defined/.test(s)) {
    return `${s} — usa \`files.read/write/list/exists/readLines/patch/editLines/insertLines/deleteLines/diff/grep\`.`;
  }
  if (/\b(process|child_process) is not defined/.test(s)) {
    return `${s} — usa \`sh("comando")\` o \`zulvako.System.*\`.`;
  }
  return s;
}

export function levenshtein(a, b) {
  const s = String(a || "").toLowerCase();
  const t = String(b || "").toLowerCase();
  const m = s.length;
  const n = t.length;
  if (!m) return n;
  if (!n) return m;
  const dp = Array.from({ length: m + 1 }, (_, i) => i);
  for (let j = 1; j <= n; j++) {
    let prev = dp[0];
    dp[0] = j;
    for (let i = 1; i <= m; i++) {
      const tmp = dp[i];
      dp[i] = s[i - 1] === t[j - 1] ? prev : 1 + Math.min(prev, dp[i], dp[i - 1]);
      prev = tmp;
    }
  }
  return dp[m];
}

export function suggestClosest(needle, candidates, maxResults = 3) {
  return [...candidates]
    .map((c) => ({ c, d: levenshtein(needle, c) }))
    .sort((x, y) => x.d - y.d)
    .slice(0, maxResults)
    .filter((x) => x.d <= Math.max(4, Math.floor(String(needle).length * 0.7)))
    .map((x) => x.c);
}

export function compactValue(val, depth = 0) {
  if (val === null || val === undefined || typeof val !== "object" || depth > 6) return val;
  if (Array.isArray(val)) {
    const cap = 40;
    const mapped = val.slice(0, cap).map((item) => compactValue(item, depth + 1));
    if (val.length > cap) mapped.push({ _omitted_items: val.length - cap });
    return mapped;
  }
  const out = {};
  const isEnvelope = typeof val.ok === "boolean" && ("data" in val || "error" in val);
  for (const [k, v] of Object.entries(val)) {
    if (v === undefined) continue;
    if (isEnvelope && (k === "success" || k === "operation")) continue;
    if (isEnvelope && k === "error" && v === null) continue;
    if (isEnvelope && k === "data" && v === null && val.ok === false) continue;
    if (k === "logs" && Array.isArray(v) && v.length === 0) continue;
    if (k === "cache_hit" && v === false) continue;
    out[k] = compactValue(v, depth + 1);
  }
  return out;
}

export function shapeOutput(value, maxChars = 12000, { compact = false } = {}) {
  const prepared = compact ? compactValue(value === undefined ? null : value) : (value === undefined ? null : value);
  const redacted = redactData(prepared);
  const raw = JSON.stringify(redacted);
  if (!raw || raw.length <= maxChars) {
    // Normalize VM-realm arrays/objects to plain host-realm prototypes safely
    const hostNormalized = raw ? JSON.parse(raw) : null;
    return { shaped: hostNormalized, truncated: false, output_chars: raw ? raw.length : 4 };
  }
  const preview = raw.slice(0, Math.max(256, maxChars - 280));
  const summary = Array.isArray(redacted)
    ? { root_type: "array", length: redacted.length }
    : redacted && typeof redacted === "object"
    ? { root_type: "object", keys: Object.keys(redacted).slice(0, 20) }
    : { root_type: typeof redacted };
  return {
    shaped: {
      truncated: true,
      _truncated: true,
      omitted_chars: Math.max(0, raw.length - preview.length),
      original_chars: raw.length,
      max_output_chars: maxChars,
      summary,
      preview,
      hint: "Usa filtros más específicos, compact: true o devuelve solo los campos necesarios para ahorrar tokens.",
    },
    truncated: true,
    output_chars: maxChars,
  };
}

export function extractUserLine(err, headerLines = 2) {
  const stack = String(err?.stack || "");
  const m = stack.match(/zulvako-code-mode\.mjs:(\d+)(?::(\d+))?/);
  if (!m) return null;
  const line = Math.max(1, Number(m[1]) - headerLines);
  return { line, column: m[2] ? Number(m[2]) : null };
}
