/**
 * SAKIRO v4.1 — CHROME DEVTOOLS PRO MODULE (ZERO PLAYWRIGHT/PUPPETEER)
 * Native Node.js 22+ WebSocket CDP extensions for Chrome/Edge:
 *   console, network, perf, a11y, storage, emulate, hover, scroll,
 *   press, wait_for, styles, reload, element_shot, audit.
 */

import { ErrorCode, ZulvakoError } from "../../../host/src/contracts.mjs";
import { redactData } from "../../../host/src/security/redactor.mjs";
import {
  assertLoopbackHost,
  resolvePort,
  withCdpSocket,
  resolveTarget,
  SHADOW_DOM_HELPER,
  redactSensitiveUrlParams,
  bumpDomGeneration,
} from "./transport.mjs";

const EMULATION_PRESETS = Object.freeze({
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false, touch: false },
  laptop: { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false, touch: false },
  "4k": { width: 3840, height: 2160, deviceScaleFactor: 2, mobile: false, touch: false },
  tablet: { width: 768, height: 1024, deviceScaleFactor: 2, mobile: true, touch: true },
  mobile: { width: 390, height: 844, deviceScaleFactor: 3, mobile: true, touch: true },
  iphone: {
    width: 390,
    height: 844,
    deviceScaleFactor: 3,
    mobile: true,
    touch: true,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  },
  pixel: {
    width: 412,
    height: 915,
    deviceScaleFactor: 2.625,
    mobile: true,
    touch: true,
    userAgent:
      "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Mobile Safari/537.36",
  },
});

const KEY_DEFS = Object.freeze({
  Enter: { key: "Enter", code: "Enter", vk: 13 },
  Escape: { key: "Escape", code: "Escape", vk: 27 },
  Tab: { key: "Tab", code: "Tab", vk: 9 },
  Backspace: { key: "Backspace", code: "Backspace", vk: 8 },
  Delete: { key: "Delete", code: "Delete", vk: 46 },
  Space: { key: " ", code: "Space", vk: 32 },
  ArrowUp: { key: "ArrowUp", code: "ArrowUp", vk: 38 },
  ArrowDown: { key: "ArrowDown", code: "ArrowDown", vk: 40 },
  ArrowLeft: { key: "ArrowLeft", code: "ArrowLeft", vk: 37 },
  ArrowRight: { key: "ArrowRight", code: "ArrowRight", vk: 39 },
  Home: { key: "Home", code: "Home", vk: 36 },
  End: { key: "End", code: "End", vk: 35 },
  PageUp: { key: "PageUp", code: "PageUp", vk: 33 },
  PageDown: { key: "PageDown", code: "PageDown", vk: 34 },
});

function waitMs(ms) {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    t.unref?.();
  });
}

function summarizeRemoteObj(arg) {
  if (!arg || typeof arg !== "object") return String(arg);
  if ("value" in arg) {
    try {
      return typeof arg.value === "string" ? arg.value : JSON.stringify(arg.value);
    } catch {
      return String(arg.value);
    }
  }
  if (arg.description) return String(arg.description);
  if (arg.type) return `[${arg.type}]`;
  return "[unknown]";
}

export async function cdpConsole(params = {}, ctx = {}) {
  const host = assertLoopbackHost(params.host);
  const port = resolvePort(params.port);
  const durationMs = Math.min(Math.max(Number(params.duration_ms ?? 600), 100), 15_000);
  const levelFilter = String(params.level || "all").toLowerCase();
  const limit = Math.min(Math.max(Number(params.limit || 80), 1), 300);
  const reload = Boolean(params.reload);
  const target = await resolveTarget({ host, port, target_id: params.target_id, signal: ctx?.signal });

  return await withCdpSocket(
    target.webSocketDebuggerUrl,
    async ({ send, onEvent, waitForEvent }) => {
      const entries = [];
      const push = (item) => {
        if (entries.length >= limit) return;
        if (levelFilter !== "all" && item.level !== levelFilter) return;
        entries.push(item);
      };

      const offConsole = onEvent("Runtime.consoleAPICalled", (p) => {
        const lvl = String(p.type || "log").toLowerCase();
        const norm = lvl === "warning" ? "warn" : lvl;
        const text = (p.args || []).map(summarizeRemoteObj).join(" ").slice(0, 500);
        push({ source: "console", level: norm, text, ts: p.timestamp || Date.now() });
      });
      const offExc = onEvent("Runtime.exceptionThrown", (p) => {
        const d = p.exceptionDetails || {};
        const text = String(d.exception?.description || d.text || "Uncaught exception").slice(0, 600);
        push({
          source: "exception",
          level: "error",
          text,
          url: d.url ? redactSensitiveUrlParams(d.url) : undefined,
          line: d.lineNumber,
          col: d.columnNumber,
          ts: p.timestamp || Date.now(),
        });
      });
      const offLog = onEvent("Log.entryAdded", (p) => {
        const e = p.entry || {};
        const lvl = String(e.level || "info").toLowerCase();
        const norm = lvl === "warning" ? "warn" : lvl;
        push({
          source: e.source || "browser",
          level: norm,
          text: String(e.text || "").slice(0, 500),
          url: e.url ? redactSensitiveUrlParams(e.url) : undefined,
          ts: e.timestamp || Date.now(),
        });
      });

      try {
        await send("Runtime.enable");
        await send("Log.enable");
        if (reload) {
          await send("Page.enable");
          const loaded = waitForEvent("Page.loadEventFired", Math.max(durationMs, 5000));
          await send("Page.reload", { ignoreCache: Boolean(params.ignore_cache) });
          await loaded;
          await waitMs(Math.min(durationMs, 800));
        } else {
          await waitMs(durationMs);
        }
      } finally {
        offConsole();
        offExc();
        offLog();
      }

      const counts = { error: 0, warn: 0, info: 0, log: 0 };
      for (const e of entries) {
        if (e.level in counts) counts[e.level] += 1;
      }
      return {
        ok: true,
        target_id: target.id,
        duration_ms: durationMs,
        reloaded: reload,
        count: entries.length,
        counts,
        entries: redactData(entries),
      };
    },
    { signal: ctx?.signal }
  );
}

export async function cdpNetwork(params = {}, ctx = {}) {
  const host = assertLoopbackHost(params.host);
  const port = resolvePort(params.port);
  const durationMs = Math.min(Math.max(Number(params.duration_ms ?? 900), 100), 20_000);
  const limit = Math.min(Math.max(Number(params.limit || 100), 1), 300);
  const filter = params.filter ? String(params.filter).toLowerCase() : "";
  const onlyErrors = Boolean(params.only_errors);
  const reload = Boolean(params.reload);
  const target = await resolveTarget({ host, port, target_id: params.target_id, signal: ctx?.signal });

  return await withCdpSocket(
    target.webSocketDebuggerUrl,
    async ({ send, onEvent, waitForEvent }) => {
      const reqMap = new Map();
      const order = [];

      const offReq = onEvent("Network.requestWillBeSent", (p) => {
        const url = redactSensitiveUrlParams(String(p.request?.url || ""));
        if (filter && !url.toLowerCase().includes(filter)) return;
        if (order.length >= limit) return;
        const entry = {
          request_id: p.requestId,
          method: p.request?.method || "GET",
          url,
          type: p.type || "Other",
          status: null,
          mime_type: null,
          encoded_bytes: 0,
          failed: false,
          error_text: null,
          start_ts: Number(p.timestamp || 0),
          duration_ms: null,
        };
        reqMap.set(p.requestId, entry);
        order.push(entry);
      });
      const offResp = onEvent("Network.responseReceived", (p) => {
        const e = reqMap.get(p.requestId);
        if (!e) return;
        e.status = p.response?.status ?? null;
        e.mime_type = p.response?.mimeType || null;
        if (p.response?.status >= 400) e.failed = true;
      });
      const offDone = onEvent("Network.loadingFinished", (p) => {
        const e = reqMap.get(p.requestId);
        if (!e) return;
        e.encoded_bytes = Math.round(Number(p.encodedDataLength || 0));
        if (e.start_ts && p.timestamp) {
          e.duration_ms = Math.max(0, Math.round((Number(p.timestamp) - e.start_ts) * 1000));
        }
      });
      const offFail = onEvent("Network.loadingFailed", (p) => {
        const e = reqMap.get(p.requestId);
        if (!e) return;
        e.failed = true;
        e.error_text = p.errorText || "FAILED";
      });

      try {
        await send("Network.enable");
        if (reload) {
          await send("Page.enable");
          const loaded = waitForEvent("Page.loadEventFired", Math.max(durationMs, 6000));
          await send("Page.reload", { ignoreCache: Boolean(params.ignore_cache) });
          await loaded;
          await waitMs(Math.min(durationMs, 800));
        } else {
          await waitMs(durationMs);
        }
      } finally {
        offReq();
        offResp();
        offDone();
        offFail();
      }

      const requests = order
        .filter((e) => !onlyErrors || e.failed)
        .map(({ start_ts: _s, request_id: _r, ...rest }) => rest);
      const totalBytes = requests.reduce((sum, r) => sum + (r.encoded_bytes || 0), 0);
      const failedCount = requests.filter((r) => r.failed).length;
      return {
        ok: true,
        target_id: target.id,
        reloaded: reload,
        count: requests.length,
        failed_count: failedCount,
        total_bytes: totalBytes,
        requests: redactData(requests),
      };
    },
    { signal: ctx?.signal }
  );
}

export async function cdpPerf(params = {}, ctx = {}) {
  const host = assertLoopbackHost(params.host);
  const port = resolvePort(params.port);
  const reload = Boolean(params.reload);
  const target = await resolveTarget({ host, port, target_id: params.target_id, signal: ctx?.signal });

  return await withCdpSocket(
    target.webSocketDebuggerUrl,
    async ({ send, waitForEvent }) => {
      await send("Performance.enable");
      if (reload) {
        await send("Page.enable");
        const loaded = waitForEvent("Page.loadEventFired", 8000);
        await send("Page.reload", { ignoreCache: Boolean(params.ignore_cache) });
        await loaded;
        await waitMs(250);
      }
      const perfMetrics = await send("Performance.getMetrics");
      const metricsMap = {};
      for (const m of perfMetrics?.metrics || []) {
        if (["JSHeapUsedSize", "JSHeapTotalSize", "Nodes", "Documents", "Frames", "LayoutCount", "RecalcStyleCount", "ScriptDuration", "TaskDuration"].includes(m.name)) {
          metricsMap[m.name] = m.name.includes("Duration") ? Number((m.value * 1000).toFixed(2)) : Math.round(m.value);
        }
      }
      const vitalsExpr = `(() => {
        const nav = performance.getEntriesByType("navigation")[0] || {};
        const paints = performance.getEntriesByType("paint") || [];
        const fcp = paints.find((p) => p.name === "first-contentful-paint");
        const fp = paints.find((p) => p.name === "first-paint");
        let lcp = null;
        try {
          const lcpEntries = performance.getEntriesByType("largest-contentful-paint");
          if (lcpEntries.length) lcp = Math.round(lcpEntries[lcpEntries.length - 1].startTime);
        } catch {}
        return {
          url: location.href,
          title: document.title,
          ttfb_ms: nav.responseStart ? Math.round(nav.responseStart - (nav.startTime || 0)) : null,
          fp_ms: fp ? Math.round(fp.startTime) : null,
          fcp_ms: fcp ? Math.round(fcp.startTime) : null,
          lcp_ms: lcp,
          dom_content_loaded_ms: nav.domContentLoadedEventEnd ? Math.round(nav.domContentLoadedEventEnd - (nav.startTime || 0)) : null,
          load_event_ms: nav.loadEventEnd ? Math.round(nav.loadEventEnd - (nav.startTime || 0)) : null,
          transfer_bytes: nav.transferSize ?? null,
          resources_count: performance.getEntriesByType("resource").length,
          js_heap_used_mb: performance.memory ? Number((performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(2)) : null,
        };
      })()`;
      const evalRes = await send("Runtime.evaluate", { expression: vitalsExpr, returnByValue: true });
      const vitals = evalRes?.result?.value || {};
      if (vitals.url) vitals.url = redactSensitiveUrlParams(vitals.url);
      return {
        ok: true,
        target_id: target.id,
        reloaded: reload,
        vitals,
        metrics: metricsMap,
      };
    },
    { signal: ctx?.signal }
  );
}

export async function cdpA11y(params = {}, ctx = {}) {
  const host = assertLoopbackHost(params.host);
  const port = resolvePort(params.port);
  const maxNodes = Math.min(Math.max(Number(params.max_nodes || 80), 10), 250);
  const target = await resolveTarget({ host, port, target_id: params.target_id, signal: ctx?.signal });

  return await withCdpSocket(
    target.webSocketDebuggerUrl,
    async ({ send }) => {
      let axNodes = [];
      try {
        const ax = await send("Accessibility.getFullAXTree");
        axNodes = (ax?.nodes || [])
          .filter((n) => !n.ignored && n.role?.value && n.role.value !== "none" && n.role.value !== "InlineTextBox")
          .slice(0, maxNodes)
          .map((n) => ({
            role: n.role.value,
            name: n.name?.value ? String(n.name.value).slice(0, 100) : "",
            value: n.value?.value ? String(n.value.value).slice(0, 80) : undefined,
          }));
      } catch {
        axNodes = [];
      }

      const auditExpr = `(() => {
        ${SHADOW_DOM_HELPER}
        const all = __zCollectAll(document);
        const imgsNoAlt = all.filter((e) => e.tagName === "IMG" && !e.hasAttribute("alt")).length;
        const buttonsNoName = all.filter((e) => e.tagName === "BUTTON" && !(e.innerText || e.getAttribute("aria-label") || e.getAttribute("title") || "").trim()).length;
        const linksNoName = all.filter((e) => e.tagName === "A" && !(e.innerText || e.getAttribute("aria-label") || e.getAttribute("title") || "").trim()).length;
        const inputsNoLabel = all.filter((e) => {
          if (!["INPUT", "TEXTAREA", "SELECT"].includes(e.tagName)) return false;
          if (e.type === "hidden" || e.type === "submit" || e.type === "button") return false;
          const id = e.id;
          const hasLabel = (id && document.querySelector('label[for="' + CSS.escape(id) + '"]')) || e.getAttribute("aria-label") || e.getAttribute("aria-labelledby") || e.closest("label");
          return !hasLabel;
        }).length;
        const headings = all.filter((e) => /^H[1-6]$/.test(e.tagName)).map((e) => Number(e.tagName[1]));
        let headingSkips = 0;
        for (let i = 1; i < headings.length; i++) {
          if (headings[i] - headings[i - 1] > 1) headingSkips++;
        }
        return {
          has_lang: Boolean(document.documentElement.getAttribute("lang")),
          lang: document.documentElement.getAttribute("lang") || null,
          h1_count: headings.filter((h) => h === 1).length,
          issues: {
            images_missing_alt: imgsNoAlt,
            buttons_missing_name: buttonsNoName,
            links_missing_name: linksNoName,
            inputs_missing_label: inputsNoLabel,
            heading_level_skips: headingSkips,
          },
        };
      })()`;
      const auditRes = await send("Runtime.evaluate", { expression: auditExpr, returnByValue: true });
      const audit = auditRes?.result?.value || {};
      const totalIssues = Object.values(audit.issues || {}).reduce((a, b) => a + Number(b || 0), 0) + (audit.has_lang ? 0 : 1);
      return {
        ok: true,
        target_id: target.id,
        total_issues: totalIssues,
        audit,
        ax_tree_count: axNodes.length,
        ax_tree: redactData(axNodes),
      };
    },
    { signal: ctx?.signal }
  );
}

export async function cdpStorage(params = {}, ctx = {}) {
  const host = assertLoopbackHost(params.host);
  const port = resolvePort(params.port);
  const op = String(params.op || "get").toLowerCase();
  const scope = String(params.scope || "all").toLowerCase(); // all | local | session | cookies
  const key = params.key !== undefined ? String(params.key) : "";
  const value = params.value !== undefined ? String(params.value) : "";
  const target = await resolveTarget({ host, port, target_id: params.target_id, signal: ctx?.signal });

  return await withCdpSocket(
    target.webSocketDebuggerUrl,
    async ({ send }) => {
      if (op === "set" && (scope === "local" || scope === "session")) {
        if (!key) throw new ZulvakoError(ErrorCode.INVALID_ARGUMENT, "storage set requires 'key'.");
        const storeName = scope === "session" ? "sessionStorage" : "localStorage";
        await send("Runtime.evaluate", {
          expression: `${storeName}.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)}); true;`,
          returnByValue: true,
        });
        return { ok: true, target_id: target.id, op, scope, key };
      }
      if (op === "remove" && (scope === "local" || scope === "session")) {
        if (!key) throw new ZulvakoError(ErrorCode.INVALID_ARGUMENT, "storage remove requires 'key'.");
        const storeName = scope === "session" ? "sessionStorage" : "localStorage";
        await send("Runtime.evaluate", {
          expression: `${storeName}.removeItem(${JSON.stringify(key)}); true;`,
          returnByValue: true,
        });
        return { ok: true, target_id: target.id, op, scope, key };
      }
      if (op === "clear" && (scope === "local" || scope === "session")) {
        const storeName = scope === "session" ? "sessionStorage" : "localStorage";
        await send("Runtime.evaluate", { expression: `${storeName}.clear(); true;`, returnByValue: true });
        return { ok: true, target_id: target.id, op, scope, cleared: true };
      }

      const out = { ok: true, target_id: target.id, op: "get", scope };
      if (scope === "all" || scope === "local" || scope === "session") {
        const expr = `(() => {
          const dump = (st) => {
            const o = {};
            for (let i = 0; i < Math.min(st.length, 60); i++) {
              const k = st.key(i);
              o[k] = String(st.getItem(k) || "").slice(0, 200);
            }
            return o;
          };
          return {
            origin: location.origin,
            local: ${scope === "all" || scope === "local" ? "dump(localStorage)" : "undefined"},
            session: ${scope === "all" || scope === "session" ? "dump(sessionStorage)" : "undefined"},
          };
        })()`;
        const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
        const v = redactData(r?.result?.value || {});
        out.origin = v.origin;
        if (v.local !== undefined) out.localStorage = v.local;
        if (v.session !== undefined) out.sessionStorage = v.session;
      }
      if (scope === "all" || scope === "cookies") {
        await send("Network.enable");
        const ck = await send("Network.getCookies");
        out.cookies = (ck?.cookies || []).slice(0, 60).map((c) => ({
          name: c.name,
          domain: c.domain,
          path: c.path,
          secure: Boolean(c.secure),
          httpOnly: Boolean(c.httpOnly),
          sameSite: c.sameSite || null,
          value_length: String(c.value || "").length,
        }));
      }
      return out;
    },
    { signal: ctx?.signal }
  );
}

export async function cdpEmulate(params = {}, ctx = {}) {
  const host = assertLoopbackHost(params.host);
  const port = resolvePort(params.port);
  const presetName = params.preset ? String(params.preset).toLowerCase() : "";
  const preset = EMULATION_PRESETS[presetName] || {};
  const width = Number(params.width ?? preset.width ?? 1440);
  const height = Number(params.height ?? preset.height ?? 900);
  const deviceScaleFactor = Number(params.device_scale_factor ?? preset.deviceScaleFactor ?? 1);
  const mobile = Boolean(params.mobile ?? preset.mobile ?? false);
  const touch = Boolean(params.touch ?? preset.touch ?? mobile);
  const colorScheme = params.color_scheme ? String(params.color_scheme).toLowerCase() : "";
  const userAgent = params.user_agent || preset.userAgent || "";
  const target = await resolveTarget({ host, port, target_id: params.target_id, signal: ctx?.signal });

  return await withCdpSocket(
    target.webSocketDebuggerUrl,
    async ({ send }) => {
      if (params.reset) {
        await send("Emulation.clearDeviceMetricsOverride");
        await send("Emulation.setTouchEmulationEnabled", { enabled: false });
        return { ok: true, target_id: target.id, reset: true };
      }
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor, mobile });
      await send("Emulation.setTouchEmulationEnabled", { enabled: touch });
      if (userAgent) {
        await send("Emulation.setUserAgentOverride", { userAgent });
      }
      if (colorScheme === "dark" || colorScheme === "light") {
        await send("Emulation.setEmulatedMedia", {
          features: [{ name: "prefers-color-scheme", value: colorScheme }],
        });
      }
      return {
        ok: true,
        target_id: target.id,
        preset: presetName || "custom",
        width,
        height,
        device_scale_factor: deviceScaleFactor,
        mobile,
        touch,
        color_scheme: colorScheme || null,
      };
    },
    { signal: ctx?.signal }
  );
}

export async function cdpHover(params = {}, ctx = {}) {
  const host = assertLoopbackHost(params.host);
  const port = resolvePort(params.port);
  const selector = params.selector ? String(params.selector) : "";
  const text = params.text ? String(params.text) : "";
  if (!selector && !text) throw new ZulvakoError(ErrorCode.INVALID_ARGUMENT, "hover requires 'selector' or 'text'.");
  const target = await resolveTarget({ host, port, target_id: params.target_id, signal: ctx?.signal });

  const expr = `(() => {
    ${SHADOW_DOM_HELPER}
    let el = ${selector ? `__zQuery(${JSON.stringify(selector)})` : "null"};
    if (!el && ${JSON.stringify(text)}) {
      const needle = ${JSON.stringify(text.toLowerCase())};
      for (const n of __zCollectAll(document)) {
        const t = (n.innerText || n.textContent || n.getAttribute?.("aria-label") || "").trim().toLowerCase();
        if (t === needle || t.includes(needle)) { el = n; break; }
      }
    }
    if (!el) return { found: false };
    el.scrollIntoView({ block: "center", inline: "center" });
    const r = el.getBoundingClientRect();
    return { found: true, cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2), tag: el.tagName.toLowerCase() };
  })()`;

  return await withCdpSocket(
    target.webSocketDebuggerUrl,
    async ({ send }) => {
      const res = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
      const val = res?.result?.value || { found: false };
      if (!val.found) return { ok: false, target_id: target.id, error: "Element not found." };
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: val.cx, y: val.cy });
      return { ok: true, hovered: true, target_id: target.id, x: val.cx, y: val.cy, tag: val.tag };
    },
    { signal: ctx?.signal }
  );
}

export async function cdpScroll(params = {}, ctx = {}) {
  const host = assertLoopbackHost(params.host);
  const port = resolvePort(params.port);
  const target = await resolveTarget({ host, port, target_id: params.target_id, signal: ctx?.signal });
  const selector = params.selector ? String(params.selector) : "";
  const dir = String(params.direction || params.to || "down").toLowerCase();
  const amount = Number(params.amount || 600);

  const expr = selector
    ? `(() => { ${SHADOW_DOM_HELPER} const el = __zQuery(${JSON.stringify(selector)}); if (!el) return { ok: false }; el.scrollIntoView({ behavior: "instant", block: "center" }); return { ok: true, y: Math.round(window.scrollY) }; })()`
    : `(() => {
        const d = ${JSON.stringify(dir)};
        if (d === "top") window.scrollTo(0, 0);
        else if (d === "bottom") window.scrollTo(0, document.documentElement.scrollHeight);
        else if (d === "up") window.scrollBy(0, -${amount});
        else window.scrollBy(0, ${amount});
        return { ok: true, y: Math.round(window.scrollY), max_y: Math.max(0, document.documentElement.scrollHeight - window.innerHeight) };
      })()`;

  return await withCdpSocket(
    target.webSocketDebuggerUrl,
    async ({ send }) => {
      const res = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
      const val = res?.result?.value || { ok: false };
      return { ...val, target_id: target.id };
    },
    { signal: ctx?.signal }
  );
}

export async function cdpPress(params = {}, ctx = {}) {
  const host = assertLoopbackHost(params.host);
  const port = resolvePort(params.port);
  const rawKey = String(params.key || "").trim();
  if (!rawKey) throw new ZulvakoError(ErrorCode.INVALID_ARGUMENT, "press requires 'key' (e.g. 'Enter', 'Escape', 'Control+a').");
  const target = await resolveTarget({ host, port, target_id: params.target_id, signal: ctx?.signal });

  const parts = rawKey.split("+").map((p) => p.trim()).filter(Boolean);
  let modifiers = 0;
  for (const p of parts.slice(0, -1)) {
    const low = p.toLowerCase();
    if (low === "alt") modifiers |= 1;
    else if (low === "ctrl" || low === "control") modifiers |= 2;
    else if (low === "meta" || low === "cmd") modifiers |= 4;
    else if (low === "shift") modifiers |= 8;
  }
  const mainKey = parts[parts.length - 1];
  const def = KEY_DEFS[mainKey] || {
    key: mainKey,
    code: mainKey.length === 1 ? `Key${mainKey.toUpperCase()}` : mainKey,
    vk: mainKey.length === 1 ? mainKey.toUpperCase().charCodeAt(0) : 0,
  };

  return await withCdpSocket(
    target.webSocketDebuggerUrl,
    async ({ send }) => {
      await send("Input.dispatchKeyEvent", {
        type: "keyDown",
        modifiers,
        key: def.key,
        code: def.code,
        windowsVirtualKeyCode: def.vk,
        nativeVirtualKeyCode: def.vk,
        ...(mainKey.length === 1 && !modifiers ? { text: mainKey } : {}),
      });
      await send("Input.dispatchKeyEvent", {
        type: "keyUp",
        modifiers,
        key: def.key,
        code: def.code,
        windowsVirtualKeyCode: def.vk,
        nativeVirtualKeyCode: def.vk,
      });
      return { ok: true, target_id: target.id, key: rawKey, modifiers };
    },
    { signal: ctx?.signal }
  );
}

export async function cdpWaitFor(params = {}, ctx = {}) {
  const host = assertLoopbackHost(params.host);
  const port = resolvePort(params.port);
  const selector = params.selector ? String(params.selector) : "";
  const text = params.text ? String(params.text) : "";
  const exprArg = params.expr ? String(params.expr) : "";
  if (!selector && !text && !exprArg) {
    throw new ZulvakoError(ErrorCode.INVALID_ARGUMENT, "wait_for requires 'selector', 'text', or 'expr'.");
  }
  const timeoutMs = Math.min(Math.max(Number(params.timeout_ms ?? 5000), 100), 30_000);
  const pollMs = Math.min(Math.max(Number(params.poll_ms ?? 120), 40), 1000);
  const target = await resolveTarget({ host, port, target_id: params.target_id, signal: ctx?.signal });

  const checkExpr = exprArg
    ? `Boolean((() => { return (${exprArg}); })())`
    : selector
    ? `(() => { ${SHADOW_DOM_HELPER} return Boolean(__zQuery(${JSON.stringify(selector)})); })()`
    : `Boolean((document.body?.innerText || "").includes(${JSON.stringify(text)}))`;

  const started = Date.now();
  return await withCdpSocket(
    target.webSocketDebuggerUrl,
    async ({ send }) => {
      while (Date.now() - started < timeoutMs) {
        if (ctx?.signal?.aborted) throw new ZulvakoError(ErrorCode.CANCELLED, "wait_for cancelled.");
        const res = await send("Runtime.evaluate", { expression: checkExpr, returnByValue: true });
        if (res?.result?.value === true) {
          return { ok: true, matched: true, target_id: target.id, elapsed_ms: Date.now() - started };
        }
        await waitMs(pollMs);
      }
      return { ok: false, matched: false, target_id: target.id, elapsed_ms: Date.now() - started, error: "TIMEOUT" };
    },
    { signal: ctx?.signal }
  );
}

export async function cdpStyles(params = {}, ctx = {}) {
  const host = assertLoopbackHost(params.host);
  const port = resolvePort(params.port);
  const selector = String(params.selector || "body").trim();
  const props = Array.isArray(params.properties) && params.properties.length > 0
    ? params.properties
    : ["display", "position", "width", "height", "color", "backgroundColor", "fontSize", "fontFamily", "margin", "padding", "zIndex", "opacity", "overflow"];
  const target = await resolveTarget({ host, port, target_id: params.target_id, signal: ctx?.signal });

  const expr = `(() => {
    ${SHADOW_DOM_HELPER}
    const el = __zQuery(${JSON.stringify(selector)});
    if (!el) return { found: false };
    const cs = getComputedStyle(el);
    const styles = {};
    for (const p of ${JSON.stringify(props)}) styles[p] = cs[p] ?? cs.getPropertyValue(p);
    const r = el.getBoundingClientRect();
    return {
      found: true,
      tag: el.tagName.toLowerCase(),
      id: el.id || null,
      classes: [...el.classList].slice(0, 12),
      rect: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) },
      styles,
    };
  })()`;

  return await withCdpSocket(
    target.webSocketDebuggerUrl,
    async ({ send }) => {
      const res = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
      const val = res?.result?.value || { found: false };
      if (!val.found) return { ok: false, target_id: target.id, error: `Selector '${selector}' not found.` };
      return { ok: true, target_id: target.id, selector, ...val };
    },
    { signal: ctx?.signal }
  );
}

export async function cdpReload(params = {}, ctx = {}) {
  const host = assertLoopbackHost(params.host);
  const port = resolvePort(params.port);
  const ignoreCache = Boolean(params.ignore_cache);
  const waitMsVal = Math.min(Math.max(Number(params.wait_ms ?? 4000), 200), 20_000);
  const target = await resolveTarget({ host, port, target_id: params.target_id, signal: ctx?.signal });

  return await withCdpSocket(
    target.webSocketDebuggerUrl,
    async ({ send, waitForEvent }) => {
      await send("Page.enable");
      const loaded = waitForEvent("Page.loadEventFired", waitMsVal);
      await send("Page.reload", { ignoreCache });
      await loaded;
      if (target.id) bumpDomGeneration(target.id);
      return { ok: true, target_id: target.id, reloaded: true, ignore_cache: ignoreCache };
    },
    { signal: ctx?.signal }
  );
}

export async function cdpElementShot(params = {}, ctx = {}) {
  const host = assertLoopbackHost(params.host);
  const port = resolvePort(params.port);
  const selector = String(params.selector || "").trim();
  if (!selector) throw new ZulvakoError(ErrorCode.INVALID_ARGUMENT, "element_shot requires 'selector'.");
  const target = await resolveTarget({ host, port, target_id: params.target_id, signal: ctx?.signal });
  const padding = Math.min(Math.max(Number(params.padding ?? 0), 0), 64);

  return await withCdpSocket(
    target.webSocketDebuggerUrl,
    async ({ send }) => {
      const rectRes = await send("Runtime.evaluate", {
        expression: `(() => { ${SHADOW_DOM_HELPER} const el = __zQuery(${JSON.stringify(selector)}); if (!el) return null; el.scrollIntoView({ behavior: "instant", block: "center" }); const r = el.getBoundingClientRect(); return { x: r.x + window.scrollX, y: r.y + window.scrollY, width: r.width, height: r.height }; })()`,
        returnByValue: true,
      });
      const r = rectRes?.result?.value;
      if (!r || r.width <= 0 || r.height <= 0) {
        return { ok: false, target_id: target.id, error: `Element '${selector}' not visible.` };
      }
      const res = await send("Page.captureScreenshot", {
        format: "png",
        clip: {
          x: Math.max(0, r.x - padding),
          y: Math.max(0, r.y - padding),
          width: Math.max(1, r.width + padding * 2),
          height: Math.max(1, r.height + padding * 2),
          scale: 1,
        },
      });
      const b64 = String(res?.data || "");
      return {
        ok: Boolean(b64),
        target_id: target.id,
        selector,
        bytes: Buffer.from(b64, "base64").length,
        _mcp_images: b64 ? [{ data: b64, mimeType: "image/png" }] : [],
      };
    },
    { signal: ctx?.signal }
  );
}

export async function cdpAudit(params = {}, ctx = {}) {
  const [perf, a11y, cons, net] = await Promise.all([
    cdpPerf(params, ctx).catch((e) => ({ ok: false, error: e.message })),
    cdpA11y(params, ctx).catch((e) => ({ ok: false, error: e.message })),
    cdpConsole({ ...params, level: "error", duration_ms: 400 }, ctx).catch((e) => ({ ok: false, error: e.message })),
    cdpNetwork({ ...params, only_errors: true, duration_ms: 400 }, ctx).catch((e) => ({ ok: false, error: e.message })),
  ]);
  const seoHost = assertLoopbackHost(params.host);
  const seoPort = resolvePort(params.port);
  let seo = null;
  try {
    const target = await resolveTarget({ host: seoHost, port: seoPort, target_id: params.target_id, signal: ctx?.signal });
    seo = await withCdpSocket(
      target.webSocketDebuggerUrl,
      async ({ send }) => {
        const r = await send("Runtime.evaluate", {
          expression: `(() => ({
            title: document.title || null,
            meta_description: document.querySelector('meta[name="description"]')?.content || null,
            viewport: document.querySelector('meta[name="viewport"]')?.content || null,
            canonical: document.querySelector('link[rel="canonical"]')?.href || null,
            og_title: document.querySelector('meta[property="og:title"]')?.content || null,
          }))()`,
          returnByValue: true,
        });
        return r?.result?.value || null;
      },
      { signal: ctx?.signal }
    );
  } catch {}

  return {
    ok: true,
    perf: perf.ok ? perf.vitals : perf,
    perf_metrics: perf.ok ? perf.metrics : null,
    a11y: a11y.ok ? { total_issues: a11y.total_issues, ...a11y.audit } : a11y,
    console_errors: cons.ok ? { count: cons.count, entries: cons.entries } : cons,
    network_errors: net.ok ? { count: net.failed_count, requests: net.requests } : net,
    seo,
  };
}

export const DEVTOOLS_ACTIONS = {
  console: {
    description: "Chrome DevTools Console capture: logs, warnings, uncaught exceptions & browser errors (supports reload, level filter).",
    handler: async (_engines, params, ctx) => ({ ok: true, success: true, domain: "Browser", action: "console", data: await cdpConsole(params, ctx), error: null }),
  },
  network: {
    description: "Chrome DevTools Network monitor: requests, status codes, MIME, bytes, timings & failed requests (supports reload, filter, only_errors).",
    handler: async (_engines, params, ctx) => ({ ok: true, success: true, domain: "Browser", action: "network", data: await cdpNetwork(params, ctx), error: null }),
  },
  perf: {
    description: "Chrome DevTools Performance & Web Vitals: TTFB, FP, FCP, LCP, DOMContentLoaded, Load, JSHeap, Nodes & Layout counts.",
    handler: async (_engines, params, ctx) => ({ ok: true, success: true, domain: "Browser", action: "perf", data: await cdpPerf(params, ctx), error: null }),
  },
  a11y: {
    description: "Chrome DevTools Accessibility Tree + quick a11y audit (alt text, labels, button/link names, lang, heading skips).",
    handler: async (_engines, params, ctx) => ({ ok: true, success: true, domain: "Browser", action: "a11y", data: await cdpA11y(params, ctx), error: null }),
  },
  storage: {
    description: "Inspect/set/remove/clear localStorage, sessionStorage & cookies (metadata redacted).",
    handler: async (_engines, params, ctx) => ({ ok: true, success: true, domain: "Browser", action: "storage", data: await cdpStorage(params, ctx), error: null }),
  },
  emulate: {
    description: "Device/viewport emulation (desktop, laptop, 4k, tablet, mobile, iphone, pixel, touch, dark/light color_scheme, reset).",
    handler: async (_engines, params, ctx) => ({ ok: true, success: true, domain: "Browser", action: "emulate", data: await cdpEmulate(params, ctx), error: null }),
  },
  hover: {
    description: "Hover mouse over a DOM element (including Shadow DOM) by CSS selector or text.",
    handler: async (_engines, params, ctx) => ({ ok: true, success: true, domain: "Browser", action: "hover", data: await cdpHover(params, ctx), error: null }),
  },
  scroll: {
    description: "Scroll page (top, bottom, up, down, amount) or scroll CSS selector into view.",
    handler: async (_engines, params, ctx) => ({ ok: true, success: true, domain: "Browser", action: "scroll", data: await cdpScroll(params, ctx), error: null }),
  },
  press: {
    description: "Dispatch keyboard keys & shortcuts (Enter, Escape, Tab, ArrowDown, Control+a, etc.).",
    handler: async (_engines, params, ctx) => ({ ok: true, success: true, domain: "Browser", action: "press", data: await cdpPress(params, ctx), error: null }),
  },
  wait_for: {
    description: "Poll until a CSS selector (including Shadow DOM), page text, or JS expression matches.",
    handler: async (_engines, params, ctx) => ({ ok: true, success: true, domain: "Browser", action: "wait_for", data: await cdpWaitFor(params, ctx), error: null }),
  },
  styles: {
    description: "Inspect computed CSS styles, classes & bounding rect for any element selector.",
    handler: async (_engines, params, ctx) => ({ ok: true, success: true, domain: "Browser", action: "styles", data: await cdpStyles(params, ctx), error: null }),
  },
  reload: {
    description: "Reload active CDP tab (supports ignore_cache: true hard reload).",
    handler: async (_engines, params, ctx) => ({ ok: true, success: true, domain: "Browser", action: "reload", data: await cdpReload(params, ctx), error: null }),
  },
  element_shot: {
    description: "Capture cropped PNG screenshot of a specific CSS element selector via CDP.",
    handler: async (_engines, params, ctx) => ({ ok: true, success: true, domain: "Browser", action: "element_shot", data: await cdpElementShot(params, ctx), error: null }),
  },
  audit: {
    description: "One-shot Chrome DevTools audit: Web Vitals + Performance + A11y + Console errors + Network errors + SEO meta.",
    handler: async (_engines, params, ctx) => ({ ok: true, success: true, domain: "Browser", action: "audit", data: await cdpAudit(params, ctx), error: null }),
  },
};
