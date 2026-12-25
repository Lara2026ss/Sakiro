"""
Measured reference-matching, camera calibration, per-zone likeness audit,
and auto-rollback incremental editing loop for Blender 5.x (Sakiro).

Closes the gap between topology-only audit_quality and true visual fidelity:
- Calibrates camera azimuth/elevation against a reference image using fast Workbench silhouettes.
- Scores Silhouette IoU (45%), Aspect Ratio (15%), Overlap Color Match (25%), and 4-Band Zone Profile (15%).
- Auto-accepts incremental edits only when likeness improves; auto-rolls back on regressions.
"""

import json
import math
import os
import shutil
import bpy
import numpy as np
from mathutils import Euler, Vector

from .geometry_ops import apply_mesh_edit, configure_modifier, world_bbox
from .session_manager import open_latest_or_file, save_checkpoint
from .style_pipelines import update_material

CALIBRATION_FILE = "camera_calibration.json"
HISTORY_FILE = "likeness_history.json"


def _calibration_path(workspace_dir):
    return os.path.join(workspace_dir, CALIBRATION_FILE)


def _history_path(workspace_dir):
    return os.path.join(workspace_dir, HISTORY_FILE)


def load_calibration(workspace_dir):
    if not workspace_dir:
        return None
    cp = _calibration_path(workspace_dir)
    if os.path.exists(cp):
        with open(cp, "r", encoding="utf-8") as f:
            return json.load(f)
    return None


def _append_history(workspace_dir, entry):
    if not workspace_dir:
        return
    os.makedirs(workspace_dir, exist_ok=True)
    hp = _history_path(workspace_dir)
    hist = []
    if os.path.exists(hp):
        try:
            with open(hp, "r", encoding="utf-8") as f:
                hist = json.load(f)
        except Exception:
            hist = []
    if not isinstance(hist, list):
        hist = []
    hist.append(entry)
    with open(hp, "w", encoding="utf-8") as f:
        json.dump(hist[-100:], f, indent=2)


def _normalize_mask_rgb(rgb, mask, n=192):
    yy, xx = np.where(mask)
    if len(xx) == 0:
        raise ValueError("Silhouette mask is empty; check crop/threshold or ensure subject is visible.")
    x0, x1 = int(xx.min()), int(xx.max())
    y0, y1 = int(yy.min()), int(yy.max())
    xs = np.linspace(x0, x1, n).astype(int)
    ys = np.linspace(y0, y1, n).astype(int)
    ar = float(x1 - x0 + 1) / float(max(1, y1 - y0 + 1))
    return rgb[ys[:, None], xs[None, :], :3].copy(), mask[ys[:, None], xs[None, :]].copy(), ar


def load_ref_mask_and_rgb(image_path, crop=None, threshold=0.16, max_dim=256):
    if not image_path or not os.path.exists(str(image_path)):
        raise FileNotFoundError(f"Reference image not found: {image_path}")
    img = bpy.data.images.load(os.path.abspath(str(image_path)), check_existing=False)
    try:
        w, h = map(int, img.size)
        if min(w, h) < 2:
            raise ValueError("Reference image is too small.")
        pixels = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(pixels)
        pixels = pixels.reshape(h, w, 4)
    finally:
        bpy.data.images.remove(img)

    if crop is None:
        l, t, r, b = 0, 0, w, h
    else:
        l, t, r, b = map(int, crop)
        if not (0 <= l < r <= w and 0 <= t < b <= h and r - l >= 2 and b - t >= 2):
            raise ValueError("crop [left, top, right, bottom] is out of image bounds.")

    region = pixels[h - b : h - t, l:r]
    rh, rw = region.shape[:2]
    factor = min(1.0, float(max_dim) / float(max(rh, rw)))
    xs = np.linspace(0, rw - 1, max(2, round(rw * factor))).astype(int)
    ys = np.linspace(0, rh - 1, max(2, round(rh * factor))).astype(int)
    grid = region[ys[:, None], xs[None, :]].copy()

    alpha = grid[:, :, 3]
    if alpha.min() < 0.95:
        mask = alpha > 0.25
        method = "alpha"
    else:
        border = np.concatenate((grid[0, :, :3], grid[-1, :, :3], grid[:, 0, :3], grid[:, -1, :3]))
        bg_med = np.median(border, axis=0)
        bg_sat = float(np.max(bg_med) - np.min(bg_med))
        dist = np.linalg.norm(grid[:, :, :3] - bg_med, axis=2)
        sat = np.max(grid[:, :, :3], axis=2) - np.min(grid[:, :, :3], axis=2)
        lum = grid[:, :, :3].mean(axis=2)
        bg_lum = float(bg_med.mean())
        # Reject neutral-grey shadows & tile grout lines when background itself is neutral grey:
        # keep pixels that are chromatic OR clearly brighter than the grey background OR strongly distant in RGB.
        if bg_sat < 0.12:
            raw_mask = (sat > 0.13) | (lum > bg_lum + 0.14) | ((dist > float(threshold) * 1.65) & (lum > bg_lum - 0.12))
        else:
            raw_mask = dist > float(threshold)

        # Keep largest connected component anchored near the center to strip isolated floor tiles / cast shadows!
        gh, gw = raw_mask.shape
        visited = np.zeros_like(raw_mask, dtype=bool)
        best_comp = None
        best_score = -1.0
        cy0, cx0 = gh * 0.5, gw * 0.5
        for sy in range(gh):
            for sx in range(gw):
                if not raw_mask[sy, sx] or visited[sy, sx]:
                    continue
                stack = [(sy, sx)]
                visited[sy, sx] = True
                comp = []
                while stack:
                    py, px = stack.pop()
                    comp.append((py, px))
                    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        ny, nx_ = py + dy, px + dx
                        if 0 <= ny < gh and 0 <= nx_ < gw and raw_mask[ny, nx_] and not visited[ny, nx_]:
                            visited[ny, nx_] = True
                            stack.append((ny, nx_))
                if len(comp) < 12:
                    continue
                ys_c = [p[0] for p in comp]
                xs_c = [p[1] for p in comp]
                d_center = math.hypot((sum(ys_c) / len(comp) - cy0) / gh, (sum(xs_c) / len(comp) - cx0) / gw)
                c_score = len(comp) / (1.0 + 3.0 * d_center)
                if c_score > best_score:
                    best_score = c_score
                    best_comp = comp
        if best_comp is not None:
            mask = np.zeros_like(raw_mask, dtype=bool)
            for py, px in best_comp:
                mask[py, px] = True
            method = "center_component"
        else:
            mask = dist > float(threshold)
            method = "border_color"

    frac = float(mask.mean())
    if not 0.005 < frac < 0.995:
        raise ValueError(
            f"Could not isolate subject (foreground={frac:.3f}). Provide transparent PNG, crop tightly, or adjust threshold."
        )
    rgb_n, mask_n, ar = _normalize_mask_rgb(grid, mask, n=192)
    return rgb_n, mask_n, ar, method


def _subject_meshes(names=None):
    return [
        o for o in bpy.data.objects
        if o.type in ("MESH", "CURVE")
        and (
            (o.name in names) if names
            else (
                not o.name.startswith(("ZStudio_", "Studio_", "Studio floor"))
                and not any(c.name in ("Reference", "Clay_Blockout", "Studio_Lighting") for c in o.users_collection)
            )
        )
    ]


def render_subject_view(
    out_path,
    azimuth_deg=0.0,
    elevation_deg=0.0,
    distance=None,
    lens_mm=50.0,
    ortho=False,
    resolution=256,
    engine="BLENDER_WORKBENCH",
    names=None,
):
    objs = _subject_meshes(names)
    if not objs:
        raise ValueError("No subject meshes found in scene.")

    scene = bpy.context.scene
    mn, mx = world_bbox(objs, evaluated=True)
    center = (mn + mx) * 0.5
    span = max(0.2, (mx - mn).length)
    dist = float(distance) if distance is not None else span * 1.85

    az = math.radians(float(azimuth_deg))
    el = math.radians(float(elevation_deg))
    # Azimuth 0 = front (-Y looking +Y); negative azimuth moves camera to viewer's left (-X)
    offset = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))) * dist

    saved_hide = {}
    for o in scene.objects:
        if o not in objs:
            saved_hide[o] = o.hide_render
            o.hide_render = True

    cam_d = bpy.data.cameras.new("ZRefMatchCamData")
    cam_d.lens = float(lens_mm)
    if ortho:
        cam_d.type = "ORTHO"
        cam_d.ortho_scale = span * 1.15
    cam = bpy.data.objects.new("ZRefMatchCam", cam_d)
    scene.collection.objects.link(cam)
    prev_cam = scene.camera
    prev_eng = scene.render.engine
    prev_trans = scene.render.film_transparent
    prev_rx, prev_ry = scene.render.resolution_x, scene.render.resolution_y
    prev_fmt = scene.render.image_settings.file_format

    try:
        cam.location = center + offset
        d = center - cam.location
        if d.length > 1e-6:
            cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        scene.camera = cam
        scene.render.engine = "BLENDER_WORKBENCH" if str(engine).upper() == "BLENDER_WORKBENCH" else "BLENDER_EEVEE"
        if scene.render.engine == "BLENDER_WORKBENCH":
            scene.display.shading.light = "STUDIO"
            scene.display.shading.color_type = "MATERIAL"
        scene.render.film_transparent = True
        scene.render.resolution_x = int(resolution)
        scene.render.resolution_y = int(resolution)
        scene.render.resolution_percentage = 100
        scene.render.image_settings.file_format = "PNG"
        os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)

        img = bpy.data.images.load(out_path, check_existing=False)
        try:
            rgba = np.empty(int(resolution) * int(resolution) * 4, dtype=np.float32)
            img.pixels.foreach_get(rgba)
            rgba = rgba.reshape(int(resolution), int(resolution), 4)
        finally:
            bpy.data.images.remove(img)
        return _normalize_mask_rgb(rgba, rgba[:, :, 3] > 0.5, n=192)
    finally:
        for o, h_val in saved_hide.items():
            if o.name in bpy.data.objects:
                o.hide_render = h_val
        scene.camera = prev_cam
        scene.render.engine = prev_eng
        scene.render.film_transparent = prev_trans
        scene.render.resolution_x, scene.render.resolution_y = prev_rx, prev_ry
        scene.render.image_settings.file_format = prev_fmt
        if cam.name in bpy.data.objects:
            bpy.data.objects.remove(cam, do_unlink=True)
        if cam_d.name in bpy.data.cameras:
            bpy.data.cameras.remove(cam_d, do_unlink=True)


def compute_likeness_metrics(ref_rgb, ref_mask, ren_rgb, ren_mask, ref_aspect, ren_aspect):
    inter = int((ref_mask & ren_mask).sum())
    union = int((ref_mask | ren_mask).sum())
    iou = float(inter) / float(max(1, union))

    ar_err = abs(ren_aspect / max(1e-5, ref_aspect) - 1.0)
    ar_score = max(0.0, 1.0 - min(1.0, ar_err))

    overlap = ref_mask & ren_mask
    if overlap.any():
        color_mae = float(np.abs(ref_rgb[overlap] - ren_rgb[overlap]).mean())
    else:
        color_mae = 1.0
    color_score = max(0.0, 1.0 - color_mae * 1.4)

    # 4 vertical bands from bottom (row 0 in Blender image) to top (row 191)
    band_defs = [
        ("base_shoes", 0, 48),
        ("lower_legs", 48, 96),
        ("torso_arms", 96, 144),
        ("head_top", 144, 192),
    ]
    zone_scores = {}
    band_means = []
    for name, r0, r1 in band_defs:
        rm = ref_mask[r0:r1, :]
        mm = ren_mask[r0:r1, :]
        b_inter = int((rm & mm).sum())
        b_union = int((rm | mm).sum())
        b_iou = float(b_inter) / float(max(1, b_union))
        b_ov = rm & mm
        b_col = max(0.0, 1.0 - float(np.abs(ref_rgb[r0:r1, :][b_ov] - ren_rgb[r0:r1, :][b_ov]).mean()) * 1.4) if b_ov.any() else 0.0
        b_total = round((0.65 * b_iou + 0.35 * b_col) * 100.0, 2)
        zone_scores[name] = {
            "score": b_total,
            "iou": round(b_iou, 4),
            "color_match": round(b_col, 4),
        }
        band_means.append(b_total / 100.0)

    zone_avg = sum(band_means) / float(len(band_means))
    composite = round((0.45 * iou + 0.15 * ar_score + 0.25 * color_score + 0.15 * zone_avg) * 100.0, 2)
    worst_zone = min(zone_scores.items(), key=lambda kv: kv[1]["score"])[0]

    small_a = ref_mask[np.linspace(0, 191, 20).astype(int)[:, None], np.linspace(0, 191, 28).astype(int)[None, :]]
    small_b = ren_mask[np.linspace(0, 191, 20).astype(int)[:, None], np.linspace(0, 191, 28).astype(int)[None, :]]
    ascii_diff = [
        "".join("#" if aa and bb else "-" if aa else "+" if bb else " " for aa, bb in zip(ra, rb))
        for ra, rb in zip(small_a[::-1], small_b[::-1])
    ]

    return {
        "score": composite,
        "silhouette_iou": round(iou, 4),
        "aspect_ref": round(ref_aspect, 4),
        "aspect_model": round(ren_aspect, 4),
        "aspect_error": round(ar_err, 4),
        "color_match": round(color_score, 4),
        "zone_scores": zone_scores,
        "worst_zone": worst_zone,
        "ascii_diff": ascii_diff,
        "ascii_legend": "# match, - missing in model, + extra in model",
    }


def _save_comparison_panel(ref_rgb, ref_mask, ren_rgb, ren_mask, out_path):
    overlay = np.zeros((192, 192, 3), dtype=np.float32)
    overlay[ref_mask & ~ren_mask] = (0.95, 0.14, 0.10)  # missing in model (red)
    overlay[ren_mask & ~ref_mask] = (0.05, 0.78, 0.96)  # extra in model (cyan)
    overlay[ref_mask & ren_mask] = (0.86, 0.86, 0.86)   # match (light grey)
    panel = np.concatenate((ref_rgb, ren_rgb, overlay), axis=1)
    pixels = np.ones((192, 576, 4), dtype=np.float32)
    pixels[:, :, :3] = np.clip(panel, 0.0, 1.0)
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    out = bpy.data.images.new("ZLikenessPanel", width=576, height=192, alpha=True)
    try:
        out.pixels.foreach_set(pixels.ravel())
        out.filepath_raw = out_path
        out.file_format = "PNG"
        out.save()
    finally:
        bpy.data.images.remove(out)
    return out_path


def calibrate_camera_from_reference(
    workspace_dir,
    image_path,
    crop=None,
    threshold=0.16,
    azimuths=None,
    elevations=None,
    ortho=False,
    names=None,
):
    ref_rgb, ref_mask, ref_ar, method = load_ref_mask_and_rgb(image_path, crop=crop, threshold=threshold)
    az_list = list(azimuths) if azimuths else [-24, -16, -8, 0, 8, 16, 24]
    el_list = list(elevations) if elevations else [0, 10, 18]
    tmp_png = os.path.join(workspace_dir or os.path.dirname(os.path.abspath(image_path)), "_cal_tmp.png")
    candidates = []
    try:
        for az in az_list:
            for el in el_list:
                ren_rgb, ren_mask, ren_ar = render_subject_view(
                    tmp_png, azimuth_deg=az, elevation_deg=el, ortho=ortho,
                    resolution=192, engine="BLENDER_WORKBENCH", names=names,
                )
                m = compute_likeness_metrics(ref_rgb, ref_mask, ren_rgb, ren_mask, ref_ar, ren_ar)
                candidates.append({
                    "azimuth_deg": float(az),
                    "elevation_deg": float(el),
                    "score": m["score"],
                    "silhouette_iou": m["silhouette_iou"],
                    "aspect_error": m["aspect_error"],
                })
    finally:
        if os.path.exists(tmp_png):
            try:
                os.remove(tmp_png)
            except Exception:
                pass

    candidates.sort(key=lambda c: (c["silhouette_iou"], -c["aspect_error"]), reverse=True)
    best = candidates[0]
    cal = {
        "ok": True,
        "image_path": str(image_path),
        "mask_method": method,
        "azimuth_deg": best["azimuth_deg"],
        "elevation_deg": best["elevation_deg"],
        "ortho": bool(ortho),
        "best_iou": best["silhouette_iou"],
        "best_score": best["score"],
        "aspect_error": best["aspect_error"],
        "top_candidates": candidates[:5],
    }
    if workspace_dir:
        os.makedirs(workspace_dir, exist_ok=True)
        with open(_calibration_path(workspace_dir), "w", encoding="utf-8") as f:
            json.dump(cal, f, indent=2)
    return cal


def audit_likeness(
    workspace_dir,
    image_path,
    crop=None,
    threshold=0.16,
    azimuth_deg=None,
    elevation_deg=None,
    ortho=None,
    target_score=80.0,
    comparison_path=None,
    engine="BLENDER_EEVEE",
    names=None,
    record_history=True,
):
    cal = load_calibration(workspace_dir) or {}
    az = float(azimuth_deg) if azimuth_deg is not None else float(cal.get("azimuth_deg", 0.0))
    el = float(elevation_deg) if elevation_deg is not None else float(cal.get("elevation_deg", 0.0))
    use_ortho = bool(ortho) if ortho is not None else bool(cal.get("ortho", False))

    ref_rgb, ref_mask, ref_ar, method = load_ref_mask_and_rgb(image_path, crop=crop, threshold=threshold)
    tmp_png = os.path.join(workspace_dir, "_likeness_render.png")
    try:
        ren_rgb, ren_mask, ren_ar = render_subject_view(
            tmp_png, azimuth_deg=az, elevation_deg=el, ortho=use_ortho,
            resolution=256, engine=engine, names=names,
        )
    finally:
        if os.path.exists(tmp_png):
            try:
                os.remove(tmp_png)
            except Exception:
                pass

    metrics = compute_likeness_metrics(ref_rgb, ref_mask, ren_rgb, ren_mask, ref_ar, ren_ar)
    panel_out = comparison_path or os.path.join(workspace_dir, "likeness_compare.png")
    _save_comparison_panel(ref_rgb, ref_mask, ren_rgb, ren_mask, panel_out)

    result = {
        "ok": True,
        "passed": metrics["score"] >= float(target_score),
        "target_score": float(target_score),
        "camera": {"azimuth_deg": az, "elevation_deg": el, "ortho": use_ortho},
        "mask_method": method,
        "comparison_path": panel_out,
        **metrics,
    }
    if record_history:
        _append_history(workspace_dir, {
            "kind": "audit_likeness",
            "score": result["score"],
            "silhouette_iou": result["silhouette_iou"],
            "color_match": result["color_match"],
            "worst_zone": result["worst_zone"],
        })
    return result


def apply_measured_edit(
    workspace_dir,
    image_path,
    edit_spec,
    stage="secondary",
    min_improvement=0.0,
    crop=None,
    threshold=0.16,
    azimuth_deg=None,
    elevation_deg=None,
    engine="BLENDER_EEVEE",
):
    """
    Incremental edit with automatic likeness gate:
    1) Measure baseline likeness on the current .blend.
    2) Backup current .blend.
    3) Apply ONE targeted edit (mesh_edit / modifier_stack / update_material / object_transform).
    4) Re-measure likeness at the exact same camera.
    5) Keep & checkpoint if score >= before + min_improvement; otherwise rollback automatically!
    """
    active_blend = open_latest_or_file(workspace_dir)
    if not active_blend or not os.path.exists(active_blend):
        return {"ok": False, "code": "NO_BLEND", "error": f"No .blend checkpoint found in {workspace_dir}"}

    before = audit_likeness(
        workspace_dir, image_path, crop=crop, threshold=threshold,
        azimuth_deg=azimuth_deg, elevation_deg=elevation_deg, engine=engine, record_history=False,
    )
    backup_path = os.path.join(workspace_dir, "_pre_measured_edit.blend")
    shutil.copy2(active_blend, backup_path)

    spec = dict(edit_spec or {})
    kind = str(spec.get("kind") or "").lower()
    edit_info = {}
    try:
        if kind == "update_material":
            edit_info = update_material(spec.get("material") or spec.get("name"), spec.get("updates") or {})
            if not edit_info.get("ok"):
                raise ValueError(edit_info.get("error", "update_material failed"))
        elif kind == "mesh_edit":
            obj = bpy.data.objects.get(str(spec.get("object") or spec.get("name") or ""))
            if not obj:
                raise ValueError(f"Object not found: {spec.get('object') or spec.get('name')}")
            apply_mesh_edit(obj, spec.get("op"), spec.get("params") or {})
            edit_info = {"ok": True, "object": obj.name, "op": spec.get("op")}
        elif kind == "modifier_stack":
            obj = bpy.data.objects.get(str(spec.get("object") or spec.get("name") or ""))
            if not obj:
                raise ValueError(f"Object not found: {spec.get('object') or spec.get('name')}")
            configure_modifier(obj, spec.get("type"), spec.get("config") or {}, apply_now=bool(spec.get("apply", False)))
            edit_info = {"ok": True, "object": obj.name, "type": spec.get("type")}
        elif kind == "object_transform":
            obj = bpy.data.objects.get(str(spec.get("object") or spec.get("name") or ""))
            if not obj:
                raise ValueError(f"Object not found: {spec.get('object') or spec.get('name')}")
            if spec.get("location") is not None:
                obj.location = Vector(spec["location"])
            if spec.get("rotation_deg") is not None:
                obj.rotation_euler = Euler([math.radians(a) for a in spec["rotation_deg"]], "XYZ")
            if spec.get("scale") is not None:
                obj.scale = Vector(spec["scale"])
            bpy.context.view_layer.update()
            edit_info = {"ok": True, "object": obj.name}
        else:
            raise ValueError(f"Unsupported measured_edit kind: {kind}")

        after = audit_likeness(
            workspace_dir, image_path, crop=crop, threshold=threshold,
            azimuth_deg=azimuth_deg, elevation_deg=elevation_deg, engine=engine, record_history=False,
        )
        delta = round(after["score"] - before["score"], 2)
        accepted = delta >= float(min_improvement)

        if accepted:
            chk = save_checkpoint(workspace_dir, stage)
            _append_history(workspace_dir, {
                "kind": f"measured_edit:{kind}",
                "accepted": True,
                "score_before": before["score"],
                "score_after": after["score"],
                "delta": delta,
                "worst_zone": after["worst_zone"],
            })
            return {
                "ok": True,
                "accepted": True,
                "rolled_back": False,
                "score_before": before["score"],
                "score_after": after["score"],
                "delta": delta,
                "worst_zone": after["worst_zone"],
                "edit": edit_info,
                "checkpoint": chk,
                "comparison_path": after["comparison_path"],
            }

        # Regression -> automatic rollback!
        bpy.ops.wm.open_mainfile(filepath=backup_path)
        _append_history(workspace_dir, {
            "kind": f"measured_edit:{kind}",
            "accepted": False,
            "rolled_back": True,
            "score_before": before["score"],
            "score_after": after["score"],
            "delta": delta,
        })
        return {
            "ok": True,
            "accepted": False,
            "rolled_back": True,
            "score_before": before["score"],
            "score_after": after["score"],
            "delta": delta,
            "edit": edit_info,
            "comparison_path": after["comparison_path"],
        }
    finally:
        if os.path.exists(backup_path):
            try:
                os.remove(backup_path)
            except Exception:
                pass
