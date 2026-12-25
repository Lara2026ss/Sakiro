"""
Multi-style lookdev & material pipelines (Blender 5.x strict socket names).
Supports: photoreal (single-pass 3-scale PBR), cute_clay, stylized, npr_2d (cel + ink outline + Grease Pencil), game_ready.
"""

import bpy


MATERIAL_RECIPES = {
    "brushed_metal": {"color": (0.72, 0.74, 0.77, 1.0), "metallic": 1.0, "roughness": 0.28, "bump": 0.04, "scale": 42.0},
    "chrome": {"color": (0.90, 0.92, 0.95, 1.0), "metallic": 1.0, "roughness": 0.14, "bump": 0.015, "scale": 60.0},
    "anodized_dark": {"color": (0.14, 0.15, 0.17, 1.0), "metallic": 0.9, "roughness": 0.34, "bump": 0.03, "scale": 50.0},
    "car_paint": {"color": (0.72, 0.04, 0.04, 1.0), "metallic": 0.45, "roughness": 0.22, "coat": 1.0, "coat_rough": 0.04, "bump": 0.01},
    "matte_rubber": {"color": (0.08, 0.08, 0.09, 1.0), "metallic": 0.0, "roughness": 0.78, "bump": 0.08, "scale": 140.0},
    "warm_wood": {"color": (0.36, 0.22, 0.12, 1.0), "metallic": 0.0, "roughness": 0.48, "bump": 0.07, "scale": 18.0},
    "concrete": {"color": (0.48, 0.48, 0.46, 1.0), "metallic": 0.0, "roughness": 0.84, "bump": 0.12, "scale": 12.0},
    "glass": {"color": (0.92, 0.96, 0.98, 1.0), "metallic": 0.0, "roughness": 0.04, "transmission": 0.95, "ior": 1.52, "bump": 0.0},
    "clay_pastel": {"color": (0.86, 0.72, 0.68, 1.0), "metallic": 0.0, "roughness": 0.68, "sss": 0.18, "bump": 0.04, "scale": 90.0},
    "emissive_warm": {"color": (1.0, 0.82, 0.56, 1.0), "metallic": 0.0, "roughness": 0.2, "emission": 6.0, "bump": 0.0},
    # Automotive PBR recipes (Blender 5.x socket names)
    "car_paint_clearcoat": {"color": (0.06, 0.22, 0.58, 1.0), "metallic": 0.62, "roughness": 0.18, "coat": 1.0, "coat_rough": 0.03, "bump": 0.006, "scale": 220.0},
    "automotive_glass": {"color": (0.76, 0.86, 0.90, 1.0), "metallic": 0.0, "roughness": 0.03, "transmission": 0.92, "ior": 1.52, "coat": 0.8, "coat_rough": 0.02, "bump": 0.0},
    "headlight_optic": {"color": (0.96, 0.98, 1.0, 1.0), "metallic": 0.0, "roughness": 0.05, "transmission": 0.85, "ior": 1.49, "coat": 1.0, "coat_rough": 0.02, "emission": 2.5, "emission_color": (1.0, 0.97, 0.90, 1.0), "bump": 0.0},
    "tire_rubber": {"color": (0.055, 0.055, 0.06, 1.0), "metallic": 0.0, "roughness": 0.82, "bump": 0.09, "scale": 160.0},
    "brake_caliper_metal": {"color": (0.78, 0.08, 0.06, 1.0), "metallic": 0.85, "roughness": 0.28, "coat": 0.6, "coat_rough": 0.08, "bump": 0.025, "scale": 75.0},
    # Urban / architectural PBR recipes
    "urban_concrete_ao": {"color": (0.50, 0.49, 0.46, 1.0), "metallic": 0.0, "roughness": 0.86, "bump": 0.11, "scale": 16.0},
    "facade_plaster_wear": {"color": (0.78, 0.74, 0.67, 1.0), "metallic": 0.0, "roughness": 0.78, "bump": 0.065, "scale": 28.0},
}


def _set_input(node, name, value):
    sock = node.inputs.get(name)
    if sock is not None:
        sock.default_value = value


def _rgba(color, fallback=(0.7, 0.7, 0.72, 1.0)):
    if not color:
        return fallback
    if len(color) == 3:
        return (float(color[0]), float(color[1]), float(color[2]), 1.0)
    return tuple(float(x) for x in color[:4])


def build_material(name, style="photoreal", recipe=None, base_color=None, overrides=None, projection=None):
    ov = dict(overrides or {})
    rec = dict(MATERIAL_RECIPES.get(recipe or "", {}))
    color = _rgba(base_color or ov.get("color") or rec.get("color"))
    st = str(style or "photoreal").lower()
    proj = str(projection or ov.get("projection") or "").lower()

    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (520, 0)

    if st in ("dither_npr",) or str(recipe or "").lower() == "dither_npr":
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (-420, 120)
        _set_input(bsdf, "Base Color", color)
        _set_input(bsdf, "Roughness", float(ov.get("roughness", 0.55)))
        s2r = nt.nodes.new("ShaderNodeShaderToRGB")
        s2r.location = (-180, 120)

        tc_d = nt.nodes.new("ShaderNodeTexCoord")
        tc_d.location = (-680, -180)
        dither_noise = nt.nodes.new("ShaderNodeTexNoise")
        dither_noise.location = (-460, -180)
        _set_input(dither_noise, "Scale", float(ov.get("dither_scale", 120.0)))
        _set_input(dither_noise, "Detail", 1.0)
        _set_input(dither_noise, "Roughness", 0.5)
        nt.links.new(tc_d.outputs["Object"], dither_noise.inputs["Vector"])

        dither_bias = nt.nodes.new("ShaderNodeMath")
        dither_bias.operation = "SUBTRACT"
        dither_bias.location = (-260, -180)
        dither_bias.inputs.get("Value").default_value = 0.0
        nt.links.new(dither_noise.outputs["Fac"], dither_bias.inputs[0])
        dither_bias.inputs[1].default_value = 0.5

        dither_mul = nt.nodes.new("ShaderNodeMath")
        dither_mul.operation = "MULTIPLY"
        dither_mul.location = (-80, -180)
        nt.links.new(dither_bias.outputs["Value"], dither_mul.inputs[0])
        dither_mul.inputs[1].default_value = float(ov.get("dither_strength", 0.16))

        luma_add = nt.nodes.new("ShaderNodeMath")
        luma_add.operation = "ADD"
        luma_add.location = (90, 40)
        nt.links.new(s2r.outputs["Color"], luma_add.inputs[0])
        nt.links.new(dither_mul.outputs["Value"], luma_add.inputs[1])

        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.location = (270, 60)
        ramp.color_ramp.interpolation = str(ov.get("ramp_interpolation", "CONSTANT")).upper()
        ramp.color_ramp.elements[0].position = float(ov.get("shadow_stop", 0.0))
        ramp.color_ramp.elements[0].color = (color[0] * 0.28, color[1] * 0.30, color[2] * 0.38, 1.0)
        ramp.color_ramp.elements[1].position = float(ov.get("lit_stop", 0.45))
        ramp.color_ramp.elements[1].color = color
        nt.links.new(bsdf.outputs["BSDF"], s2r.inputs["Shader"])
        nt.links.new(luma_add.outputs["Value"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], out.inputs["Surface"])
        return mat

    if st in ("npr_2d", "toon", "cel", "anime"):
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (-220, 0)
        _set_input(bsdf, "Base Color", color)
        _set_input(bsdf, "Roughness", 0.5)
        s2r = nt.nodes.new("ShaderNodeShaderToRGB")
        s2r.location = (20, 0)
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.location = (220, 0)
        ramp.color_ramp.interpolation = "CONSTANT"
        ramp.color_ramp.elements[0].position = 0.0
        ramp.color_ramp.elements[0].color = (color[0] * 0.48, color[1] * 0.48, color[2] * 0.55, 1.0)
        ramp.color_ramp.elements[1].position = 0.42
        ramp.color_ramp.elements[1].color = color
        nt.links.new(bsdf.outputs["BSDF"], s2r.inputs["Shader"])
        nt.links.new(s2r.outputs["Color"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], out.inputs["Surface"])
        return mat

    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (180, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    rough = float(ov.get("roughness", rec.get("roughness", 0.65 if st == "cute_clay" else 0.42)))
    metal = float(ov.get("metallic", rec.get("metallic", 0.0)))
    bump_amt = float(ov.get("bump", rec.get("bump", 0.035 if st != "game_ready" else 0.015)))
    noise_scale = float(ov.get("scale", rec.get("scale", 32.0)))

    # Single-pass 3-scale imperfection rig (macro noise + AO wear + micro bump; no duplicate AO nodes)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    tc.location = (-760, -120)
    vec_out = tc.outputs["Object"]
    if proj == "box":
        mapping = nt.nodes.new("ShaderNodeMapping")
        mapping.location = (-640, -140)
        bscale = float(ov.get("box_scale", 1.0))
        _set_input(mapping, "Scale", (bscale, bscale, bscale))
        nt.links.new(tc.outputs["Object"], mapping.inputs["Vector"])
        vec_out = mapping.outputs["Vector"]
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.location = (-520, -160)
    _set_input(noise, "Scale", noise_scale)
    _set_input(noise, "Detail", 6.0 if st == "photoreal" else 3.0)
    _set_input(noise, "Roughness", 0.58)
    nt.links.new(vec_out, noise.inputs["Vector"])

    if st in ("photoreal", "stylized", "cute_clay"):
        ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
        ao.samples = 4
        ao.location = (-360, 120)
        _set_input(ao, "Distance", 0.22)
        _set_input(ao, "Color", color)
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.location = (-100, 100)
        _set_input(mix, "Factor", 0.28 if st == "photoreal" else 0.16)
        mix.inputs[6].default_value = color
        nt.links.new(ao.outputs["AO"], mix.inputs[7])
        nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    else:
        _set_input(bsdf, "Base Color", color)

    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.location = (-220, -140)
    _set_input(mr, "To Min", max(0.02, rough - 0.06))
    _set_input(mr, "To Max", min(0.96, rough + 0.06))
    nt.links.new(noise.outputs["Fac"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], bsdf.inputs["Roughness"])

    if bump_amt > 0.0:
        bump = nt.nodes.new("ShaderNodeBump")
        bump.location = (-40, -280)
        _set_input(bump, "Strength", bump_amt)
        _set_input(bump, "Distance", 0.005)
        nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    _set_input(bsdf, "Metallic", metal)
    coat = float(ov.get("coat", rec.get("coat", 0.0)))
    if coat > 0.0:
        _set_input(bsdf, "Coat Weight", coat)
        _set_input(bsdf, "Coat Roughness", float(ov.get("coat_rough", rec.get("coat_rough", 0.05))))
    sss = float(ov.get("sss", rec.get("sss", 0.16 if st == "cute_clay" else 0.0)))
    if sss > 0.0:
        _set_input(bsdf, "Subsurface Weight", sss)
        _set_input(bsdf, "Subsurface Scale", 0.025)
    trans = float(ov.get("transmission", rec.get("transmission", 0.0)))
    if trans > 0.0:
        _set_input(bsdf, "Transmission Weight", trans)
        _set_input(bsdf, "IOR", float(ov.get("ior", rec.get("ior", 1.52))))
    em = float(ov.get("emission", rec.get("emission", 0.0)))
    if em > 0.0:
        em_col = _rgba(ov.get("emission_color") or rec.get("emission_color") or color)
        _set_input(bsdf, "Emission Color", em_col)
        _set_input(bsdf, "Emission Strength", em)
    alpha = ov.get("alpha", rec.get("alpha"))
    if alpha is not None:
        _set_input(bsdf, "Alpha", max(0.0, min(1.0, float(alpha))))
    aniso = ov.get("anisotropic", rec.get("anisotropic"))
    if aniso is not None:
        _set_input(bsdf, "Anisotropic", max(0.0, min(1.0, float(aniso))))

    textures = ov.get("textures") or {}
    if isinstance(textures, dict) and textures:
        import os
        tex_specs = (
            ("base_color", "Base Color", "sRGB", False, 240),
            ("roughness", "Roughness", "Non-Color", False, -60),
            ("metallic", "Metallic", "Non-Color", False, -260),
            ("emission", "Emission Color", "sRGB", False, 40),
            ("normal", "Normal", "Non-Color", True, -460),
        )
        for key, sock_name, cspace, is_norm, y_off in tex_specs:
            tpath = textures.get(key)
            if not tpath or not os.path.exists(str(tpath)):
                continue
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.location = (-520, y_off)
            img = bpy.data.images.load(os.path.abspath(str(tpath)), check_existing=True)
            try:
                img.colorspace_settings.name = cspace
            except Exception:
                pass
            tex.image = img
            if is_norm:
                nmap = nt.nodes.new("ShaderNodeNormalMap")
                nmap.location = (-220, y_off)
                nt.links.new(tex.outputs["Color"], nmap.inputs["Color"])
                nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
            elif bsdf.inputs.get(sock_name):
                nt.links.new(tex.outputs["Color"], bsdf.inputs[sock_name])
    return mat


def update_material(name, updates):
    """Non-destructively update Principled BSDF sockets on an existing material."""
    mat = bpy.data.materials.get(str(name or ""))
    if not mat:
        return {"ok": False, "code": "MATERIAL_NOT_FOUND", "error": f"Material not found: {name}"}
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not bsdf:
        return {"ok": False, "code": "NO_BSDF", "error": f"Material '{name}' has no Principled BSDF node."}
    keymap = {
        "base_color": "Base Color",
        "color": "Base Color",
        "metallic": "Metallic",
        "roughness": "Roughness",
        "coat": "Coat Weight",
        "coat_roughness": "Coat Roughness",
        "sss": "Subsurface Weight",
        "transmission": "Transmission Weight",
        "ior": "IOR",
        "alpha": "Alpha",
        "anisotropic": "Anisotropic",
        "emission_color": "Emission Color",
        "emission_strength": "Emission Strength",
    }
    updated = []
    for k, v in (updates or {}).items():
        sock_name = keymap.get(str(k).lower(), str(k))
        sock = bsdf.inputs.get(sock_name)
        if sock is None:
            continue
        if sock_name in ("Base Color", "Emission Color") and isinstance(v, (list, tuple)):
            rgba = _rgba(v)
            sock.default_value = rgba
            # Also propagate into upstream Mix / AmbientOcclusion nodes when Base Color is linked!
            if sock.is_linked and sock_name == "Base Color":
                src = sock.links[0].from_node
                if src.type == "MIX" and len(src.inputs) > 6:
                    src.inputs[6].default_value = rgba
                for node in nt.nodes:
                    if node.type == "AMBIENT_OCCLUSION" and node.inputs.get("Color"):
                        node.inputs["Color"].default_value = rgba
        elif sock_name == "Roughness" and sock.is_linked:
            r_val = float(v)
            sock.default_value = r_val
            src = sock.links[0].from_node
            if src.type == "MAP_RANGE":
                if src.inputs.get("To Min"):
                    src.inputs["To Min"].default_value = max(0.02, r_val - 0.04)
                if src.inputs.get("To Max"):
                    src.inputs["To Max"].default_value = min(0.98, r_val + 0.04)
        else:
            sock.default_value = v
        updated.append(sock_name)
    return {"ok": True, "material": mat.name, "updated_sockets": updated}


def add_inverted_hull_outline(obj, thickness=0.004, color=(0.02, 0.02, 0.03, 1.0)):
    """Classic clean anime/2D NPR inverted-hull outline using Solidify + flipped normals (idempotent)."""
    if not obj or obj.type != "MESH":
        return None
    mat = bpy.data.materials.get("ZInkOutlineMat")
    if mat is None:
        mat = bpy.data.materials.new("ZInkOutlineMat")
        mat.use_nodes = True
        mat.use_backface_culling = True
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf:
            _set_input(bsdf, "Base Color", _rgba(color))
            _set_input(bsdf, "Roughness", 1.0)
    if mat.name not in [m.name for m in obj.data.materials if m]:
        obj.data.materials.append(mat)
    idx = list(obj.data.materials).index(mat)
    mod = obj.modifiers.get("Z_InkOutline") or obj.modifiers.new("Z_InkOutline", "SOLIDIFY")
    mod.thickness = float(thickness)
    mod.offset = 1.0
    mod.use_flip_normals = True
    mod.material_offset = idx
    return mod


def assign_material(obj, mat):
    if not obj or obj.type != "MESH" or mat is None:
        return obj
    if len(obj.data.materials) == 0:
        obj.data.materials.append(mat)
    else:
        obj.data.materials[0] = mat
    return obj
