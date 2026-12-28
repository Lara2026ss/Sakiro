import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createPlusServer } from "../server.mjs";
import { evaluateRemotePolicy } from "../src/remote/remote-policy.mjs";
import { renderSakiroTuiFrame } from "../src/remote/tui/sakiro-tui.mjs";

test("v4.4 hidden fixes, expanded domains, Block 2 dead-domain removal & Tailscale TUI frame", async () => {
  const { kernel } = await createPlusServer({ lazyRobloxBridge: true, loadPlugins: false });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sakiro_v44_"));
  const sampleFile = path.join(tmpDir, "demo.log");
  fs.writeFileSync(sampleFile, "line1 info\nline2 warn\nline3 error boom\nline4 ok\n", "utf8");
  try {
    // 1. Block 2: Dead legacy host domains are unregistered
    for (const dead of ["LinkedIn", "Orbit", "Shortcuts", "Workflows"]) {
      assert.equal(kernel.hostEngine.domains.has(dead), false, `Expected ${dead} removed`);
    }
    assert.equal(kernel.hostEngine.domains.size, 10);

    // 2. Step 1: Runner remote policy allows entering Runner.run / Runner.batch
    assert.equal(
      evaluateRemotePolicy({ domain: "Runner", action: "run", risk: "WRITE", remotePolicy: "readonly" }).allowed,
      true
    );
    assert.equal(
      evaluateRemotePolicy({ domain: "Runner", action: "batch", risk: "WRITE", remotePolicy: "readonly" }).allowed,
      true
    );

    // 3. Step 1: files.read, files.write, files.list, help, snippets work via canonical names in Runner.run
    const rShortcuts = await kernel.execute("Runner", {
      action: "run",
      code: `
        const rf = await files.read(${JSON.stringify(sampleFile)});
        const lf = await files.list(${JSON.stringify(tmpDir)});
        const h = await help("tail_file");
        return { rfOk: rf?.ok, lfOk: lf?.ok, hOk: h?.ok };
      `,
    });
    assert.equal(rShortcuts.ok, true, JSON.stringify(rShortcuts.error));
    assert.equal(rShortcuts.data.result.rfOk, true);
    assert.equal(rShortcuts.data.result.lfOk, true);
    assert.equal(rShortcuts.data.result.hOk, true);

    // 4. Step 2: New domain actions (file_to_markdown, tail_file, network_info)
    const mdRes = await kernel.execute("Workspace", { action: "file_to_markdown", path: sampleFile });
    assert.equal(mdRes.ok, true);
    assert.ok(mdRes.data.markdown.includes("# demo.log"));

    const tailRes = await kernel.execute("Shell", { action: "tail_file", path: sampleFile, lines: 10, grep: "error" });
    assert.equal(tailRes.ok, true);
    assert.equal(tailRes.data.returned, 1);
    assert.ok(tailRes.data.lines[0].includes("error boom"));

    const netRes = await kernel.execute("Machine", { action: "network_info" });
    assert.equal(netRes.ok, true);
    assert.ok(typeof netRes.data.hostname === "string");
    assert.ok(Array.isArray(netRes.data.addresses));
    assert.equal(typeof netRes.data.tailscale?.available, "boolean");

    // 5. Step 5: Dedicated Tailscale TUI renders cleanly in plain mode
    const frame = renderSakiroTuiFrame(
      {
        version: "4.4.0",
        paused: false,
        remotePolicy: "balanced",
        toolMode: "full",
        toolCount: 8,
        uptimeSec: 125,
        mcpUrl: "https://example.ts.net/mcp",
        tunnelProvider: "tailscale",
        tunnelState: "connected",
        tailscale: { available: true, online: true, dnsName: "pc.tail.ts.net", ip: "100.64.0.1", backendState: "Running" },
        externalMcps: {
          RobloxStudio: { available: true, connected: false },
          Blender: { available: true, connected: true, tools_count: 23 },
        },
        events: ["16:45:00  POST /mcp -> 200"],
      },
      { plain: true }
    );
    assert.ok(frame.includes("SAKIRO v4.4.0"));
    assert.ok(frame.includes("TAILSCALE & CONNECTION"));
    assert.ok(frame.includes("pc.tail.ts.net"));
    assert.ok(frame.includes("RobloxStudio: standby"));
    assert.ok(frame.includes("Blender: connected(23)"));
    assert.ok(frame.includes("[P]Pause"));
    assert.ok(frame.includes("[T]Tailscale"));
    assert.ok(frame.includes("[B]Bridges"));
  } finally {
    await kernel.shutdown();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
