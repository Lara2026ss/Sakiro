"""
Composable bmesh geometry, modifier stack, placement, and assembly operations.
Strictly Blender 5.x compatible (no mesh.use_auto_smooth, socket-name only).
"""

import math
import bpy
import bmesh
from mathutils import Euler, Vector

from .session_manager import move_to_collection


def ensure_smooth_shading(obj):
    if not obj or obj.type != "MESH" or not obj.data:
        return obj
    mesh = obj.data
    n = len(mesh.polygons)
    if n > 0:
        mesh.polygons.foreach_set("use_smooth", [True] * n)
    if hasattr(mesh, "update"):
        mesh.update()
    return obj


def world_bbox(objs, evaluated=False):
    pts = []
    depsgraph = bpy.context.evaluated_depsgraph_get() if evaluated else None
    for o in objs or []:
        if o and o.type == "MESH":
            target = o.evaluated_get(depsgraph) if depsgraph is not None else o
            pts.extend(o.matrix_world @ Vector(c) for c in target.bound_box)
    if not pts:
        return Vector((0.0, 0.0, 0.0)), Vector((0.0, 0.0, 0.0))
    return (
        Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts))),
        Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts))),
    )


def ground_objects_to_z(objs, target_z=0.0):
    valid = [o for o in (objs or []) if o and o.type == "MESH"]
    if not valid:
        return 0.0
    mn, _ = world_bbox(valid)
    dz = float(target_z) - mn.z
    for o in valid:
        o.location.z += dz
    bpy.context.view_layer.update()
    return dz


def recalc_normals_and_clean(obj, merge_dist=0.0001):
    if not obj or obj.type != "MESH":
        return obj
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    if merge_dist > 0:
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=float(merge_dist))
    bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=list(bm.edges))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return ensure_smooth_shading(obj)


def apply_modifiers(obj):
    if not obj or obj.type != "MESH":
        return []
    if obj.data.shape_keys:
        return [{"modifier": m.name, "applied": False, "error": "Mesh has shape keys."} for m in obj.modifiers]
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    results = []
    for mod in list(obj.modifiers):
        mname = mod.name
        try:
            bpy.ops.object.modifier_apply(modifier=mname)
            results.append({"modifier": mname, "applied": True})
        except Exception as exc:
            results.append({"modifier": mname, "applied": False, "error": str(exc)})
    return results


def _finalize_mesh(name, bm, location=(0, 0, 0), rotation_deg=(0, 0, 0), collection="Primary"):
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = Vector(location)
    obj.rotation_euler = Euler([math.radians(a) for a in rotation_deg], "XYZ")
    move_to_collection(obj, collection)
    ensure_smooth_shading(obj)
    return obj


def create_mesh_primitive(name, kind="box", params=None, location=(0, 0, 0), rotation_deg=(0, 0, 0), collection="Primary"):
    p = dict(params or {})
    k = str(kind or "box").lower()
    bm = bmesh.new()

    if k in ("box", "cube"):
        sx, sy, sz = p.get("size") or [0.5, 0.5, 0.5]
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co.x *= float(sx)
            v.co.y *= float(sy)
            v.co.z *= float(sz)
        bw = float(p.get("bevel_width", 0.0))
        if bw > 0:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bw, segments=max(1, int(p.get("bevel_segments", 3))), affect="EDGES", clamp_overlap=True)
    elif k == "cylinder":
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False,
            segments=max(8, int(p.get("segments", 32))),
            radius1=float(p.get("radius", 0.25)),
            radius2=float(p.get("radius_top", p.get("radius", 0.25))),
            depth=float(p.get("height", p.get("depth", 0.6))),
        )
    elif k == "sphere":
        bmesh.ops.create_uvsphere(
            bm, u_segments=max(8, int(p.get("segments", 32))),
            v_segments=max(6, int(p.get("rings", 16))),
            radius=float(p.get("radius", 0.25)),
        )
        sc = p.get("scale")
        if sc and len(sc) == 3:
            for v in bm.verts:
                v.co.x *= float(sc[0])
                v.co.y *= float(sc[1])
                v.co.z *= float(sc[2])
    elif k == "cone":
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False,
            segments=max(8, int(p.get("segments", 24))),
            radius1=float(p.get("radius1", p.get("radius", 0.25))),
            radius2=float(p.get("radius2", 0.02)),
            depth=float(p.get("height", 0.5)),
        )
    elif k == "lathe":
        profile = p.get("profile_rz") or [[0.0, 0.0], [0.2, 0.0], [0.22, 0.3], [0.15, 0.5], [0.0, 0.5]]
        segs = max(8, int(p.get("segments", 36)))
        verts = [bm.verts.new(Vector((float(r), 0.0, float(z)))) for r, z in profile]
        edges = [bm.edges.new((verts[i], verts[i + 1])) for i in range(len(verts) - 1)]
        bmesh.ops.spin(bm, geom=verts + edges, cent=(0, 0, 0), axis=(0, 0, 1), angle=math.tau, steps=segs)
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-4)
    elif k == "loft":
        pts = [Vector(pt) for pt in (p.get("points") or [[0, 0, 0], [0, 0, 0.4], [0, 0, 0.8]])]
        rads = p.get("radii") or [0.12] * len(pts)
        ring_n = max(6, int(p.get("segments", 20)))
        rings = []
        prev_tan, side, up = None, None, None
        for i, (pt, r) in enumerate(zip(pts, rads)):
            if i == 0:
                tan = (pts[1] - pts[0]).normalized()
                ref = Vector((1, 0, 0)) if abs(tan.x) < 0.85 else Vector((0, 0, 1))
                side = (ref - tan * ref.dot(tan)).normalized()
                up = tan.cross(side).normalized()
            else:
                tan = (pts[i] - pts[i - 1]).normalized() if i == len(pts) - 1 else (pts[i + 1] - pts[i - 1]).normalized()
                side = (prev_tan.rotation_difference(tan) @ side).normalized()
                up = tan.cross(side).normalized()
            prev_tan = tan
            rx, rz = (float(r), float(r)) if isinstance(r, (int, float)) else (float(r[0]), float(r[1]))
            rings.append([bm.verts.new(pt + side * (math.cos(j / ring_n * math.tau) * rx) + up * (math.sin(j / ring_n * math.tau) * rz)) for j in range(ring_n)])
        for i in range(len(rings) - 1):
            r0, r1 = rings[i], rings[i + 1]
            for j in range(ring_n):
                nj = (j + 1) % ring_n
                bm.faces.new([r0[j], r0[nj], r1[nj], r1[j]])
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    else:
        bmesh.ops.create_cube(bm, size=float(p.get("size", 0.5)))

    return _finalize_mesh(name, bm, location=location, rotation_deg=rotation_deg, collection=collection)


def select_elements_semantic(bm, domain="FACE", mode="all", params=None):
    """Select BMVert/BMEdge/BMFace semantically without fragile index hardcoding."""
    p = dict(params or {})
    dom = str(domain or "FACE").upper()
    m = str(mode or "all").lower()
    seq = {"VERT": bm.verts, "EDGE": bm.edges, "FACE": bm.faces}.get(dom)
    if seq is None:
        raise ValueError(f"Unsupported selection domain: {domain}")
    seq.ensure_lookup_table()
    seq.index_update()

    if m == "all":
        for el in seq:
            el.select = True
        return list(seq)
    if m == "indices":
        idxs = {int(i) for i in (p.get("indices") or [])}
        selected = []
        for el in seq:
            hit = el.index in idxs
            el.select = hit
            if hit:
                selected.append(el)
        return selected
    if m == "by_bounds":
        mn = Vector(p.get("min") or (-1e9, -1e9, -1e9))
        mx = Vector(p.get("max") or (1e9, 1e9, 1e9))
        selected = []
        for el in seq:
            co = el.co if dom == "VERT" else ((el.verts[0].co + el.verts[1].co) * 0.5 if dom == "EDGE" else el.calc_center_median())
            hit = mn.x <= co.x <= mx.x and mn.y <= co.y <= mx.y and mn.z <= co.z <= mx.z
            el.select = hit
            if hit:
                selected.append(el)
        return selected
    if m == "by_z_band":
        z_min = float(p.get("z_min", -1e9))
        z_max = float(p.get("z_max", 1e9))
        selected = []
        for el in seq:
            co = el.co if dom == "VERT" else ((el.verts[0].co + el.verts[1].co) * 0.5 if dom == "EDGE" else el.calc_center_median())
            hit = z_min <= co.z <= z_max
            el.select = hit
            if hit:
                selected.append(el)
        return selected
    if m == "by_boundary" and dom == "EDGE":
        selected = []
        for e in bm.edges:
            hit = e.is_boundary
            e.select = hit
            if hit:
                selected.append(e)
        return selected
    if m == "by_sharp_angle":
        min_rad = math.radians(float(p.get("min_deg", 35.0)))
        sharp_edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) >= min_rad]
        if dom == "EDGE":
            sharp_set = set(sharp_edges)
            for e in bm.edges:
                e.select = e in sharp_set
            return sharp_edges
        if dom == "VERT":
            sharp_verts = {v for e in sharp_edges for v in e.verts}
            for v in bm.verts:
                v.select = v in sharp_verts
            return list(sharp_verts)
        sharp_faces = {f for e in sharp_edges for f in e.link_faces}
        for f in bm.faces:
            f.select = f in sharp_faces
        return list(sharp_faces)
    if m == "by_material_index" and dom == "FACE":
        mi = int(p.get("material_index", 0))
        selected = []
        for f in bm.faces:
            hit = f.material_index == mi
            f.select = hit
            if hit:
                selected.append(f)
        return selected
    if m == "by_normal" and dom in ("VERT", "FACE"):
        target_dir = Vector(p.get("dir") or (0.0, 0.0, 1.0))
        if target_dir.length > 1e-6:
            target_dir.normalize()
        min_dot = float(p.get("min_dot", 0.7))
        selected = []
        for el in seq:
            hit = el.normal.dot(target_dir) >= min_dot
            el.select = hit
            if hit:
                selected.append(el)
        return selected
    raise ValueError(f"Unsupported semantic selector: domain={dom}, mode={m}")


def select_faces_semantic(bm, mode="by_normal", params=None):
    return select_elements_semantic(bm, domain="FACE", mode=mode, params=params)


def verify_manifold_after_boolean(obj):
    if not obj or obj.type != "MESH" or not obj.data:
        return {"ok": False, "code": "INVALID_OBJECT", "error": "Target must be a MESH object."}
    bm = bmesh.new()
    try:
        bm.from_mesh(obj.data)
        non_manifold_edges = sum(1 for e in bm.edges if not e.is_manifold)
        boundary_edges = sum(1 for e in bm.edges if e.is_boundary)
        zero_area_faces = sum(1 for f in bm.faces if f.calc_area() < 1e-12)
        volume = round(float(bm.calc_volume(signed=False)), 6) if len(bm.faces) > 0 else 0.0
    finally:
        bm.free()
    is_manifold = non_manifold_edges == 0 and volume > 1e-8
    return {
        "ok": True,
        "object": obj.name,
        "is_manifold": is_manifold,
        "non_manifold_edges": non_manifold_edges,
        "boundary_edges": boundary_edges,
        "zero_area_faces": zero_area_faces,
        "volume": volume,
    }


def origin_to_bottom(obj):
    if not obj or obj.type != "MESH":
        raise ValueError("Target must be a MESH object.")
    if obj.data.users > 1:
        obj.data = obj.data.copy()
    bbox = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    min_z = min(v.z for v in bbox)
    cx = sum(v.x for v in bbox) / 8.0
    cy = sum(v.y for v in bbox) / 8.0
    world_target = Vector((cx, cy, min_z))
    delta_local = obj.matrix_world.inverted() @ world_target
    for v in obj.data.vertices:
        v.co -= delta_local
    obj.location = world_target
    obj.data.update()
    bpy.context.view_layer.update()
    return obj


def scale_to_dimensions(obj, target_dims_m):
    if not obj or obj.type != "MESH" or not target_dims_m or len(target_dims_m) != 3:
        raise ValueError("scale_to_dims requires a MESH and target_dims_m [W, D, H].")
    mn, mx = world_bbox([obj], evaluated=True)
    curr = [max(1e-6, mx.x - mn.x), max(1e-6, mx.y - mn.y), max(1e-6, mx.z - mn.z)]
    obj.scale.x *= float(target_dims_m[0]) / curr[0]
    obj.scale.y *= float(target_dims_m[1]) / curr[1]
    obj.scale.z *= float(target_dims_m[2]) / curr[2]
    bpy.context.view_layer.update()
    return obj


def apply_mesh_edit(obj, op, params=None):
    if not obj or obj.type != "MESH":
        raise ValueError("Target must be a MESH object.")
    p = dict(params or {})
    op_l = str(op or "").lower()
    if op_l == "verify_manifold":
        return verify_manifold_after_boolean(obj)
    if op_l == "origin_to_bottom":
        return origin_to_bottom(obj)
    if op_l == "scale_to_dims":
        return scale_to_dimensions(obj, p.get("target_dims_m") or p.get("dims"))
    if obj.data.shape_keys and op_l not in ("set_vertices",):
        raise ValueError("Mesh has shape keys; edit a copy without shape keys before changing topology.")
    if obj.data.users > 1:
        obj.data = obj.data.copy()
    if op_l == "set_vertices":
        edits = p.get("vertices") or []
        if not edits:
            raise ValueError("set_vertices requires vertices: [{index, co:[x,y,z]}].")
        for entry in edits:
            idx = int(entry["index"])
            if idx < 0 or idx >= len(obj.data.vertices):
                raise ValueError(f"Vertex index out of range: {idx}")
            obj.data.vertices[idx].co = Vector(entry["co"])
        obj.data.update()
        return ensure_smooth_shading(obj)

    bm = bmesh.new()
    try:
        bm.from_mesh(obj.data)
        bm.normal_update()
        sel_cfg = p.get("select")
        sel_domain = str(p.get("domain") or (sel_cfg.get("domain") if isinstance(sel_cfg, dict) else None) or ("EDGE" if op_l in ("bevel_edges", "crease_edges", "bridge_loops") else "FACE")).upper()
        if isinstance(sel_cfg, dict):
            selected = select_elements_semantic(bm, sel_domain, sel_cfg.get("mode", "all"), sel_cfg.get("params", sel_cfg))
        else:
            selected = select_elements_semantic(bm, sel_domain, "all")
        target_faces = selected if sel_domain == "FACE" else list(bm.faces)
        target_edges = selected if sel_domain == "EDGE" else list(bm.edges)
        target_verts = (
            selected if sel_domain == "VERT"
            else list({v for el in selected for v in el.verts})
        )

        if op_l == "subdivide":
            bmesh.ops.subdivide_edges(bm, edges=target_edges, cuts=max(1, int(p.get("cuts", 1))), use_grid_fill=True)
        elif op_l == "inset":
            bmesh.ops.inset_individual(bm, faces=target_faces, thickness=float(p.get("thickness", 0.02)), depth=float(p.get("depth", -0.01)))
        elif op_l == "bevel_edges":
            bmesh.ops.bevel(
                bm,
                geom=target_edges,
                offset=float(p.get("width", 0.01)),
                segments=max(1, int(p.get("segments", 3))),
                profile=float(p.get("profile", 0.5)),
                affect="EDGES",
                clamp_overlap=True,
            )
        elif op_l == "crease_edges":
            crease_layer = bm.edges.layers.float.get("crease_edge") or bm.edges.layers.float.new("crease_edge")
            val = max(0.0, min(1.0, float(p.get("crease", 1.0))))
            for e in target_edges:
                e[crease_layer] = val
        elif op_l == "bridge_loops":
            if len(target_edges) < 2:
                raise ValueError("bridge_loops requires at least two boundary/selected edge loops.")
            bmesh.ops.bridge_loops(bm, edges=target_edges)
        elif op_l == "extrude_region":
            res = bmesh.ops.extrude_face_region(bm, geom=target_faces)
            verts = [g for g in res["geom"] if isinstance(g, bmesh.types.BMVert)]
            bmesh.ops.translate(bm, verts=verts, vec=Vector(p.get("offset") or [0.0, 0.0, 0.1]))
        elif op_l == "fill_holes":
            bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=int(p.get("sides", 8)))
        elif op_l == "merge_by_distance":
            bmesh.ops.remove_doubles(bm, verts=target_verts or list(bm.verts), dist=float(p.get("distance", 0.0005)))
        elif op_l == "smooth":
            iters = max(1, min(30, int(p.get("iterations", 2))))
            fac = max(0.0, min(1.0, float(p.get("factor", 0.5))))
            for _ in range(iters):
                bmesh.ops.smooth_vert(bm, verts=target_verts, factor=fac, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        elif op_l == "symmetrize":
            direction = str(p.get("direction", "NEGATIVE_X")).upper()
            bmesh.ops.symmetrize(bm, input=list(bm.verts) + list(bm.edges) + list(bm.faces), direction=direction, dist=float(p.get("distance", 0.001)))
        elif op_l == "bisect_plane":
            bmesh.ops.bisect_plane(
                bm,
                geom=list(bm.verts) + list(bm.edges) + list(bm.faces),
                plane_co=Vector(p.get("plane_co") or [0.0, 0.0, 0.0]),
                plane_no=Vector(p.get("plane_no") or [1.0, 0.0, 0.0]),
                use_snap_center=True,
                clear_inner=bool(p.get("clear_inner", False)),
                clear_outer=bool(p.get("clear_outer", False)),
            )
            if p.get("use_fill"):
                bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
        elif op_l == "delete_geometry":
            ctx_map = {"VERT": "VERTS", "EDGE": "EDGES", "FACE": "FACES"}
            bmesh.ops.delete(bm, geom=selected, context=ctx_map[sel_domain])
        elif op_l == "proportional_move":
            center = Vector(p.get("center") or [0.0, 0.0, 0.0])
            delta = Vector(p.get("offset") or [0.0, 0.0, 0.05])
            radius = max(1e-5, float(p.get("radius", 0.5)))
            falloff = str(p.get("falloff", "smooth")).lower()
            for v in bm.verts:
                d = (v.co - center).length
                if d <= radius:
                    t = 1.0 - d / radius
                    if falloff == "smooth":
                        t = t * t * (3.0 - 2.0 * t)
                    elif falloff == "sphere":
                        t = math.sqrt(max(0.0, 1.0 - (d / radius) ** 2))
                    v.co += delta * t
        elif op_l == "taper":
            axis = str(p.get("axis", "Z")).upper()
            factor = float(p.get("factor", 0.7))
            zs = [getattr(v.co, axis.lower()) for v in bm.verts]
            zmin, zmax = min(zs), max(zs)
            span = max(1e-5, zmax - zmin)
            for v in bm.verts:
                t = (getattr(v.co, axis.lower()) - zmin) / span
                s = 1.0 + (factor - 1.0) * t
                if axis == "Z":
                    v.co.x *= s
                    v.co.y *= s
                elif axis == "Y":
                    v.co.x *= s
                    v.co.z *= s
                else:
                    v.co.y *= s
                    v.co.z *= s
        else:
            raise ValueError(f"Unsupported mesh_edit op: {op}")

        if len(bm.faces) > 0:
            bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(obj.data)
    finally:
        bm.free()
    obj.data.update()
    return ensure_smooth_shading(obj)


def configure_modifier(obj, mod_type, config=None, apply_now=False):
    cfg = dict(config or {})
    mtype = str(mod_type).upper()
    mod = obj.modifiers.new(name=cfg.get("name", f"Z_{mtype}"), type=mtype)
    if mtype == "BEVEL":
        mod.width = float(cfg.get("width", 0.01))
        mod.segments = max(1, int(cfg.get("segments", 3)))
        mod.use_clamp_overlap = True
        if hasattr(mod, "limit_method"):
            mod.limit_method = str(cfg.get("limit_method", "ANGLE"))
        if hasattr(mod, "angle_limit") and "angle_deg" in cfg:
            mod.angle_limit = math.radians(float(cfg["angle_deg"]))
        if hasattr(mod, "profile") and "profile" in cfg:
            mod.profile = max(0.0, min(1.0, float(cfg["profile"])))
    elif mtype == "SUBSURF":
        mod.levels = max(1, min(3, int(cfg.get("levels", 2))))
        mod.render_levels = max(1, min(3, int(cfg.get("render_levels", mod.levels))))
    elif mtype == "SOLIDIFY":
        mod.thickness = float(cfg.get("thickness", 0.012))
        mod.offset = float(cfg.get("offset", 1.0))
        if hasattr(mod, "use_even_offset"):
            mod.use_even_offset = bool(cfg.get("use_even_offset", True))
    elif mtype == "MIRROR":
        axes = cfg.get("axes") or ["X"]
        mod.use_axis[0] = "X" in axes
        mod.use_axis[1] = "Y" in axes
        mod.use_axis[2] = "Z" in axes
        mod.use_clip = True
    elif mtype == "SHRINKWRAP":
        tgt = bpy.data.objects.get(str(cfg.get("target", "")))
        if tgt:
            mod.target = tgt
        mod.offset = float(cfg.get("offset", 0.003))
    elif mtype == "ARRAY":
        mod.count = max(1, int(cfg.get("count", 3)))
        mod.use_relative_offset = bool(cfg.get("use_relative_offset", True))
        rel = cfg.get("relative_offset") or [1.0, 0.0, 0.0]
        mod.relative_offset_displace = tuple(float(x) for x in rel)
    elif mtype == "REMESH":
        mod.mode = str(cfg.get("mode", "VOXEL"))
        if mod.mode == "VOXEL":
            mod.voxel_size = max(0.003, float(cfg.get("voxel_size", 0.015)))
            mod.use_smooth_shade = True
    elif mtype == "WEIGHTED_NORMAL":
        mod.keep_sharp = True
    elif mtype == "WELD":
        mod.merge_threshold = max(1e-6, float(cfg.get("merge_threshold", 0.0005)))
    elif mtype == "SMOOTH":
        mod.factor = float(cfg.get("factor", 0.5))
        mod.iterations = max(1, min(30, int(cfg.get("iterations", 4))))
    elif mtype == "SCREW":
        mod.axis = str(cfg.get("axis", "Z")).upper()
        mod.angle = math.radians(float(cfg.get("angle_deg", 360.0)))
        mod.steps = max(4, int(cfg.get("steps", 32)))
        mod.render_steps = mod.steps
    elif mtype == "SIMPLE_DEFORM":
        mod.deform_method = str(cfg.get("deform_method", "TWIST")).upper()
        mod.deform_axis = str(cfg.get("deform_axis", "Z")).upper()
        mod.angle = math.radians(float(cfg.get("angle_deg", 45.0)))
    elif mtype == "TRIANGULATE":
        mod.quad_method = str(cfg.get("quad_method", "BEAUTY")).upper()
    elif mtype == "DECIMATE":
        mod.ratio = max(0.05, min(1.0, float(cfg.get("ratio", 0.5))))
    elif mtype == "BOOLEAN":
        mod.operation = str(cfg.get("operation", "DIFFERENCE")).upper()
        if hasattr(mod, "solver"):
            mod.solver = str(cfg.get("solver", "EXACT")).upper()
        tgt = bpy.data.objects.get(str(cfg.get("object") or cfg.get("target") or ""))
        if tgt:
            mod.object = tgt
    if apply_now:
        apply_modifiers(obj)
        if mtype == "BOOLEAN":
            obj["last_boolean_manifold"] = verify_manifold_after_boolean(obj).get("is_manifold", False)
    return mod


def smart_uv_unwrap(objs, angle_limit_deg=66.0):
    count = 0
    for o in objs or []:
        if not o or o.type != "MESH" or len(o.data.polygons) == 0:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        if not o.data.uv_layers:
            o.data.uv_layers.new(name="UVMap")
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        try:
            bpy.ops.uv.smart_project(angle_limit=math.radians(angle_limit_deg), island_margin=0.02)
            count += 1
        except Exception:
            pass
        finally:
            bpy.ops.object.mode_set(mode="OBJECT")
    return count


def measure_gap_mm(parent_obj, child_obj):
    p_min, p_max = world_bbox([parent_obj])
    c_min, c_max = world_bbox([child_obj])
    dx = max(0.0, max(p_min.x - c_max.x, c_min.x - p_max.x))
    dy = max(0.0, max(p_min.y - c_max.y, c_min.y - p_max.y))
    dz = max(0.0, max(p_min.z - c_max.z, c_min.z - p_max.z))
    return round(math.sqrt(dx * dx + dy * dy + dz * dz) * 1000.0, 2)


def align_object(obj, target_obj=None, mode="ground_z", target_z=0.0):
    if mode == "ground_z" or target_obj is None:
        return ground_objects_to_z([obj], target_z)
    t_min, t_max = world_bbox([target_obj])
    o_min, o_max = world_bbox([obj])
    if mode == "stack_top":
        obj.location.z += t_max.z - o_min.z
    elif mode == "center_xy":
        t_c = (t_min + t_max) * 0.5
        o_c = (o_min + o_max) * 0.5
        obj.location.x += t_c.x - o_c.x
        obj.location.y += t_c.y - o_c.y
    bpy.context.view_layer.update()
    return 0.0


def loft_body_panel(name, profiles, collection="Primary", smooth=True):
    """
    Create a smooth lofted quad panel mesh from an ordered sequence of cross-section profiles.
    Each profile is a sequence of [x, y, z] points of matching length >= 2.
    """
    if not profiles or len(profiles) < 2:
        raise ValueError("loft_body_panel requires at least 2 profiles.")
    ring_len = len(profiles[0])
    if ring_len < 2 or any(len(p) != ring_len for p in profiles):
        raise ValueError("All profiles in loft_body_panel must have the same length >= 2.")

    bm = bmesh.new()
    rings = [[bm.verts.new(Vector((float(pt[0]), float(pt[1]), float(pt[2])))) for pt in prof] for prof in profiles]
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(ring_len - 1):
            bm.faces.new([r0[j], r0[j + 1], r1[j + 1], r1[j]])
    obj = _finalize_mesh(name, bm, collection=collection)
    if not smooth:
        n = len(obj.data.polygons)
        if n > 0:
            obj.data.polygons.foreach_set("use_smooth", [False] * n)
        obj.data.update()
    return obj


def add_panel_gap_seam(obj, axis="X", pos=0.0, width=0.008, depth=0.01):
    """
    Carve a clean panel gap seam along the given axis at `pos` with `width` and `depth`.
    Uses bisect cuts and inward vertex offset toward the mesh centroid.
    """
    if not obj or obj.type != "MESH" or not obj.data:
        raise ValueError("add_panel_gap_seam requires a MESH object.")
    ax = str(axis or "X").upper()
    axis_idx = {"X": 0, "Y": 1, "Z": 2}.get(ax, 0)
    normal = Vector((1.0 if axis_idx == 0 else 0.0, 1.0 if axis_idx == 1 else 0.0, 1.0 if axis_idx == 2 else 0.0))
    half_w = max(0.0005, float(width) * 0.5)
    d = max(0.0005, float(depth))

    bm = bmesh.new()
    try:
        bm.from_mesh(obj.data)
        centroid = sum((v.co for v in bm.verts), Vector((0.0, 0.0, 0.0))) / max(1, len(bm.verts))
        for cut_pos in (float(pos) - half_w, float(pos), float(pos) + half_w):
            plane_co = Vector((0.0, 0.0, 0.0))
            plane_co[axis_idx] = cut_pos
            bmesh.ops.bisect_plane(
                bm,
                geom=list(bm.verts) + list(bm.edges) + list(bm.faces),
                plane_co=plane_co,
                plane_no=normal,
                clear_inner=False,
                clear_outer=False,
            )
        tol = half_w * 0.35
        for v in bm.verts:
            if abs(v.co[axis_idx] - float(pos)) <= tol:
                to_center = centroid - v.co
                to_center[axis_idx] = 0.0
                if to_center.length > 1e-6:
                    v.co += to_center.normalized() * d
        if len(bm.faces) > 0:
            bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(obj.data)
    finally:
        bm.free()
    obj.data.update()
    return ensure_smooth_shading(obj)


def _bm_add_beveled_box(bm, center, size, bevel_width=0.015, segments=2):
    sub = bmesh.new()
    bmesh.ops.create_cube(sub, size=1.0)
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    cx, cy, cz = float(center[0]), float(center[1]), float(center[2])
    for v in sub.verts:
        v.co.x = v.co.x * sx
        v.co.y = v.co.y * sy
        v.co.z = v.co.z * sz
    if bevel_width > 0:
        bw = min(float(bevel_width), min(sx, sy, sz) * 0.22)
        bmesh.ops.bevel(sub, geom=list(sub.edges), offset=bw, segments=max(1, int(segments)), affect="EDGES", clamp_overlap=True)
    for v in sub.verts:
        v.co.x += cx
        v.co.y += cy
        v.co.z += cz
    vmap = {v: bm.verts.new(v.co) for v in sub.verts}
    for f in sub.faces:
        try:
            bm.faces.new([vmap[v] for v in f.verts])
        except ValueError:
            pass
    sub.free()


def create_modular_grid_kit(name, floors=2, bays=3, bay_w=3.2, floor_h=3.2, depth=1.2, collection="Primary"):
    """
    Build a detailed, non-boxy modular architectural facade block:
    grounded plinth, pilasters with base/capital trims, floor spandrels,
    recessed window openings with mullions & separate glass mesh, and projecting stepped cornice.
    Returns dict: {"wall": wall_obj, "trim": trim_obj, "glass": glass_obj, "objects": [...]}.
    """
    fl = max(1, int(floors))
    by = max(1, int(bays))
    bw = max(1.0, float(bay_w))
    fh = max(1.5, float(floor_h))
    dp = max(0.4, float(depth))

    total_w = by * bw
    total_h = fl * fh
    half_w = total_w * 0.5
    front_y = -dp * 0.5

    bm_wall = bmesh.new()
    bm_trim = bmesh.new()
    bm_glass = bmesh.new()

    plinth_h = 0.48
    spandrel_h = 0.72
    pilaster_w = 0.36
    pilaster_d = 0.22
    win_recess = 0.24

    # Grounded plinth base (bottom at Z = 0.0)
    _bm_add_beveled_box(bm_trim, (0.0, 0.0, plinth_h * 0.5), (total_w + 0.36, dp + 0.28, plinth_h), bevel_width=0.03, segments=2)
    _bm_add_beveled_box(bm_trim, (0.0, -0.04, plinth_h + 0.05), (total_w + 0.44, dp + 0.36, 0.10), bevel_width=0.02, segments=2)

    # Rear structural wall backing (recessed behind windows)
    _bm_add_beveled_box(bm_wall, (0.0, win_recess * 0.5, total_h * 0.5), (total_w, dp - win_recess, total_h), bevel_width=0.025, segments=2)

    # Vertical pilasters between bays + base & capital trims
    for i in range(by + 1):
        px = -half_w + i * bw
        _bm_add_beveled_box(bm_wall, (px, front_y + pilaster_d * 0.35, total_h * 0.5), (pilaster_w, pilaster_d + 0.14, total_h), bevel_width=0.022, segments=2)
        _bm_add_beveled_box(bm_trim, (px, front_y + pilaster_d * 0.3, plinth_h + 0.14), (pilaster_w + 0.10, pilaster_d + 0.22, 0.18), bevel_width=0.02, segments=2)
        _bm_add_beveled_box(bm_trim, (px, front_y + pilaster_d * 0.25, total_h - 0.16), (pilaster_w + 0.14, pilaster_d + 0.26, 0.22), bevel_width=0.02, segments=2)

    # Floor spandrels, string courses, recessed windows & mullions
    for f in range(fl):
        z0 = f * fh
        win_bot = z0 + (plinth_h + 0.32 if f == 0 else spandrel_h)
        win_top = z0 + fh - 0.34
        win_h = max(0.8, win_top - win_bot)
        win_cz = (win_bot + win_top) * 0.5

        # Lower spandrel band / floor slab
        _bm_add_beveled_box(bm_wall, (0.0, front_y + 0.08, z0 + spandrel_h * 0.48), (total_w, 0.24, spandrel_h), bevel_width=0.02, segments=2)
        # String course ledge
        if f > 0:
            _bm_add_beveled_box(bm_trim, (0.0, front_y - 0.06, z0 + 0.07), (total_w + 0.28, 0.34, 0.14), bevel_width=0.02, segments=2)

        for b in range(by):
            bx = -half_w + (b + 0.5) * bw
            win_w = max(0.7, bw - pilaster_w - 0.24)
            sill_y = front_y - 0.04
            glass_y = front_y + win_recess + 0.04

            # Sill & lintel trim
            _bm_add_beveled_box(bm_trim, (bx, sill_y, win_bot - 0.05), (win_w + 0.16, 0.28, 0.10), bevel_width=0.015, segments=2)
            _bm_add_beveled_box(bm_trim, (bx, sill_y, win_top + 0.07), (win_w + 0.18, 0.30, 0.14), bevel_width=0.018, segments=2)

            # Outer jamb frames
            frame_t = 0.09
            _bm_add_beveled_box(bm_trim, (bx - win_w * 0.5 + frame_t * 0.5, glass_y - 0.05, win_cz), (frame_t, 0.14, win_h), bevel_width=0.01, segments=1)
            _bm_add_beveled_box(bm_trim, (bx + win_w * 0.5 - frame_t * 0.5, glass_y - 0.05, win_cz), (frame_t, 0.14, win_h), bevel_width=0.01, segments=1)

            # Central vertical & horizontal mullions
            _bm_add_beveled_box(bm_trim, (bx, glass_y - 0.04, win_cz), (0.06, 0.10, win_h), bevel_width=0.008, segments=1)
            _bm_add_beveled_box(bm_trim, (bx, glass_y - 0.04, win_cz + win_h * 0.14), (win_w, 0.09, 0.06), bevel_width=0.008, segments=1)

            # Recessed glazing pane
            _bm_add_beveled_box(bm_glass, (bx, glass_y, win_cz), (win_w - frame_t * 1.4, 0.04, win_h - 0.04), bevel_width=0.005, segments=1)

    # Projecting stepped roofline cornice & parapet cap
    _bm_add_beveled_box(bm_trim, (0.0, -0.06, total_h + 0.10), (total_w + 0.34, dp + 0.30, 0.20), bevel_width=0.025, segments=2)
    _bm_add_beveled_box(bm_trim, (0.0, -0.14, total_h + 0.28), (total_w + 0.58, dp + 0.48, 0.18), bevel_width=0.03, segments=2)
    _bm_add_beveled_box(bm_wall, (0.0, 0.0, total_h + 0.52), (total_w + 0.12, dp + 0.08, 0.34), bevel_width=0.025, segments=2)

    wall_obj = _finalize_mesh(f"{name}_Wall", bm_wall, collection=collection)
    trim_obj = _finalize_mesh(f"{name}_Trim", bm_trim, collection=collection)
    glass_obj = _finalize_mesh(f"{name}_Glass", bm_glass, collection=collection)
    objs = [wall_obj, trim_obj, glass_obj]
    ground_objects_to_z(objs, 0.0)
    smart_uv_unwrap(objs)
    return {"wall": wall_obj, "trim": trim_obj, "glass": glass_obj, "objects": objs}
