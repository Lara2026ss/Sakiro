import test from "node:test";
import assert from "node:assert/strict";
import {
  ExternalMcpBridge,
  resolveBlenderMcpCommand,
  resolveRobloxMcpCommand,
} from "../src/remote/external-mcp-bridge.mjs";

test("Remote External MCP Bridge: discovery, status, readonly policy & pause guard", async () => {
  const bridge = new ExternalMcpBridge();
  try {
    const defs = bridge.getToolDefinitions();
    assert.deepEqual(defs.map((d) => d.name), ["RobloxStudio", "Blender"]);
    assert.equal(bridge.isBridgeTool("RobloxStudio"), true);
    assert.equal(bridge.isBridgeTool("Blender"), true);
    assert.equal(bridge.isBridgeTool("Workspace"), false);

    // Status calls (no spawn required)
    const rStatus = await bridge.callTool("RobloxStudio", { action: "status" });
    const rJson = JSON.parse(rStatus.content[0].text);
    assert.equal(rJson.ok, true);
    assert.equal(rJson.bridge, "RobloxStudio");

    const bStatus = await bridge.callTool("Blender", { action: "status" });
    const bJson = JSON.parse(bStatus.content[0].text);
    assert.equal(bJson.ok, true);
    assert.equal(bJson.bridge, "Blender");

    // Kill-switch pause blocks both
    const pausedRes = await bridge.callTool("Blender", { action: "exec_python", code: "print(1)" }, { isPaused: () => true });
    assert.equal(pausedRes.isError, true);
    assert.equal(JSON.parse(pausedRes.content[0].text).error.code, "REMOTE_PAUSED");

    // Readonly policy blocks mutating execute_luau & exec_python
    const roRoblox = await bridge.callTool("RobloxStudio", { action: "exec_luau", code: "print(1)" }, { remotePolicy: "readonly" });
    assert.equal(roRoblox.isError, true);
    assert.equal(JSON.parse(roRoblox.content[0].text).error.code, "REMOTE_READONLY_BLOCKED");

    const roBlender = await bridge.callTool("Blender", { action: "exec_python", code: "import bpy" }, { remotePolicy: "readonly" });
    assert.equal(roBlender.isError, true);
    assert.equal(JSON.parse(roBlender.content[0].text).error.code, "REMOTE_READONLY_BLOCKED");
  } finally {
    await bridge.closeAll();
  }
});

test("Remote External MCP Bridge: live STDIO handshake with installed RobloxStudio & Blender MCPs", async () => {
  const robloxSpec = resolveRobloxMcpCommand();
  const blenderSpec = resolveBlenderMcpCommand();
  const bridge = new ExternalMcpBridge();
  try {
    if (robloxSpec.available) {
      const rList = await bridge.callTool("RobloxStudio", { action: "list_tools" }, { remotePolicy: "balanced" });
      assert.equal(Boolean(rList.isError), false, rList.content[0].text);
      const parsed = JSON.parse(rList.content[0].text);
      assert.equal(parsed.ok, true);
      assert.ok(parsed.count >= 5, `Expected >=5 Roblox Studio MCP tools, got ${parsed.count}`);
      assert.ok(parsed.tools.some((t) => t.name === "execute_luau"));
    }

    if (blenderSpec.available) {
      const bList = await bridge.callTool("Blender", { action: "list_tools" }, { remotePolicy: "balanced" });
      assert.equal(Boolean(bList.isError), false, bList.content[0].text);
      const parsed = JSON.parse(bList.content[0].text);
      assert.equal(parsed.ok, true);
      assert.ok(parsed.count >= 5, `Expected >=5 Blender MCP tools, got ${parsed.count}`);
      assert.ok(parsed.tools.some((t) => t.name === "execute_blender_code"));
    }
  } finally {
    await bridge.closeAll();
  }
});
