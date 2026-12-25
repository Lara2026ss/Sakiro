/**
 * ZULVAKO BLENDER ENGINE v2 — Reference Camera Calibration & Likeness Verification Ops
 */

import fs from "node:fs";
import path from "node:path";
import { safeDir, safeFile, runOp } from "./core-ops.mjs";

export async function engineCalibrateCamera(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  const img = safeFile(args.image_path || args.reference_path || args.path);
  if (!fs.existsSync(img)) return { ok: false, code: "FILE_NOT_FOUND", error: `Reference image not found: ${img}` };
  return runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
_write_result(rm.calibrate_camera_from_reference(
    PAYLOAD['ws'], PAYLOAD['img'],
    crop=PAYLOAD.get('crop'), threshold=float(PAYLOAD['threshold']),
    azimuths=PAYLOAD.get('azimuths'), elevations=PAYLOAD.get('elevations'),
    ortho=bool(PAYLOAD['ortho']), names=PAYLOAD.get('names'),
))`,
    {
      ws,
      model_path: args.model_path ? safeFile(args.model_path) : null,
      img,
      crop: args.crop || null,
      threshold: Number(args.threshold ?? 0.16),
      azimuths: Array.isArray(args.azimuths) ? args.azimuths : null,
      elevations: Array.isArray(args.elevations) ? args.elevations : null,
      ortho: Boolean(args.ortho),
      names: Array.isArray(args.names) ? args.names : null,
    },
    ctx,
    180_000
  );
}

export async function engineAuditLikeness(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  const img = safeFile(args.image_path || args.reference_path || args.path);
  if (!fs.existsSync(img)) return { ok: false, code: "FILE_NOT_FOUND", error: `Reference image not found: ${img}` };
  const compPath = args.comparison_path ? safeFile(args.comparison_path) : path.join(ws, "likeness_compare.png");
  const res = await runOp(
    `sm.open_latest_or_file(PAYLOAD['ws'], PAYLOAD.get('model_path'))
_write_result(rm.audit_likeness(
    PAYLOAD['ws'], PAYLOAD['img'],
    crop=PAYLOAD.get('crop'), threshold=float(PAYLOAD['threshold']),
    azimuth_deg=PAYLOAD.get('az'), elevation_deg=PAYLOAD.get('el'),
    ortho=PAYLOAD.get('ortho'), target_score=float(PAYLOAD['target_score']),
    comparison_path=PAYLOAD['comp'], engine=PAYLOAD['engine'], names=PAYLOAD.get('names'),
))`,
    {
      ws,
      model_path: args.model_path ? safeFile(args.model_path) : null,
      img,
      crop: args.crop || null,
      threshold: Number(args.threshold ?? 0.16),
      az: args.azimuth_deg ?? null,
      el: args.elevation_deg ?? null,
      ortho: args.ortho ?? null,
      target_score: Number(args.target_score ?? 80),
      comp: compPath,
      engine: String(args.engine || "BLENDER_EEVEE"),
      names: Array.isArray(args.names) ? args.names : null,
    },
    ctx,
    120_000
  );
  if (res.ok && res.comparison_path && fs.existsSync(res.comparison_path)) {
    const data = fs.readFileSync(res.comparison_path);
    if (data.length <= 400_000) res._mcp_images = [{ data: data.toString("base64"), mimeType: "image/png" }];
  }
  return res;
}

export async function engineMeasuredEdit(args = {}, ctx = {}) {
  const ws = safeDir(args.workspace_dir || args.workspace);
  const img = safeFile(args.image_path || args.reference_path || args.path);
  if (!fs.existsSync(img)) return { ok: false, code: "FILE_NOT_FOUND", error: `Reference image not found: ${img}` };
  const res = await runOp(
    `_write_result(rm.apply_measured_edit(
    PAYLOAD['ws'], PAYLOAD['img'], PAYLOAD['edit_spec'],
    stage=PAYLOAD['stage'], min_improvement=float(PAYLOAD['min_imp']),
    crop=PAYLOAD.get('crop'), threshold=float(PAYLOAD['threshold']),
    azimuth_deg=PAYLOAD.get('az'), elevation_deg=PAYLOAD.get('el'),
    engine=PAYLOAD['engine'],
))`,
    {
      ws,
      img,
      edit_spec: args.edit || args.edit_spec || {},
      stage: String(args.stage || "secondary"),
      min_imp: Number(args.min_improvement ?? 0.0),
      crop: args.crop || null,
      threshold: Number(args.threshold ?? 0.16),
      az: args.azimuth_deg ?? null,
      el: args.elevation_deg ?? null,
      engine: String(args.engine || "BLENDER_EEVEE"),
    },
    ctx,
    180_000
  );
  if (res.ok && res.comparison_path && fs.existsSync(res.comparison_path)) {
    const data = fs.readFileSync(res.comparison_path);
    if (data.length <= 400_000) res._mcp_images = [{ data: data.toString("base64"), mimeType: "image/png" }];
  }
  return res;
}
