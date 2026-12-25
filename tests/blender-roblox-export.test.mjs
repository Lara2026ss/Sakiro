import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as blenderEngine from "../src/plus/blender-engine.mjs";
import { registerBlenderEngineDomain } from "../studio/src/domains/blender/blender-engine-domain.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const EXPECTED_EXPORTS = [
  "engineSessionInit",
  "engineSetBlueprint",
  "engineLoadReference",
  "engineCheckpoint",
  "engineRollback",
  "engineMeshCreate",
  "engineMeshEdit",
  "engineModifierStack",
  "engineAssemblyAlign",
  "engineMeasureAssembly",
  "engineAddLayerDetail",
  "engineMaterialBuild",
  "engineToonOutline",
  "engineLightingSetup",
  "engineRigSetup",
  "engineAnimateObject",
  "engineAnimateCamera",
  "engineRenderInspection",
  "engineAuditQuality",
  "engineRenderFinal",
  "engineExportAsset",
  "engineSceneDiff",
  "engineInspectNodeGraph",
  "engineWorldHdriTune",
  "engineDiagnosticOrbitCapture",
  "engineExportRoundtripCheck",
  "engineGenerateLods",
  "engineAutoSplitRoblox",
  "engineValidateRobloxRig",
  "engineExportForRoblox",
  "engineCalibrateCamera",
  "engineAuditLikeness",
  "engineMeasuredEdit",
  "engineParams",
];

test("blender-engine barrel re-exports all 34 existing + Roblox ops", () => {
  for (const name of EXPECTED_EXPORTS) {
    assert.equal(typeof blenderEngine[name], "function", `Missing export: ${name}`);
  }
});

test("src/plus/blender-engine modularized files are each <= 450 LOC", () => {
  const files = [
    "src/plus/blender-engine.mjs",
    "src/plus/blender-engine/core-ops.mjs",
    "src/plus/blender-engine/lookdev-export-ops.mjs",
    "src/plus/blender-engine/reference-ops.mjs",
  ];
  for (const rel of files) {
    const abs = path.join(ROOT, rel);
    assert.ok(fs.existsSync(abs), `Missing file: ${rel}`);
    const lines = fs.readFileSync(abs, "utf8").split(/\r?\n/).length;
    assert.ok(lines <= 450, `${rel} has ${lines} lines (must be <= 450)`);
  }
});

test("BlenderEngine domain registers the 4 new Roblox export ops", () => {
  let registered = null;
  const mockKernel = {
    registerDomain(spec) {
      registered = spec;
    },
  };
  registerBlenderEngineDomain(mockKernel);
  assert.ok(registered, "Domain was not registered");
  assert.equal(registered.name, "BlenderEngine");
  for (const op of ["generate_lods", "auto_split_roblox", "validate_roblox_rig", "export_for_roblox"]) {
    assert.ok(registered.operations[op], `Missing domain operation: ${op}`);
    assert.equal(typeof registered.operations[op].local, "function", `Operation ${op} missing local handler`);
  }
  assert.equal(Object.keys(registered.operations).length, 34);
});

test("blender_engine Python package exposes roblox_export, geometry_ops, and style_pipelines helpers", () => {
  const initPy = fs.readFileSync(path.join(ROOT, "studio/scripts/blender_engine/__init__.py"), "utf8");
  assert.match(initPy, /roblox_export/);

  const geomPy = fs.readFileSync(path.join(ROOT, "studio/scripts/blender_engine/geometry_ops.py"), "utf8");
  for (const fn of ["loft_body_panel", "add_panel_gap_seam", "create_modular_grid_kit"]) {
    assert.match(geomPy, new RegExp(`def ${fn}\\(`), `Missing geometry_ops.${fn}`);
  }

  const stylePy = fs.readFileSync(path.join(ROOT, "studio/scripts/blender_engine/style_pipelines.py"), "utf8");
  for (const rec of [
    "dither_npr",
    "car_paint_clearcoat",
    "automotive_glass",
    "headlight_optic",
    "tire_rubber",
    "brake_caliper_metal",
    "urban_concrete_ao",
    "facade_plaster_wear",
  ]) {
    assert.ok(stylePy.includes(rec), `Missing style_pipelines recipe/style: ${rec}`);
  }
  assert.ok(!/\.use_auto_smooth\s*=/.test(stylePy), "style_pipelines must not assign deprecated use_auto_smooth");

  const rxPy = fs.readFileSync(path.join(ROOT, "studio/scripts/blender_engine/roblox_export.py"), "utf8");
  assert.ok(!/\.use_auto_smooth\s*=/.test(rxPy), "roblox_export must not assign deprecated use_auto_smooth");
  for (const fn of [
    "auto_split_for_roblox",
    "generate_lod_chain",
    "validate_roblox_rig",
    "prepare_pbr_textures_for_roblox",
    "export_for_roblox",
  ]) {
    assert.match(rxPy, new RegExp(`def ${fn}\\(`), `Missing roblox_export.${fn}`);
  }
});
