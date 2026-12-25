import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { validateHumanLuau } from "../studio/src/domains/roblox-core/luau-human-validator.mjs";
import { registerCoreDomains } from "../studio/src/domains/core-domains.mjs";
import { registerExpertDomains } from "../studio/src/domains/expert-domains.mjs";
import { registerWorldDomains } from "../studio/src/domains/world-domains.mjs";
import { registerBlenderDomains } from "../studio/src/domains/blender-domains.mjs";

const __testsDir = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__testsDir, "..");

function createMockKernel() {
  const subdomains = new Map();
  return {
    subdomains,
    domains: subdomains,
    registerDomain(def) {
      subdomains.set(def.name, def);
    },
  };
}

function createMockBridge() {
  const calls = [];
  return {
    calls,
    async dispatch(domain, operation, args) {
      calls.push({ domain, operation, args });
      return { ok: true, mocked: true, domain, operation, data: args };
    },
  };
}

test("Luau Human Validator: enforces --!strict, bans AI banners & deprecated APIs, checks cleanup", () => {
  const bad = [
    "-- === SERVICES ===",
    "local Players = game:GetService('Players')",
    "-- #region Init",
    "wait(1)",
    "spawn(function() end)",
    "local bv = Instance.new('BodyVelocity')",
    "workspace.ChildAdded:connect(function() end)",
  ].join("\n");

  const badRes = validateHumanLuau(bad);
  assert.equal(badRes.ok, false);
  assert.equal(badRes.strict, false);
  assert.ok(badRes.errors.some((e) => e.rule === "missing_strict"));
  assert.ok(badRes.errors.some((e) => e.rule === "ai_divider"));
  assert.ok(badRes.errors.some((e) => e.rule === "ai_region"));
  assert.ok(badRes.errors.some((e) => e.rule === "deprecated_wait"));
  assert.ok(badRes.errors.some((e) => e.rule === "deprecated_spawn"));
  assert.ok(badRes.errors.some((e) => e.rule === "deprecated_body_mover"));
  assert.ok(badRes.errors.some((e) => e.rule === "deprecated_connect"));

  const parallelBad = [
    "--!strict",
    "task.desynchronize()",
    "local m = require(script.Mod)",
    "task.synchronize()",
  ].join("\n");
  const parRes = validateHumanLuau(parallelBad);
  assert.equal(parRes.ok, false);
  assert.ok(parRes.errors.some((e) => e.rule === "parallel_require"));

  const warnOnly = [
    "--!strict",
    "local Players = game:GetService('Players')",
    "Players.PlayerAdded:Connect(function() end)",
  ].join("\n");
  const warnRes = validateHumanLuau(warnOnly);
  assert.equal(warnRes.ok, true);
  assert.equal(warnRes.warnings.length, 1);
  assert.equal(warnRes.warnings[0].rule, "uncleaned_connection");

  const clean = [
    "--!strict",
    "local Players = game:GetService('Players')",
    "local conn = Players.PlayerAdded:Connect(function(_player: Player)",
    "\ttask.wait(0.1)",
    "end)",
    "script.Destroying:Connect(function()",
    "\tconn:Disconnect()",
    "end)",
  ].join("\n");
  const cleanRes = validateHumanLuau(clean);
  assert.equal(cleanRes.ok, true);
  assert.equal(cleanRes.errors.length, 0);
  assert.equal(cleanRes.warnings.length, 0);
});

test("Domain Wiring: all new AAA operations are registered on target domains", () => {
  const kernel = createMockKernel();
  registerCoreDomains(kernel);
  registerExpertDomains(kernel);
  registerWorldDomains(kernel);
  registerBlenderDomains(kernel);

  assert.ok(kernel.subdomains.get("Luau").operations.validate_human_style);
  assert.ok(kernel.subdomains.get("Effects").operations.create_vfx_layer_stack);
  assert.ok(kernel.subdomains.get("Effects").operations.scaffold_vfx_pool_module);
  assert.ok(kernel.subdomains.get("Rig").operations.create_keyframe_sequence);
  assert.ok(kernel.subdomains.get("Rig").operations.setup_ik_control);
  assert.ok(kernel.subdomains.get("Rig").operations.scaffold_spring_motion_module);
  assert.ok(kernel.subdomains.get("UI").operations.create_flex_container);
  assert.ok(kernel.subdomains.get("UI").operations.create_canvas_group_card);
  assert.ok(kernel.subdomains.get("UI").operations.scaffold_ui_motion_module);
  assert.ok(kernel.subdomains.get("World").operations.import_blender_package);
  assert.ok(kernel.subdomains.get("World").operations.configure_streaming_world);
  assert.ok(kernel.subdomains.get("Playtest").operations.scaffold_vehicle_replication);
  assert.ok(kernel.subdomains.get("Playtest").operations.scaffold_parallel_actor_pool);
  assert.ok(kernel.subdomains.get("Playtest").operations.audit_place_performance);
  assert.ok(kernel.subdomains.get("Pipeline").operations.import_blender_package);
});

test("All scaffolded Luau modules pass validateHumanLuau with 0 errors and 0 warnings", async () => {
  const kernel = createMockKernel();
  registerCoreDomains(kernel);
  registerExpertDomains(kernel);
  registerWorldDomains(kernel);
  const bridge = createMockBridge();

  const vfxPool = await kernel.subdomains.get("Effects").operations.scaffold_vfx_pool_module.local({
    bridge,
    args: { writeToStudio: false, maxPoolSize: 24, cullDistance: 150 },
  });
  assert.equal(vfxPool.ok, true);
  assert.equal(vfxPool.validation.errors.length, 0);
  assert.equal(vfxPool.validation.warnings.length, 0);

  const spring = await kernel.subdomains.get("Rig").operations.scaffold_spring_motion_module.local({
    bridge,
    args: { writeToStudio: false, stiffness: 200, damping: 22 },
  });
  assert.equal(spring.ok, true);
  assert.equal(spring.validation.errors.length, 0);
  assert.equal(spring.validation.warnings.length, 0);

  const uiMotion = await kernel.subdomains.get("UI").operations.scaffold_ui_motion_module.local({
    bridge,
    args: { writeToStudio: false },
  });
  assert.equal(uiMotion.ok, true);
  assert.equal(uiMotion.validation.errors.length, 0);
  assert.equal(uiMotion.validation.warnings.length, 0);

  const vehicle = await kernel.subdomains.get("Playtest").operations.scaffold_vehicle_replication.local({
    bridge,
    args: { writeToStudio: false, tickRateHz: 20 },
  });
  assert.equal(vehicle.ok, true);
  assert.equal(vehicle.validation.server.errors.length, 0);
  assert.equal(vehicle.validation.server.warnings.length, 0);
  assert.equal(vehicle.validation.client.errors.length, 0);
  assert.equal(vehicle.validation.client.warnings.length, 0);
  assert.match(vehicle.serverSource, /UnreliableRemoteEvent/);
  assert.match(vehicle.clientSource, /workspace:BulkMoveTo/);

  const parallel = await kernel.subdomains.get("Playtest").operations.scaffold_parallel_actor_pool.local({
    bridge,
    args: { writeToStudio: false, workerCount: 4 },
  });
  assert.equal(parallel.ok, true);
  assert.equal(parallel.validation.worker.errors.length, 0);
  assert.equal(parallel.validation.worker.warnings.length, 0);
  assert.equal(parallel.validation.config.errors.length, 0);
  assert.equal(parallel.validation.config.warnings.length, 0);
  assert.match(parallel.workerSource, /task\.desynchronize\(\)/);
  assert.match(parallel.workerSource, /task\.synchronize\(\)/);
});

test("VFX, Rig, UI & Streaming specs enforce rate budgets, R15/R6 parts, and flex/canvas props", async () => {
  const kernel = createMockKernel();
  registerExpertDomains(kernel);
  registerWorldDomains(kernel);
  const bridge = createMockBridge();

  const vfx = await kernel.subdomains.get("Effects").operations.create_vfx_layer_stack.local({
    bridge,
    args: { preset: "portal", rateBudget: 30, flipbookLayout: "Custom", flipbookSizeX: 4, flipbookSizeY: 4, dryRun: true },
  });
  assert.equal(vfx.ok, true);
  const totalRate = vfx.spec.layers.coreRate + vfx.spec.layers.sparksRate + vfx.spec.layers.smokeRate;
  assert.ok(totalRate <= 30, `Expected totalRate <= 30, got ${totalRate}`);
  assert.equal(vfx.spec.flipbookLayout, "Custom");
  assert.equal(vfx.spec.flipbookSizeX, 4);

  const r15 = await kernel.subdomains.get("Rig").operations.create_keyframe_sequence.local({
    bridge,
    args: { rigType: "R15", preset: "slash", dryRun: true },
  });
  assert.equal(r15.spec.parts.length, 16);
  assert.ok(r15.spec.keyframes.length >= 4);

  const r6 = await kernel.subdomains.get("Rig").operations.create_keyframe_sequence.local({
    bridge,
    args: { rigType: "R6", preset: "wave", dryRun: true },
  });
  assert.equal(r6.spec.parts.length, 7);

  const ik = await kernel.subdomains.get("Rig").operations.setup_ik_control.local({
    bridge,
    args: { rigPath: "workspace.Hero", type: "LookAt", chainRoot: "Head", endEffector: "Head", dryRun: true },
  });
  assert.equal(ik.ok, true);
  assert.equal(ik.spec.type, "LookAt");

  const flex = await kernel.subdomains.get("UI").operations.create_flex_container.local({
    bridge,
    args: { wraps: true, items: [{ name: "A", flexMode: "Grow", growRatio: 2 }], dryRun: true },
  });
  assert.equal(flex.ok, true);
  assert.equal(flex.spec.items[0].flexMode, "Grow");

  const card = await kernel.subdomains.get("UI").operations.create_canvas_group_card.local({
    bridge,
    args: { cornerRadius: 16, groupTransparency: 0.1, dryRun: true },
  });
  assert.equal(card.ok, true);
  assert.equal(card.spec.cornerRadius, 16);

  const stream = await kernel.subdomains.get("World").operations.configure_streaming_world.local({
    bridge,
    args: { minRadius: 128, targetRadius: 640, streamOutBehavior: "Opportunistic", dryRun: true },
  });
  assert.equal(stream.ok, true);
  assert.equal(stream.config.targetRadius, 640);
});

test("World.import_blender_package & Pipeline.import_blender_package map PBR, CollisionFidelity & triangle caps", async () => {
  const kernel = createMockKernel();
  registerWorldDomains(kernel);
  registerBlenderDomains(kernel);
  const bridge = createMockBridge();

  const tmpManifest = path.join(os.tmpdir(), `sakiro_blender_manifest_${Date.now()}.json`);
  fs.writeFileSync(
    tmpManifest,
    JSON.stringify({
      assetName: "CyberCar",
      collisionFidelity: "Hull",
      objects: [
        { name: "BodyChassis", triangles: 8500, role: "chassis", sizeStuds: [8, 4, 16], centerStuds: [0, 2, 0] },
        { name: "SpoilerTrim", triangles: 1200, role: "decorative", sizeStuds: [4, 1, 1], centerStuds: [0, 4, 7] },
        { name: "DenseWheel", triangles: 24000, role: "precise", sizeStuds: [2, 2, 1], centerStuds: [3, 1, 4] },
      ],
    }),
    "utf8"
  );

  try {
    const res = await kernel.subdomains.get("Pipeline").operations.import_blender_package.local({
      bridge,
      args: {
        manifestPath: tmpManifest,
        modelStreamingMode: "Atomic",
        pbrMaps: {
          BodyChassis: {
            colorMap: "rbxassetid://111",
            normalMap: "rbxassetid://222",
            roughnessMap: "rbxassetid://333",
            metalnessMap: "rbxassetid://444",
          },
        },
        dryRun: true,
      },
    });
    assert.equal(res.ok, true);
    assert.equal(res.package.modelStreamingMode, "Atomic");

    const [chassis, spoiler, wheel] = res.package.objects;
    assert.equal(chassis.collisionFidelity, "Hull");
    assert.equal(chassis.canQuery, true);
    assert.equal(chassis.surfaceAppearance.normalMap, "rbxassetid://222");

    assert.equal(spoiler.collisionFidelity, "Box");
    assert.equal(spoiler.canQuery, false);
    assert.equal(spoiler.canTouch, false);

    assert.equal(wheel.collisionFidelity, "PreciseConvexDecomposition");
    assert.ok(res.package.warnings.some((w) => w.includes("20,000")));
    assert.ok(res.package.warnings.some((w) => w.includes("PreciseConvexDecomposition")));
  } finally {
    fs.rmSync(tmpManifest, { force: true });
  }
});

test("ZulvakoRobloxBridge.lua preserves globals and implements Studio handlers with TryBeginRecording", () => {
  const lua = fs.readFileSync(path.join(ROOT_DIR, "studio", "plugin", "ZulvakoRobloxBridge.lua"), "utf8");
  assert.match(lua, /_G\.__ZULVAKO_HEADLESS_INJECT/);
  assert.match(lua, /_G\.__ZULVAKO_VERSION/);
  assert.match(lua, /_G\.__ZULVAKO_DISPATCH/);
  assert.match(lua, /ChangeHistoryService:TryBeginRecording/);

  for (const handlerName of [
    "import_blender_package =",
    "configure_streaming_world =",
    "create_flex_container =",
    "create_canvas_group_card =",
    "create_parallel_actor_pool =",
    "audit_place_performance =",
    "create_vfx_layer_stack =",
    "create_keyframe_sequence =",
    "setup_ik_control =",
  ]) {
    assert.ok(lua.includes(handlerName), `Missing Lua handler: ${handlerName}`);
  }
});

test("LOC limits: all new modules stay within strict line budgets", () => {
  const limits = [
    ["studio/src/domains/roblox-core/luau-human-validator.mjs", 250],
    ["studio/src/domains/roblox-world/vfx-domain.mjs", 300],
    ["studio/src/domains/roblox-world/animation-rig-domain.mjs", 300],
    ["studio/src/domains/roblox-world/ui-pro-domain.mjs", 300],
    ["studio/src/domains/roblox-world/aaa-world-domain.mjs", 350],
    ["studio/src/domains/blender/pipeline-domain.mjs", 450],
  ];
  for (const [rel, maxLoc] of limits) {
    const lines = fs.readFileSync(path.join(ROOT_DIR, rel), "utf8").split(/\r?\n/).length;
    assert.ok(lines <= maxLoc, `${rel} has ${lines} lines (limit ${maxLoc})`);
  }
});
