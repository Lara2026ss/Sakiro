import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHUNX_EXE = path.join(ROOT, "services", "shunx-service", "bin", "publish", "SakiroShunX.exe");

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
  });
}

function getTokenPath(port) {
  const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  return path.join(localApp, "SakiroHost", "security", `shunx_${port}.token`);
}

async function waitForToken(port, timeoutMs = 8000) {
  const p = getTokenPath(port);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(p)) {
      const tok = fs.readFileSync(p, "utf8").trim();
      if (tok.length >= 32) return tok;
    }
    await new Promise((r) => { const t = setTimeout(r, 80); t.unref?.(); });
  }
  throw new Error(`Timed out waiting for ShunX token at ${p}`);
}

async function req(port, token, route, body = null, headers = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${route}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { "X-ShunX-Token": token } : {}),
      ...headers,
    },
    body: JSON.stringify(body || {}),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

test("Phase 3: SakiroShunX.exe isolated headless E2E (401/403, /health, /windows, /hud/status)", async () => {
  assert.equal(fs.existsSync(SHUNX_EXE), true, `Missing ${SHUNX_EXE}`);
  const port = await getFreePort();
  const child = spawn(SHUNX_EXE, ["--port", String(port), "--parent-pid", String(process.pid)], {
    stdio: "ignore",
    windowsHide: true,
  });

  let token = "";
  try {
    token = await waitForToken(port);

    // 1. Auth & Origin security
    const noAuth = await req(port, "", "/health");
    assert.equal(noAuth.status, 401);

    const badOrigin = await req(port, token, "/health", {}, { Origin: "https://evil.example.com" });
    assert.equal(badOrigin.status, 403);

    // 2. /health headless v2.1.0 contract
    const health = await req(port, token, "/health");
    assert.equal(health.status, 200);
    assert.equal(health.json.ok, true);
    assert.equal(health.json.service, "SakiroShunX");
    assert.equal(health.json.engine, "shunx-headless-actions");
    assert.equal(health.json.hud_removed, true);
    assert.equal(health.json.hud_enabled, false);
    assert.equal(health.json.loaded_icons_count, 0);

    // 3. /windows action works headless
    const wins = await req(port, token, "/windows", {});
    assert.equal(wins.status, 200);
    assert.equal(wins.json.ok, true);
    assert.equal(Array.isArray(wins.json.windows), true);

    // 4. /hud/state & /hud/status are clean headless no-ops
    const hs = await req(port, token, "/hud/state", { state: "thinking", label: "noop" });
    assert.equal(hs.status, 200);
    assert.equal(hs.json.hud_removed, true);
    const st = await req(port, token, "/hud/status");
    assert.equal(st.status, 200);
    assert.equal(st.json.enabled, false);
    assert.equal(st.json.visible, false);
    assert.equal(st.json.headless, true);
  } finally {
    if (token) {
      await req(port, token, "/shutdown").catch(() => {});
    }
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        try { child.kill(); } catch {}
        resolve();
      }, 2000);
      timer.unref?.();
      child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
});
