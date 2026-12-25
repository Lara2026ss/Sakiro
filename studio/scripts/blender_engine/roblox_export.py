"""
Professional Roblox Studio export pipeline for Blender 5.x.
Handles tri-limit auto-splitting, LOD chains (DECIMATE + WEIGHTED_NORMAL),
R15/R6 rig validation, UV/PBR SurfaceAppearance manifest prep, and
GLB/FBX export with metric-to-studs calibration + roundtrip verification.
"""

import json
import os
import bpy
import bmesh
from mathutils import Vector

from .geometry_ops import ensure_smooth_shading, ground_objects_to_z, smart_uv_unwrap, world_bbox
from .quality_auditor import export_roundtrip_check
from .session_manager import move_to_collection

R15_BONES = (
    "HumanoidRootPart",
    "LowerTorso",
    "UpperTorso",
    "Head",
    "LeftUpperArm",
    "LeftLowerArm",
    "LeftHand",
    "RightUpperArm",
    "RightLowerArm",
    "RightHand",
    "LeftUpperLeg",
    "LeftLowerLeg",
    "LeftFoot",
    "RightUpperLeg",
    "RightLowerLeg",
    "RightFoot",
)

R6_BONES = (
    "HumanoidRootPart",
    "Torso",
    "Head",
    "Left Arm",
    "Right Arm",
    "Left Leg",
    "Right Leg",
)


def _count_tris(obj):
    if not obj or obj.type != "MESH" or not obj.data:
        return 0
    return sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)


def _spatial_bisect_split(obj, max_tris_per_part):
    """Split a single high-poly mesh spatially along its longest axis while preserving UVs and normals."""
    if _count_tris(obj) <= max_tris_per_part or len(obj.data.polygons) < 4:
        return [obj]

    queue = [obj]
    finished = []
    guard = 0
    while queue and guard < 64:
        guard += 1
        curr = queue.pop(0)
        if _count_tris(curr) <= max_tris_per_part or len(curr.data.polygons) < 4:
            finished.append(curr)
            continue

        mn, mx = world_bbox([curr])
        spans = [mx.x - mn.x, mx.y - mn.y, mx.z - mn.z]
        axis_idx = spans.index(max(spans))
        mid = (getattr(mn, "xyz"[axis_idx]) + getattr(mx, "xyz"[axis_idx])) * 0.5

        bm = bmesh.new()
        bm.from_mesh(curr.data)
        bm.faces.ensure_lookup_table()
        centers = []
        mw = curr.matrix_world
        high_faces = []
        for f in bm.faces:
            c = mw @ f.calc_center_median()
            val = c[axis_idx]
            centers.append(val)
            if val >= mid:
                high_faces.append(f)

        # Fallback to exact median if geometric midpoint leaves one side empty
        if len(high_faces) == 0 or len(high_faces) == len(bm.faces):
            sorted_vals = sorted(centers)
            med = sorted_vals[len(sorted_vals) // 2]
            high_faces = [f for f, v in zip(bm.faces, centers) if v >= med]
            if len(high_faces) == 0 or len(high_faces) == len(bm.faces):
                high_faces = list(bm.faces)[len(bm.faces) // 2 :]

        for f in bm.faces:
            f.select = False
        for f in high_faces:
            f.select = True
        bm.to_mesh(curr.data)
        bm.free()
        curr.data.update()

        bpy.ops.object.select_all(action="DESELECT")
        curr.select_set(True)
        bpy.context.view_layer.objects.active = curr
        before = set(bpy.data.objects)
        try:
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.separate(type="SELECTED")
        finally:
            bpy.ops.object.mode_set(mode="OBJECT")
        created = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
        if not created:
            finished.append(curr)
        else:
            ensure_smooth_shading(curr)
            queue.append(curr)
            for c_obj in created:
                ensure_smooth_shading(c_obj)
                queue.append(c_obj)

    finished.extend(queue)
    return finished


def auto_split_for_roblox(objs, max_tris_per_part=10000):
    """
    Split high-poly meshes by material, loose parts, then spatial median bisection
    so every exported MeshPart stays <= max_tris_per_part (Roblox hard cap 20k, recommended 10k).
    """
    limit = max(100, int(max_tris_per_part))
    valid = [o for o in (objs or []) if o and o.type == "MESH" and o.data]
    input_count = len(valid)
    result_objs = []

    for obj in valid:
        if _count_tris(obj) <= limit:
            result_objs.append(obj)
            continue

        working = [obj]
        # Stage 1: separate by material if multiple material slots exist
        if len(obj.data.materials) > 1:
            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            before = set(bpy.data.objects)
            try:
                bpy.ops.object.mode_set(mode="EDIT")
                bpy.ops.mesh.select_all(action="SELECT")
                bpy.ops.mesh.separate(type="MATERIAL")
            finally:
                bpy.ops.object.mode_set(mode="OBJECT")
            working = [obj] + [o for o in bpy.data.objects if o not in before and o.type == "MESH"]

        # Stage 2: separate by loose components if still over limit
        stage2 = []
        for w in working:
            if _count_tris(w) <= limit:
                stage2.append(w)
                continue
            bpy.ops.object.select_all(action="DESELECT")
            w.select_set(True)
            bpy.context.view_layer.objects.active = w
            before = set(bpy.data.objects)
            try:
                bpy.ops.object.mode_set(mode="EDIT")
                bpy.ops.mesh.select_all(action="SELECT")
                bpy.ops.mesh.separate(type="LOOSE")
            finally:
                bpy.ops.object.mode_set(mode="OBJECT")
            stage2.extend([w] + [o for o in bpy.data.objects if o not in before and o.type == "MESH"])

        # Stage 3: spatial split for any monolithic mesh still exceeding limit
        for s in stage2:
            if _count_tris(s) <= limit:
                result_objs.append(s)
            else:
                result_objs.extend(_spatial_bisect_split(s, limit))

    parts = []
    for o in result_objs:
        tris = _count_tris(o)
        parts.append({"name": o.name, "tris": tris, "within_limit": tris <= limit})

    return {
        "ok": True,
        "max_tris_per_part": limit,
        "input_count": input_count,
        "output_count": len(result_objs),
        "split_count": max(0, len(result_objs) - input_count),
        "all_within_limit": all(p["within_limit"] for p in parts),
        "parts": parts,
    }


def generate_lod_chain(objs, ratios=(1.0, 0.45, 0.18)):
    """
    Create LOD0, LOD1, LOD2 collections using DECIMATE + WEIGHTED_NORMAL.
    Strictly Blender 5.x safe (no mesh.use_auto_smooth).
    """
    valid = [o for o in (objs or []) if o and o.type == "MESH" and o.data]
    lod_summary = []

    for idx, ratio in enumerate(ratios or (1.0, 0.45, 0.18)):
        r = max(0.05, min(1.0, float(ratio)))
        col_name = f"LOD{idx}"
        col = bpy.data.collections.get(col_name)
        if col is None:
            col = bpy.data.collections.new(col_name)
            bpy.context.scene.collection.children.link(col)

        created_names = []
        lod_tris = 0
        for src in valid:
            dup = src.copy()
            dup.data = src.data.copy()
            dup.name = f"{src.name}_LOD{idx}"
            move_to_collection(dup, col_name)

            if r < 0.999:
                dec = dup.modifiers.new(name=f"Z_LOD{idx}_Decimate", type="DECIMATE")
                dec.decimate_type = "COLLAPSE"
                dec.ratio = r
                bpy.ops.object.select_all(action="DESELECT")
                dup.select_set(True)
                bpy.context.view_layer.objects.active = dup
                try:
                    bpy.ops.object.modifier_apply(modifier=dec.name)
                except Exception:
                    pass

            wn = dup.modifiers.get("Z_WeightedNormal") or dup.modifiers.new(name="Z_WeightedNormal", type="WEIGHTED_NORMAL")
            wn.keep_sharp = True
            ensure_smooth_shading(dup)

            created_names.append(dup.name)
            lod_tris += _count_tris(dup)

        lod_summary.append({
            "collection": col_name,
            "ratio": r,
            "object_count": len(created_names),
            "total_tris": lod_tris,
            "objects": created_names,
        })

    return {
        "ok": True,
        "lod_count": len(lod_summary),
        "lods": lod_summary,
    }


def validate_roblox_rig(arm_obj, rig_type="R15"):
    """
    Validate canonical Roblox R15 or R6 armature hierarchy, naming, scale, and base Z=0.
    """
    rt = str(rig_type or "R15").upper()
    required = R6_BONES if rt == "R6" else R15_BONES
    issues = []

    if not arm_obj or arm_obj.type != "ARMATURE" or not arm_obj.data:
        return {
            "ok": True,
            "passed": False,
            "rig_type": rt,
            "bone_count": 0,
            "present_bones": [],
            "missing_bones": list(required),
            "scale_applied": False,
            "base_z": None,
            "grounded_z": False,
            "issues": ["Target object is missing or not an ARMATURE."],
        }

    bones = list(arm_obj.data.bones)
    bone_names = [b.name for b in bones]
    bone_set = set(bone_names)
    present = [n for n in required if n in bone_set]
    missing = [n for n in required if n not in bone_set]

    if missing:
        issues.append(f"Missing canonical {rt} bones: {missing}")

    roots = [b.name for b in bones if b.parent is None]
    if "HumanoidRootPart" in bone_set:
        hrp = arm_obj.data.bones.get("HumanoidRootPart")
        if hrp and hrp.parent is not None:
            issues.append("HumanoidRootPart must be a root bone with no parent.")
    elif roots:
        issues.append(f"No HumanoidRootPart root bone found (roots: {roots}).")

    scale_applied = all(abs(float(s) - 1.0) <= 0.01 for s in arm_obj.scale)
    if not scale_applied:
        issues.append(f"Armature scale not applied: {[round(float(s), 4) for s in arm_obj.scale]}.")

    mw = arm_obj.matrix_world
    min_z = min((mw @ b.head_local).z for b in bones) if bones else 0.0
    grounded_z = abs(min_z) <= 0.05
    if not grounded_z:
        issues.append(f"Rig base Z={round(min_z, 4)} m is not grounded near Z=0.0.")

    return {
        "ok": True,
        "passed": len(missing) == 0 and scale_applied and grounded_z and len(issues) == 0,
        "rig_type": rt,
        "armature": arm_obj.name,
        "bone_count": len(bones),
        "roots": roots,
        "present_bones": present,
        "missing_bones": missing,
        "scale_applied": scale_applied,
        "base_z": round(float(min_z), 4),
        "grounded_z": grounded_z,
        "issues": issues,
    }


def _check_uv_coverage(mesh):
    layers = [u.name for u in mesh.uv_layers] if mesh and mesh.uv_layers else []
    if not layers:
        return {"has_uv": False, "layer_count": 0, "single_uv_layer": False, "in_unit_square": False}
    uv_data = mesh.uv_layers.active.data
    if len(uv_data) == 0:
        return {"has_uv": False, "layer_count": len(layers), "single_uv_layer": len(layers) == 1, "in_unit_square": False}
    us = [d.uv.x for d in uv_data]
    vs = [d.uv.y for d in uv_data]
    min_u, max_u = min(us), max(us)
    min_v, max_v = min(vs), max(vs)
    in_sq = min_u >= -0.02 and max_u <= 1.02 and min_v >= -0.02 and max_v <= 1.02
    return {
        "has_uv": True,
        "layer_count": len(layers),
        "active_layer": mesh.uv_layers.active.name,
        "single_uv_layer": len(layers) == 1,
        "u_range": [round(float(min_u), 4), round(float(max_u), 4)],
        "v_range": [round(float(min_v), 4), round(float(max_v), 4)],
        "in_unit_square": in_sq,
    }


def _extract_surface_appearance_map(mat, max_res=1024):
    channels = {"ColorMap": None, "NormalMap": None, "RoughnessMap": None, "MetalnessMap": None}
    warnings = []
    if not mat or not mat.use_nodes or not mat.node_tree:
        return {"material": mat.name if mat else "None", "channels": channels, "warnings": ["Material has no node tree."]}

    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not bsdf:
        return {"material": mat.name, "channels": channels, "warnings": ["No Principled BSDF node found."]}

    sock_to_channel = {
        "Base Color": "ColorMap",
        "Normal": "NormalMap",
        "Roughness": "RoughnessMap",
        "Metallic": "MetalnessMap",
    }

    def _find_tex(node, depth=0):
        if depth > 4 or node is None:
            return None
        if node.type == "TEX_IMAGE" and getattr(node, "image", None):
            return node.image
        for inp in node.inputs:
            if inp.is_linked:
                found = _find_tex(inp.links[0].from_node, depth + 1)
                if found is not None:
                    return found
        return None

    for sock_name, chan in sock_to_channel.items():
        sock = bsdf.inputs.get(sock_name)
        if sock is None or not sock.is_linked:
            continue
        img = _find_tex(sock.links[0].from_node)
        if img is None:
            continue
        w, h = int(img.size[0]), int(img.size[1])
        within_rec = w <= max_res and h <= max_res
        within_cap = w <= 4096 and h <= 4096
        if not within_cap:
            warnings.append(f"{chan} '{img.name}' ({w}x{h}) exceeds Roblox 4096px hard cap.")
        elif not within_rec:
            warnings.append(f"{chan} '{img.name}' ({w}x{h}) exceeds recommended {max_res}px limit.")
        channels[chan] = {
            "name": img.name,
            "filepath": bpy.path.abspath(img.filepath) if img.filepath else "",
            "width": w,
            "height": h,
            "colorspace": img.colorspace_settings.name,
            "format": "OpenGL" if chan == "NormalMap" else "standard",
            "within_recommended": within_rec,
            "within_roblox_cap": within_cap,
        }

    return {"material": mat.name, "channels": channels, "warnings": warnings}


def prepare_pbr_textures_for_roblox(objs, out_dir, max_res=1024):
    """
    Validate UV sets (single layer, 0..1 coverage), inspect texture resolutions
    (<= max_res recommended, <= 4096 Roblox hard cap), and write a SurfaceAppearance manifest JSON.
    """
    os.makedirs(out_dir, exist_ok=True)
    valid = [o for o in (objs or []) if o and o.type == "MESH" and o.data]
    uv_report = []
    seen_mats = {}
    for o in valid:
        uv_report.append({"object": o.name, **_check_uv_coverage(o.data)})
        for m in o.data.materials:
            if m and m.name not in seen_mats:
                seen_mats[m.name] = _extract_surface_appearance_map(m, max_res=int(max_res))

    manifest = {
        "schema": "roblox_surface_appearance_v1",
        "normal_convention": "OpenGL",
        "recommended_max_res": int(max_res),
        "roblox_hard_cap_res": 4096,
        "uv_validation": uv_report,
        "all_uvs_valid": bool(uv_report) and all(u["has_uv"] and u["single_uv_layer"] for u in uv_report),
        "materials": list(seen_mats.values()),
    }
    manifest_path = os.path.join(out_dir, "surface_appearance_manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    return {"ok": True, "manifest_path": manifest_path, **manifest}


def export_for_roblox(
    workspace_dir,
    out_dir,
    name,
    fmt="glb",
    stud_scale=0.28,
    max_tris_per_part=10000,
    generate_lods=False,
    rig_type=None,
):
    """
    Full Roblox Studio export pipeline:
    apply transforms, calibrate metric-to-studs (1 stud = 0.28 m default),
    ground Z=0, auto-split high-poly parts, optional LOD0/LOD1/LOD2 generation,
    optional R15/R6 rig check, SurfaceAppearance PBR manifest, GLB/FBX export,
    and roundtrip check verification.
    """
    os.makedirs(out_dir, exist_ok=True)
    meshes = [
        o for o in bpy.data.objects
        if o.type == "MESH" and not o.name.startswith(("ZStudio_", "Studio_"))
    ]
    armatures = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    if not meshes:
        return {"ok": False, "code": "NO_MESHES", "error": "No editable meshes in scene to export."}

    # Ensure UVs exist before splitting/exporting
    missing_uv = [o for o in meshes if not o.data.uv_layers]
    if missing_uv:
        smart_uv_unwrap(missing_uv)

    # Record metric dimensions before stud calibration
    mn_m, mx_m = world_bbox(meshes)
    dims_m = [round(mx_m.x - mn_m.x, 4), round(mx_m.y - mn_m.y, 4), round(mx_m.z - mn_m.z, 4)]

    # Apply rotation & scale transforms
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes + armatures:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    try:
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    except Exception:
        pass

    # Ground assembly to Z = 0
    ground_objects_to_z(meshes, 0.0)

    # Auto-split parts exceeding max_tris_per_part
    split_res = auto_split_for_roblox(meshes, max_tris_per_part=max_tris_per_part)
    export_meshes = [
        o for o in bpy.data.objects
        if o.type == "MESH" and not o.name.startswith(("ZStudio_", "Studio_"))
    ]

    # Calibrate metric -> studs (1 stud = stud_scale meters)
    s_per_m = (1.0 / float(stud_scale)) if float(stud_scale) > 0 else 1.0
    if abs(s_per_m - 1.0) > 1e-4:
        for o in export_meshes + armatures:
            o.scale = (o.scale.x * s_per_m, o.scale.y * s_per_m, o.scale.z * s_per_m)
            o.location = (o.location.x * s_per_m, o.location.y * s_per_m, o.location.z * s_per_m)
        bpy.context.view_layer.update()

    mn_s, mx_s = world_bbox(export_meshes)
    dims_studs = [round(mx_s.x - mn_s.x, 4), round(mx_s.y - mn_s.y, 4), round(mx_s.z - mn_s.z, 4)]

    # Optional rig validation
    rig_report = None
    if rig_type and armatures:
        rig_report = validate_roblox_rig(armatures[0], rig_type=rig_type)
    elif rig_type:
        rig_report = validate_roblox_rig(None, rig_type=rig_type)

    # Optional LOD generation
    lod_res = None
    if generate_lods:
        lod_res = generate_lod_chain(export_meshes, ratios=(1.0, 0.45, 0.18))

    # SurfaceAppearance PBR manifest
    pbr_res = prepare_pbr_textures_for_roblox(export_meshes, out_dir, max_res=1024)

    # Select only base meshes (+ armatures) for export
    bpy.ops.object.select_all(action="DESELECT")
    for o in export_meshes + armatures:
        o.select_set(True)
    bpy.context.view_layer.objects.active = export_meshes[0]

    fmt_l = str(fmt or "glb").lower()
    exported_files = {}
    safe_name = "".join(c if c.isalnum() or c in ("_", "-") else "_" for c in str(name or "asset")).strip("_") or "asset"

    if fmt_l in ("glb", "both", "gltf"):
        glb_path = os.path.join(out_dir, f"{safe_name}.glb")
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            use_selection=True,
            export_format="GLB",
            export_yup=True,
            export_apply=True,
        )
        exported_files["glb"] = glb_path

    if fmt_l in ("fbx", "both"):
        fbx_path = os.path.join(out_dir, f"{safe_name}.fbx")
        bpy.ops.export_scene.fbx(
            filepath=fbx_path,
            use_selection=True,
            add_leaf_bones=False,
            apply_scale_options="FBX_SCALE_UNITS",
            axis_forward="-Y",
            axis_up="Z",
        )
        exported_files["fbx"] = fbx_path

    roundtrip = None
    if "glb" in exported_files:
        roundtrip = export_roundtrip_check(exported_files["glb"], expected_dims_m=None, max_tris=None)

    manifest = {
        "ok": True,
        "schema": "sakiro_roblox_export_v1",
        "name": safe_name,
        "workspace_dir": workspace_dir,
        "out_dir": out_dir,
        "stud_scale_m_per_stud": float(stud_scale),
        "scale_factor_applied": round(s_per_m, 6),
        "forward_axis": "-Y",
        "up_axis": "Z",
        "grounded_z": True,
        "dimensions_m": dims_m,
        "dimensions_studs": dims_studs,
        "split": split_res,
        "lods": lod_res,
        "rig_validation": rig_report,
        "pbr_manifest_path": pbr_res.get("manifest_path"),
        "exported_files": exported_files,
        "roundtrip_check": roundtrip,
        "passed": bool(
            split_res.get("all_within_limit")
            and (roundtrip is None or roundtrip.get("passed"))
            and (rig_report is None or rig_report.get("passed"))
        ),
    }

    manifest_path = os.path.join(out_dir, f"{safe_name}_roblox_manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    manifest["manifest_path"] = manifest_path
    return manifest
