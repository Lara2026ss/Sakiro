import test from "node:test";
import assert from "node:assert/strict";
import {
  ExternalMcpBridge,
  resolveBlenderMcpCommand,
} from "../src/remote/external-mcp-bridge.mjs";
import {
  buildKeyframeSequenceLuau,
  buildSpawnDummyLuau,
  buildSafeInsertLuau,
  filterProjectConsoleErrors,
} from "../src/remote/bridges/roblox-actions.mjs";
import {
  buildRigKeyframePython,
  buildBakePbrPython,
  buildExportRobloxPython,
  buildCaptureMultiviewPython,
  getBlenderJobStatus,
} from "../src/remote/bridges/blender-actions.mjs";
import { createPlusServer } from "../server.mjs";

test("v4.6 Pillar 1-3: IPv4 enforcement, Guide topics, Roblox R6/R15 math/QA/assets, Blender 5.x suite & bridge health", async () => {
  // 1. Blender MCP forces IPv4 127.0.0.1 even if BLENDER_MCP_HOST=localhost
  const prevHost = process.env.BLENDER_MCP_HOST;
  process.env.BLENDER_MCP_HOST = "localhost";
  try {
    const spec = resolveBlenderMcpCommand();
    assert.equal(spec.env.BLENDER_MCP_HOST, "127.0.0.1");
  } finally {
    if (prevHost === undefined) delete process.env.BLENDER_MCP_HOST;
    else process.env.BLENDER_MCP_HOST = prevHost;
  }

  // 2. Roblox R6/R15 KeyframeSequence exact Motor6D conversion + markers + ChangeHistoryService
  const luauR6 = buildKeyframeSequenceLuau({
    rig_type: "R6",
    name: "Slash",
    keyframes: [{ time: 0.1, poses: { "Right Arm": { rot_deg: [45, 0, 0] } }, markers: [{ name: "Hit", value: "1" }] }],
  });
  assert.ok(luauR6.includes("c0Rot:Inverse() * localPoseCF * c0Rot"));
  assert.ok(luauR6.includes("KeyframeMarker"));
  assert.ok(luauR6.includes("ChangeHistoryService:TryBeginRecording"));
  assert.ok(luauR6.includes("Right Shoulder"));

  const dummyLuau = buildSpawnDummyLuau({ rig_type: "R15", name: "QA_Dummy" });
  assert.ok(dummyLuau.includes("AnimSaves"));
  assert.ok(dummyLuau.includes("Enum.HumanoidRigType.R15"));

  const insertLuau = buildSafeInsertLuau({ asset_id: 123456, parent: "SoundService" });
  assert.ok(insertLuau.includes("InsertService:LoadAsset(123456)"));
  assert.ok(insertLuau.includes("TryBeginRecording"));

  // Console noise filter separates project errors vs plugin noise
  const filtered = filterProjectConsoleErrors(
    "Workspace.Script:5: attempt to index nil value\nuser_MyPlugin.rbxmx: error loading\nOK"
  );
  assert.equal(filtered.project_errors_count, 1);
  assert.equal(filtered.plugin_noise_count, 1);

  // 3. Blender 5.x suite builders (Slotted Actions, PBR OpenGL bake, Roblox manifest+SHA-256, multiview)
  const rigPy = buildRigKeyframePython({ action_name: "Walk", keyframes: [{ frame: 1, bones: { Spine: { rot_deg: [5, 0, 0] } } }] });
  assert.ok(rigPy.includes("action_slot"));
  assert.ok(rigPy.includes("act.slots"));

  const bakePy = buildBakePbrPython({ resolution: 1024 });
  assert.ok(bakePy.includes("normal_opengl"));
  assert.ok(bakePy.includes("ROUGHNESS"));

  const exportPy = buildExportRobloxPython({ name: "Car", format: "fbx" });
  assert.ok(exportPy.includes("axis_forward='-Y'"));
  assert.ok(exportPy.includes("non_manifold_edges"));
  assert.ok(exportPy.includes("sha256"));

  const mvPy = buildCaptureMultiviewPython({});
  assert.ok(mvPy.includes('"front"') && mvPy.includes('"top"'));

  const jobs = getBlenderJobStatus();
  assert.equal(jobs.ok, true);
  assert.ok(Array.isArray(jobs.jobs));

  // 4. Readonly policy gates mutating high-level actions on both bridges
  const bridge = new ExternalMcpBridge();
  try {
    const roAnim = await bridge.callTool("RobloxStudio", { action: "anim_create_sequence", rig_type: "R6" }, { remotePolicy: "readonly" });
    assert.equal(roAnim.isError, true);
    assert.equal(JSON.parse(roAnim.content[0].text).error.code, "REMOTE_READONLY_BLOCKED");

    const roBake = await bridge.callTool("Blender", { action: "bake_pbr_maps" }, { remotePolicy: "readonly" });
    assert.equal(roBake.isError, true);
    assert.equal(JSON.parse(roBake.content[0].text).error.code, "REMOTE_READONLY_BLOCKED");

    const guidePub = await bridge.callTool("RobloxStudio", { action: "anim_publish_guide" }, { remotePolicy: "readonly" });
    assert.equal(Boolean(guidePub.isError), false);

    const jobList = await bridge.callTool("Blender", { action: "job_status" }, { remotePolicy: "readonly" });
    assert.equal(Boolean(jobList.isError), false);
  } finally {
    await bridge.closeAll();
  }

  // 5. Guide.inspect knows both RobloxStudio and Blender
  const { kernel } = await createPlusServer({ lazyRobloxBridge: true, loadPlugins: false });
  try {
    const gR = await kernel.execute("Guide", { action: "inspect", topic: "robloxstudio" });
    assert.equal(gR.ok, true);
    assert.equal(gR.data.domain, "RobloxStudio");
    const gB = await kernel.execute("Guide", { action: "inspect", topic: "blender" });
    assert.equal(gB.ok, true);
    assert.equal(gB.data.domain, "Blender");
  } finally {
    await kernel.shutdown();
  }
});
