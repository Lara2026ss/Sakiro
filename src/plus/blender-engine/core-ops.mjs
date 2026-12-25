/**
 * ZULVAKO BLENDER ENGINE v2 — Core Session, Geometry, Alignment & Inspection Ops
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateSafePath } from "../../../host/src/security/guards.mjs";
import { runBlenderJsonJob } from "../blender-pro.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const SCRIPTS_DIR = path.join(REPO_ROOT, "studio", "scripts");

const PY_PREAMBLE = `
import os, sys, bpy
_SE_DIR = ${JSON.stringify(SCRIPTS_DIR)}
if _SE_DIR not in sys.path:
    sys.path.insert(0, _SE_DIR)
from blender_engine import (
    session_manager as sm,
    geometry_ops as go,
    style_pipelines as sp,
    rig_anim_camera as rac,
    lighting_render as lr,
    quality_auditor as qa,
    reference_matcher as rm,
    roblox_export as rx,
)
`;

export function safeDir(workspaceDir) {
  return validateSafePath(String(workspaceDir || ""));
}

export function safeFile(filePath) {
  return validateSafePath(String(filePath || ""));
}

export async function runOp(body, payload, ctx = {}, timeoutMs = 120_000) {
  return runBlenderJsonJob(`${PY_PREAMBLE}\n${body}`, payload, { timeoutMs, signal: ctx?.signal });
}

export async function engineSessionInit(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `res = sm.init_session(PAYLOAD['ws'], name=PAYLOAD['name'], style=PAYLOAD['style'], target_dims_m=PAYLOAD['dims'])
_write_result(res)`,
    { ws, name: String(args.name || "Asset"), style: String(args.style || "photoreal"), dims: args.target_dims_m || null },
    ctx,
    60_000
  );
}

export async function engineSetBlueprint(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `res = sm.set_blueprint(PAYLOAD['ws'], PAYLOAD['bp'])
_write_result(res)`,
    { ws, bp: args.blueprint || args },
    ctx,
    45_000
  );
}

export async function engineLoadReference(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  const img = safeFile(args.image_path || args.path);
  if (!fs.existsSync(img)) return { ok: false, code: "FILE_NOT_FOUND", error: `Reference image not found: ${img}` };
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
e = sm.load_reference_plane(PAYLOAD['img'], view=PAYLOAD['view'], target_dims_m=PAYLOAD['dims'])
chk = sm.save_checkpoint(PAYLOAD['ws'], 'reference')
_write_result({'ok': True, 'object': e.name, 'checkpoint': chk})`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, img, view: String(args.view || "front"), dims: args.target_dims_m || [1, 1, 1] },
    ctx,
    60_000
  );
}

export async function engineCheckpoint(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
res = sm.save_checkpoint(PAYLOAD['ws'], PAYLOAD['stage'])
_write_result(res)`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, stage: String(args.stage || "blockout_clay") },
    ctx,
    60_000
  );
}

export async function engineRollback(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `res = sm.rollback_checkpoint(PAYLOAD['ws'], PAYLOAD['stage'])
_write_result(res)`,
    { ws, stage: String(args.stage || "reference") },
    ctx,
    60_000
  );
}

export async function engineMeshCreate(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  const items = Array.isArray(args.objects) ? args.objects : [args];
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
created = []
for item in PAYLOAD['items']:
    o = go.create_mesh_primitive(
        str(item.get('name', 'Part')),
        kind=str(item.get('kind', 'box')),
        params=item.get('params') or item,
        location=item.get('location') or [0, 0, 0],
        rotation_deg=item.get('rotation_deg') or [0, 0, 0],
        collection=str(item.get('collection', 'Primary')),
    )
    created.append(o.name)
chk = sm.save_checkpoint(PAYLOAD['ws'], PAYLOAD.get('stage') or 'blockout_clay')
_write_result({'ok': True, 'created': created, 'checkpoint': chk})`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, items, stage: args.stage || "blockout_clay" },
    ctx,
    90_000
  );
}

export async function engineMeshEdit(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
obj = bpy.data.objects.get(PAYLOAD['name'])
if not obj:
    raise ValueError(f"Object not found: {PAYLOAD['name']}")
go.apply_mesh_edit(obj, PAYLOAD['op'], PAYLOAD.get('params') or {})
chk = sm.save_checkpoint(PAYLOAD['ws'], PAYLOAD.get('stage') or 'secondary')
_write_result({'ok': True, 'object': obj.name, 'op': PAYLOAD['op'], 'verts': len(obj.data.vertices), 'checkpoint': chk})`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, name: String(args.name || args.object || ""), op: String(args.op || "subdivide"), params: args.params || {}, stage: args.stage || "secondary" },
    ctx,
    90_000
  );
}

export async function engineModifierStack(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
targets = PAYLOAD.get('objects') or ([PAYLOAD['name']] if PAYLOAD.get('name') else [o.name for o in bpy.data.objects if o.type == 'MESH'])
applied = []
for nm in targets:
    obj = bpy.data.objects.get(str(nm))
    if not obj or obj.type != 'MESH':
        continue
    go.configure_modifier(obj, PAYLOAD['type'], PAYLOAD.get('config') or {}, apply_now=bool(PAYLOAD.get('apply', False)))
    applied.append(obj.name)
chk = sm.save_checkpoint(PAYLOAD['ws'], PAYLOAD.get('stage') or 'tertiary_polish')
_write_result({'ok': True, 'modifier': PAYLOAD['type'], 'applied_to': applied, 'checkpoint': chk})`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, name: args.name || args.object || null, objects: args.objects || null, type: String(args.type || "BEVEL"), config: args.config || {}, apply: Boolean(args.apply), stage: args.stage || "tertiary_polish" },
    ctx,
    90_000
  );
}

export async function engineAssemblyAlign(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
mode = str(PAYLOAD.get('mode', 'ground_z'))
if PAYLOAD.get('name'):
    obj = bpy.data.objects.get(str(PAYLOAD['name']))
    tgt = bpy.data.objects.get(str(PAYLOAD.get('target') or '')) if PAYLOAD.get('target') else None
    dz = go.align_object(obj, target_obj=tgt, mode=mode, target_z=float(PAYLOAD.get('target_z', 0.0)))
    objs = [obj.name] if obj else []
else:
    meshes = [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith(('ZStudio_', 'Studio_'))]
    dz = go.ground_objects_to_z(meshes, float(PAYLOAD.get('target_z', 0.0)))
    objs = [o.name for o in meshes]
chk = sm.save_checkpoint(PAYLOAD['ws'], PAYLOAD.get('stage') or 'tertiary_polish')
_write_result({'ok': True, 'mode': mode, 'dz': round(float(dz), 5), 'objects': objs, 'checkpoint': chk})`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, name: args.name || null, target: args.target || null, mode: String(args.mode || "ground_z"), target_z: Number(args.target_z ?? 0.0), stage: args.stage || "tertiary_polish" },
    ctx,
    60_000
  );
}

export async function engineMeasureAssembly(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
pairs = PAYLOAD.get('pairs') or []
gaps = []
for pr in pairs:
    pa = bpy.data.objects.get(str(pr.get('parent', '')))
    ch = bpy.data.objects.get(str(pr.get('child', '')))
    if pa and ch:
        gaps.append({'parent': pa.name, 'child': ch.name, 'gap_mm': go.measure_gap_mm(pa, ch)})
meshes = [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith(('ZStudio_', 'Studio_'))]
mn, mx = go.world_bbox(meshes)
dims = [round(mx.x - mn.x, 4), round(mx.y - mn.y, 4), round(mx.z - mn.z, 4)]
_write_result({'ok': True, 'dimensions_m': dims, 'min_z': round(mn.z, 4), 'gaps': gaps})`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, pairs: Array.isArray(args.pairs) ? args.pairs : [] },
    ctx,
    60_000
  );
}

export async function engineAddLayerDetail(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  const items = Array.isArray(args.items) ? args.items : [args];
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
added = []
for item in PAYLOAD['items']:
    o = go.create_mesh_primitive(
        str(item.get('name', 'Detail')),
        kind=str(item.get('kind', 'box')),
        params=item.get('params') or item,
        location=item.get('location') or [0, 0, 0],
        rotation_deg=item.get('rotation_deg') or [0, 0, 0],
        collection=str(item.get('collection', 'Tertiary')),
    )
    added.append(o.name)
chk = sm.save_checkpoint(PAYLOAD['ws'], PAYLOAD.get('stage') or 'tertiary_polish')
_write_result({'ok': True, 'added': added, 'checkpoint': chk})`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, items, stage: args.stage || "tertiary_polish" },
    ctx,
    90_000
  );
}

export async function engineSceneDiff(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
_write_result(sm.scene_diff(PAYLOAD['ws'], baseline=PAYLOAD.get('baseline'), save_snapshot=bool(PAYLOAD.get('save_snapshot', True))))`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, baseline: args.baseline || null, save_snapshot: args.save_snapshot !== false },
    ctx,
    60_000
  );
}

export async function engineInspectNodeGraph(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
_write_result(sm.inspect_node_graph(PAYLOAD['target'], kind=PAYLOAD['kind'], max_nodes=int(PAYLOAD['max_nodes'])))`,
    { ws, model_path: args.model_path ? safeFile(args.model_path) : null, target: String(args.target || args.name || ""), kind: String(args.kind || "material"), max_nodes: Number(args.max_nodes ?? 80) },
    ctx,
    60_000
  );
}

export async function engineParams(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  const op = String(args.op || (args.updates || args.params ? "set" : "get")).toLowerCase();
  if (op === "set") {
    return runOp(
      `_write_result(sm.set_params(PAYLOAD['ws'], PAYLOAD['updates']))`,
      { ws, updates: args.updates || args.params || {} },
      ctx,
      45_000
    );
  }
  return runOp(
    `_write_result({'ok': True, 'params': sm.load_params(PAYLOAD['ws'])})`,
    { ws },
    ctx,
    45_000
  );
}
