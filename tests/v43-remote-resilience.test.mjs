import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startResilientTunnel } from "../src/remote/tunnel-adapter.mjs";
import { RemoteGateway } from "../src/remote/remote-gateway.mjs";

test("v4.3 tunnel-adapter: auto-reconnects even after initial startup failure", async () => {
  let calls = 0;
  const states = [];
  const urls = [];

  const tunnel = await startResilientTunnel({
    tunnel: "tailscale",
    port: 8765,
    backoffSchedule: [20, 40],
    onStateChanged: (s) => states.push(s.state),
    onUrlChanged: (u) => urls.push(u),
    starter: async () => {
      calls += 1;
      if (calls === 1) {
        return { ok: false, provider: "tailscale", warning: "initial timeout", stop: async () => {} };
      }
      return { ok: true, provider: "tailscale", publicUrl: "https://demo.ts.net", stop: async () => {} };
    },
  });

  try {
    assert.equal(tunnel.state, "reconnecting");
    await new Promise((r) => setTimeout(r, 90));
    assert.ok(calls >= 2, `Expected retry after initial failure, got calls=${calls}`);
    assert.equal(urls[0], "https://demo.ts.net");
    assert.ok(states.includes("error"));
    assert.ok(states.includes("reconnecting"));
    assert.ok(states.includes("connected"));
  } finally {
    await tunnel.stop();
  }
});

test("v4.3 RemoteGateway: upgraded /ui dashboard, /favicon.ico 204, and new admin endpoints", async () => {
  const tmpVault = fs.mkdtempSync(path.join(os.tmpdir(), "sakiro-v43-"));
  const gw = new RemoteGateway({ port: 0, vaultDir: tmpVault, enableExternalBridges: false });
  const info = await gw.start();
  const headers = {
    "Content-Type": "application/json",
    "X-Sakiro-Admin-Token": info.adminToken,
  };
  try {
    const base = `http://127.0.0.1:${info.port}`;

    // /favicon.ico -> 204 (no 404 log spam)
    const fav = await fetch(`${base}/favicon.ico`);
    assert.equal(fav.status, 204);

    // /ui contains all 4 redesigned tabs and stability metrics
    const uiRes = await fetch(`${base}/ui`);
    assert.equal(uiRes.status, 200);
    const html = await uiRes.text();
    assert.ok(html.includes("Tools &amp; Bridges (8)"));
    assert.ok(html.includes("Sesiones &amp; Clientes OAuth"));
    assert.ok(html.includes("Logs &amp; Auditoría"));
    assert.ok(html.includes("Reconectar túnel"));
    assert.ok(html.includes("SSE heartbeat: 25s"));

    // Admin endpoints require token
    assert.equal((await fetch(`${base}/admin/logs`)).status, 403);
    assert.equal((await fetch(`${base}/admin/sessions/prune`, { method: "POST" })).status, 403);
    assert.equal((await fetch(`${base}/admin/stats/reset`, { method: "POST" })).status, 403);

    // Valid admin calls succeed
    const logsRes = await fetch(`${base}/admin/logs?lines=20`, { headers });
    assert.equal(logsRes.status, 200);
    const logsJson = await logsRes.json();
    assert.equal(logsJson.ok, true);
    assert.ok(Array.isArray(logsJson.logs));

    const pruneRes = await fetch(`${base}/admin/sessions/prune`, { method: "POST", headers, body: "{}" });
    assert.equal(pruneRes.status, 200);
    assert.equal((await pruneRes.json()).ok, true);

    const resetRes = await fetch(`${base}/admin/stats/reset`, { method: "POST", headers, body: "{}" });
    assert.equal(resetRes.status, 200);
    assert.equal((await resetRes.json()).ok, true);
  } finally {
    await gw.stop();
    fs.rmSync(tmpVault, { recursive: true, force: true });
  }
});
