/**
 * ZULVAKO BLENDER ENGINE v2 — Composable Non-Preset Node.js Bridge (Barrel)
 * Re-exports modularized core, lookdev/export (incl. Roblox Studio pipeline), and reference ops.
 */

export {
  engineSessionInit,
  engineSetBlueprint,
  engineLoadReference,
  engineCheckpoint,
  engineRollback,
  engineMeshCreate,
  engineMeshEdit,
  engineModifierStack,
  engineAssemblyAlign,
  engineMeasureAssembly,
  engineAddLayerDetail,
  engineSceneDiff,
  engineInspectNodeGraph,
  engineParams,
} from "./blender-engine/core-ops.mjs";

export {
  engineMaterialBuild,
  engineToonOutline,
  engineLightingSetup,
  engineRigSetup,
  engineAnimateObject,
  engineAnimateCamera,
  engineRenderInspection,
  engineAuditQuality,
  engineRenderFinal,
  engineExportAsset,
  engineWorldHdriTune,
  engineDiagnosticOrbitCapture,
  engineExportRoundtripCheck,
  engineGenerateLods,
  engineAutoSplitRoblox,
  engineValidateRobloxRig,
  engineExportForRoblox,
} from "./blender-engine/lookdev-export-ops.mjs";

export {
  engineCalibrateCamera,
  engineAuditLikeness,
  engineMeasuredEdit,
} from "./blender-engine/reference-ops.mjs";
