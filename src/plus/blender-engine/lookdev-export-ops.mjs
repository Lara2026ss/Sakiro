/**
 * ZULVAKO BLENDER ENGINE v2 — Lookdev, Rig/Anim, Render, Audit & Roblox Export Ops
 */

import fs from "node:fs";
import path from "node:path";
import { blenderExport } from "../blender-pro.mjs";
import { safeDir, safeFile, runOp } from "./core-ops.mjs";

export async function engineMaterialBuild(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
mat = sp.build_material(
    str(PAYLOAD['mat_name']),
    style=str(PAYLOAD['style']),
    recipe=PAYLOAD.get('recipe'),
    base_color=PAYLOAD.get('base_color'),
    overrides=PAYLOAD.get('overrides') or {},
    projection=PAYLOAD.get('projection'),
)
targets = PAYLOAD.get('objects') or ([PAYLOAD['target']] if PAYLOAD.get('target') else [])
assigned = []
for nm in targets:
    obj = bpy.data.objects.get(str(nm))
    if obj and obj.type == 'MESH':
        sp.assign_material(obj, mat)
        assigned.append(obj.name)
go.smart_uv_unwrap([bpy.data.objects.get(n) for n in assigned])
chk = sm.save_checkpoint(PAYLOAD['ws'], PAYLOAD.get('stage') or 'lookdev')
_write_result({'ok': True, 'material': mat.name, 'style': PAYLOAD['style'], 'assigned_to': assigned, 'checkpoint': chk})`,
    {
      ws,
      model_path: args.model_path ? safeFile(args.model_path) : null,
      mat_name: String(args.name || "ZMat"),
      style: String(args.style || "photoreal"),
      recipe: args.recipe || null,
      base_color: args.base_color || null,
      overrides: args.overrides || {},
      target: args.target || null,
      objects: Array.isArray(args.objects) ? args.objects : null,
      projection: args.projection || null,
      stage: args.stage || "lookdev",
    },
    ctx,
    90_000
  );
}

export async function engineToonOutline(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
targets = PAYLOAD.get('objects') or [o.name for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith(('ZStudio_', 'Studio_'))]
outlined = []
for nm in targets:
    obj = bpy.data.objects.get(str(nm))
    if obj and obj.type == 'MESH':
        sp.add_inverted_hull_outline(obj, thickness=float(PAYLOAD['thickness']), color=PAYLOAD.get('color'))
        outlined.append(obj.name)
chk = sm.save_checkpoint(PAYLOAD['ws'], 'lookdev')
_write_result({'ok': True, 'outlined': outlined, 'checkpoint': chk})`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, objects: Array.isArray(args.objects) ? args.objects : null, thickness: Number(args.thickness ?? 0.004), color: args.color || null },
    ctx,
    60_000
  );
}

export async function engineLightingSetup(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
meshes = [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith(('ZStudio_', 'Studio_'))]
info = lr.setup_lighting(meshes, preset=str(PAYLOAD['preset']))
chk = sm.save_checkpoint(PAYLOAD['ws'], 'lookdev')
_write_result({'ok': True, 'lighting': info, 'checkpoint': chk})`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, preset: String(args.preset || "studio") },
    ctx,
    60_000
  );
}

export async function engineRigSetup(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
arm = rac.create_simple_armature(name=str(PAYLOAD['name']), height=float(PAYLOAD['height']), bones=PAYLOAD.get('bones'))
bound = False
if PAYLOAD.get('bind'):
    meshes = [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith(('ZStudio_', 'Studio_'))]
    bound = rac.bind_with_auto_weights(meshes, arm)
chk = sm.save_checkpoint(PAYLOAD['ws'], 'animated')
_write_result({'ok': True, 'armature': arm.name, 'bound': bound, 'checkpoint': chk})`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, name: String(args.name || "ZRig"), height: Number(args.height ?? 1.6), bones: args.bones || null, bind: Boolean(args.bind) },
    ctx,
    90_000
  );
}

export async function engineAnimateObject(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
obj = bpy.data.objects.get(str(PAYLOAD['name']))
if not obj:
    raise ValueError(f"Object not found: {PAYLOAD['name']}")
info = rac.animate_object_keyframes(obj, PAYLOAD.get('keyframes') or [])
chk = sm.save_checkpoint(PAYLOAD['ws'], 'animated')
_write_result({'ok': True, 'animation': info, 'checkpoint': chk})`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, name: String(args.name || ""), keyframes: Array.isArray(args.keyframes) ? args.keyframes : [] },
    ctx,
    60_000
  );
}

export async function engineAnimateCamera(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
meshes = [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith(('ZStudio_', 'Studio_'))]
cam = rac.animate_camera(meshes, mode=str(PAYLOAD['mode']), duration_sec=float(PAYLOAD['duration_sec']), fps=int(PAYLOAD['fps']), lens_mm=float(PAYLOAD['lens_mm']))
chk = sm.save_checkpoint(PAYLOAD['ws'], 'animated')
_write_result({'ok': True, 'camera': cam, 'checkpoint': chk})`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, mode: String(args.mode || "orbit"), duration_sec: Number(args.duration_sec ?? 5), fps: Number(args.fps ?? 24), lens_mm: Number(args.lens_mm ?? 32) },
    ctx,
    60_000
  );
}

export async function engineRenderInspection(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  const mode = String(args.mode || "shaded_2x2");
  const outPath = args.output_path ? safeFile(args.output_path) : path.join(ws, `inspect_${mode}.jpg`);
  const res = await runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
meshes = [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith(('ZStudio_', 'Studio_'))]
info = lr.render_inspection_sheet(meshes, PAYLOAD['out_path'], mode=PAYLOAD['mode'], tile_w=int(PAYLOAD['tile']), tile_h=int(PAYLOAD['tile']))
_write_result({'ok': True, **info})`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, out_path: outPath, mode, tile: Number(args.tile || 280) },
    ctx,
    120_000
  );
  if (res.ok && res.preview_path && fs.existsSync(res.preview_path) && res.bytes <= 380_000) {
    res._mcp_images = [{ data: fs.readFileSync(res.preview_path).toString("base64"), mimeType: "image/jpeg" }];
  }
  return res;
}

export async function engineAuditQuality(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
meta = sm.load_meta(PAYLOAD['ws'])
bp = sm.load_blueprint(PAYLOAD['ws']) or {}
style = PAYLOAD.get('style') or meta.get('style') or bp.get('style') or 'photoreal'
dims = PAYLOAD.get('target_dims_m') or meta.get('target_dims_m') or bp.get('target_dims_m')
res = qa.audit_scene(style=style, target_dims_m=dims, min_parts=int(PAYLOAD['min_parts']), target_score=int(PAYLOAD['target_score']), max_tris=PAYLOAD.get('max_tris'))
_write_result(res)`,
    {
      ws,
      model_path: args.model_path ? safeFile(args.model_path) : null,
      style: args.style || null,
      target_dims_m: args.target_dims_m || null,
      min_parts: Number(args.min_parts ?? 2),
      target_score: Number(args.target_score ?? 85),
      max_tris: args.max_tris ?? args.face_budget ?? null,
    },
    ctx,
    60_000
  );
}

export async function engineRenderFinal(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  const outPath = args.output_path ? safeFile(args.output_path) : path.join(ws, "final_render.png");
  const res = await runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
info = lr.render_final(PAYLOAD['out_path'], engine=PAYLOAD['engine'], samples=int(PAYLOAD['samples']), width=int(PAYLOAD['width']), height=int(PAYLOAD['height']))
chk = sm.save_checkpoint(PAYLOAD['ws'], 'final')
_write_result({'ok': True, **info, 'checkpoint': chk})`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, out_path: outPath, engine: String(args.engine || "CYCLES"), samples: Number(args.samples ?? 32), width: Number(args.width ?? 960), height: Number(args.height ?? 540) },
    ctx,
    180_000
  );
  if (res.ok && res.render_path && fs.existsSync(res.render_path) && res.bytes <= 380_000) {
    const mime = outPath.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
    res._mcp_images = [{ data: fs.readFileSync(res.render_path).toString("base64"), mimeType: mime }];
  }
  return res;
}

export async function engineExportAsset(args = {}, ctx = {}) {
  const modelPath = safeFile(args.model_path || path.join(safeDir(args.workspace_dir || args.workspace), "final.blend"));
  return blenderExport({ model_path: modelPath, format: args.format || "glb", output_path: args.output_path, decimate: args.decimate, roblox_scale: args.roblox_scale }, ctx);
}

export async function engineWorldHdriTune(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
info = lr.tune_world_hdri(rotation_deg=float(PAYLOAD['rotation_deg']), strength=PAYLOAD.get('strength'), temperature_tint=PAYLOAD.get('temperature_tint'))
chk = sm.save_checkpoint(PAYLOAD['ws'], PAYLOAD.get('stage') or 'lookdev')
_write_result({**info, 'checkpoint': chk})`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, rotation_deg: Number(args.rotation_deg ?? 0), strength: args.strength ?? null, temperature_tint: args.temperature_tint ?? null, stage: args.stage || "lookdev" },
    ctx,
    60_000
  );
}

export async function engineDiagnosticOrbitCapture(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  const outPath = args.output_path ? safeFile(args.output_path) : path.join(ws, "diag_orbit.jpg");
  const res = await runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
meshes = [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith(('ZStudio_', 'Studio_'))]
_write_result(lr.diagnostic_orbit_capture(meshes, PAYLOAD['out_path'], azimuth_deg=float(PAYLOAD['az']), elevation_deg=float(PAYLOAD['el']), distance=PAYLOAD.get('dist'), width=int(PAYLOAD['w']), height=int(PAYLOAD['h']), engine=PAYLOAD['engine'], samples=int(PAYLOAD['samples'])))`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, out_path: outPath, az: Number(args.azimuth_deg ?? 35), el: Number(args.elevation_deg ?? 25), dist: args.distance ?? null, w: Number(args.width ?? 512), h: Number(args.height ?? 512), engine: String(args.engine || "BLENDER_EEVEE"), samples: Number(args.samples ?? 8) },
    ctx,
    120_000
  );
  if (res.ok && res.capture_path && fs.existsSync(res.capture_path) && res.bytes <= 380_000) {
    res._mcp_images = [{ data: fs.readFileSync(res.capture_path).toString("base64"), mimeType: outPath.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg" }];
  }
  return res;
}

export async function engineExportRoundtripCheck(args = {}, ctx = {}) {
  const glbPath = safeFile(args.glb_path || args.output_path || path.join(safeDir(args.workspace_dir || args.workspace), "asset.glb"));
  return runOp(
    `sm.clear_scene()
_write_result(qa.export_roundtrip_check(PAYLOAD['glb_path'], expected_dims_m=PAYLOAD.get('dims'), max_tris=PAYLOAD.get('max_tris')))`,
    { glb_path: glbPath, dims: args.expected_dims_m || args.target_dims_m || null, max_tris: args.max_tris ?? args.face_budget ?? null },
    ctx,
    90_000
  );
}

export async function engineGenerateLods(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  const ratios = Array.isArray(args.ratios) && args.ratios.length ? args.ratios.map(Number) : [1.0, 0.45, 0.18];
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
targets = [bpy.data.objects.get(str(n)) for n in PAYLOAD['objects']] if PAYLOAD.get('objects') else [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith(('ZStudio_', 'Studio_'))]
res = rx.generate_lod_chain(targets, ratios=tuple(PAYLOAD['ratios']))
chk = sm.save_checkpoint(PAYLOAD['ws'], PAYLOAD.get('stage') or 'final')
_write_result({**res, 'checkpoint': chk})`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, objects: Array.isArray(args.objects) ? args.objects : null, ratios, stage: args.stage || "final" },
    ctx,
    120_000
  );
}

export async function engineAutoSplitRoblox(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
targets = [bpy.data.objects.get(str(n)) for n in PAYLOAD['objects']] if PAYLOAD.get('objects') else [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith(('ZStudio_', 'Studio_'))]
res = rx.auto_split_for_roblox(targets, max_tris_per_part=int(PAYLOAD['max_tris']))
chk = sm.save_checkpoint(PAYLOAD['ws'], PAYLOAD.get('stage') or 'final')
_write_result({**res, 'checkpoint': chk})`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, objects: Array.isArray(args.objects) ? args.objects : null, max_tris: Number(args.max_tris_per_part ?? 10000), stage: args.stage || "final" },
    ctx,
    120_000
  );
}

export async function engineValidateRobloxRig(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
arm = bpy.data.objects.get(str(PAYLOAD['name'])) if PAYLOAD.get('name') else next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)
_write_result(rx.validate_roblox_rig(arm, rig_type=str(PAYLOAD['rig_type'])))`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, name: args.name || args.armature || null, rig_type: String(args.rig_type || "R15") },
    ctx,
    60_000
  );
}

export async function engineExportForRoblox(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  const outDir = args.out_dir ? safeDir(args.out_dir) : path.join(ws, "roblox_export");
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
_write_result(rx.export_for_roblox(
    PAYLOAD['ws'],
    PAYLOAD['out_dir'],
    PAYLOAD['name'],
    fmt=str(PAYLOAD['fmt']),
    stud_scale=float(PAYLOAD['stud_scale']),
    max_tris_per_part=int(PAYLOAD['max_tris']),
    generate_lods=bool(PAYLOAD['gen_lods']),
    rig_type=PAYLOAD.get('rig_type'),
))`,
    {
      ws,
      model_path: args.model_path ? safeFile(args.model_path) : null,
      out_dir: outDir,
      name: String(args.name || "asset"),
      fmt: String(args.fmt || args.format || "glb"),
      stud_scale: Number(args.stud_scale ?? 0.28),
      max_tris: Number(args.max_tris_per_part ?? 10000),
      gen_lods: Boolean(args.generate_lods),
      rig_type: args.rig_type || null,
    },
    ctx,
    180_000
  );
}
