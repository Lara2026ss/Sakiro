---
name: blender-hd-mastery
description: "Composable non-preset Blender 5.x authoring engine (BlenderEngine: 34 ops including export_for_roblox, generate_lods, auto_split_roblox, validate_roblox_rig, calibrate_camera, audit_likeness, measured_edit with auto-rollback, params registry, scene_diff, inspect_node_graph, world_hdri_tune, diagnostic_orbit_capture, export_roundtrip_check, bmesh editing, and audit_quality >= 85). Use when: creating, editing, matching a reference image, sculpting vehicles/modular cities, dither/NPR shaders, lighting, rigging, animating, auditing, or exporting to Roblox Studio. Do NOT use when: editing non-3D code (use sakiro-agent-ops) or Remotion videos (use video-director-studio)."
---

# Blender HD Mastery (v2.2.0 - 34 Composable Ops + Stage-Gated Reference Loop)

## Stage 1: Trigger, Scope & Blender 5.x Hard Invariants

Use this skill for every 3D modeling, lookdev, reference reconstruction, rigging, animation, quality audit, or export task in Blender 5.x via Sakiro (`BlenderEngine.*`, backed by `studio/scripts/blender_engine/`).

- **Strict Blender 5.x API:** reference `Principled BSDF` sockets by name only; never use deprecated `mesh.use_auto_smooth`; use `AgX` view transform, `CYCLES`, and `BLENDER_EEVEE`.
- **No preset shortcuts:** never ship raw un-beveled cubes, single-primitive placeholders, flat plastic shaders (unless `npr_2d`), or floating parts (`gap_mm > 2.0`).
- **Metric lock first:** define `W x D x H` (m/cm/mm, forward `-Y`, base at `Z = 0.0`) before creating geometry.
- **Single heavy job:** iterate with `BLENDER_EEVEE` inspection sheets and run bounded `CYCLES` + OIDN only for `render_final`.

## Stage 2: 26-Op Composable Stage Pipeline (`BlenderEngine`)

1. **Workspace & diffing:** `session_init` -> versioned `.blend` stages + collections (`Reference`, `Blockout`, `Primary`, `Secondary`, `Tertiary`, `Rig`, `Lighting`, `Cameras`); `checkpoint` / `rollback` for recovery; `scene_diff` to verify exact deltas between revisions.
2. **Blueprint & primary massing:** `set_blueprint` / `load_reference` -> `mesh_create` / `mesh_edit` in gray clay (`blockout_clay`).
3. **Secondary/tertiary polish & alignment:** `add_layer_detail`, `modifier_stack` (`BEVEL`, `SUBSURF`, `SOLIDIFY`, `SHRINKWRAP`, `MIRROR`, `ARRAY`, `REMESH`, `WEIGHTED_NORMAL`), `assembly_align`, `measure_assembly` (`gap_mm <= 2.0`).
4. **Lookdev & world inspection:** `material_build`, `inspect_node_graph` (verify shader socket wiring and PBR links), `toon_outline`, `lighting_setup`, `world_hdri_tune` (balance HDRI strength, rotation, and background exposure).
5. **Diagnostics & quality gate:** `render_inspection` (`clay_2x2` / `shaded_2x2`), `diagnostic_orbit_capture` (multi-angle orbit verification), and `audit_quality` (resolve Top-5 artificial cues until `passed: true` and `score >= 85`).
6. **Rig, motion & export:** `rig_setup`, `animate_object`, `animate_camera` (`orbit`, `push_in`, `walkthrough`), `render_final` (`AgX`), `export_asset` (`.glb`/`.fbx`/`.obj`), and `export_roundtrip_check` (re-import check verifying scale, normals, and manifold integrity).

## Stage 3: Verification & Recovery

- Always visually inspect rendered previews (`read_file` locally, metrics + paths remotely) before declaring completion.
- Use `scene_diff` and `export_roundtrip_check` before handing exported assets to `roblox-studio-pipeline` or external engines.

## Stage 4: Mandatory Stage-Gated Reference-Matching Loop (No Tubes, No Rushing!)

Whenever the user supplies reference images or asks to match/improve any 3D model:

1. **No rushed one-shot scripts or stacked tubes/spheres:** NEVER write a monolithic script stacking UV spheres, cones, or loose tubular blades (`Subsurf` pillows) to imitate a continuous sculpted character or hero prop.
   - For **organic / character / stylized** assets: build a **continuous base mesh** (direct polygon extrusion + loop-cuts, or Voxel Remesh + Smooth fusion) so head, cheeks, hair/quills, and limbs have no balloon seam artifacts.
   - For **hard-surface / vehicles / architecture**: use continuous cross-section lofting, `BEVEL`, `WEIGHTED_NORMAL`, and real recessed seams/panels.
2. **Clay blockout gate first (`01_blockout_clay.blend`, zero materials):**
   - Build only primary silhouette proportions across ALL supplied reference angles (front, side, 3/4, back).
   - Render neutral gray-clay previews (front, side, 3/4) with no floor/FX and inspect them with `read_file`. Do NOT advance to secondary details, textures, or materials until the clay silhouette matches cleanly.
3. **Calibrate camera & baseline likeness score:** run `calibrate_camera` against the reference image so renders use the exact winning `(azimuth_deg, elevation_deg)` saved in `camera_calibration.json`. Then run `audit_likeness` (Silhouette IoU `45%`, Aspect `15%`, Color `25%`, 4-band zone profile `15%`). Do **not** rely solely on `audit_quality` (which only checks topology/UVs, not visual likeness).
4. **Incremental edits with auto-rollback:** apply **one targeted change at a time** via `measured_edit` (`update_material`, `mesh_edit`, `modifier_stack`, or `object_transform`) over the existing `.blend`. Never regenerate the entire script from scratch just to tweak eyes, shoes, or color. `measured_edit` keeps the edit only when likeness improves and automatically rolls back on regressions.
5. **Named parameters:** store tweakable dimensions/colors in `params` (`params.json`, e.g. `eye.arch_height`, `quill_upper.length`, `mat.blue_hex`) so edits remain small and repeatable.
6. **Honest procedural ceiling check:** if an exact clone of a manually sculpted organic character still shows seam/proportion mismatches after 2 gray-clay passes, stop looping (`v10..v30`) and tell the user clearly to start from a real base mesh or Image-to-3D `.glb`/`.fbx` and use Blender 5.x for topology cleanup, proportions, PBR materials, rigging, and Roblox export.
7. **Dual exit gate:** require BOTH `audit_quality` (`passed: true`, `score >= 85`, `non_manifold == 0`) AND `audit_likeness` (improving trend + multi-angle visual comparison across front/side/3Q).

## Autoactualización de Skill

Al completar tareas relevantes en este dominio, actualiza este skill en estilo **ADD-first** (agrega hechos verificados, ops nuevas de `BlenderEngine` y la fecha `YYYY-MM-DD`; evita borrar reglas activas sin reemplazo confirmado).

- **2026-12-25 (Python Engine & Daemon Upgrade):**
  - `studio/scripts/blender_engine/geometry_ops.py`: `select_elements_semantic` (`VERT`/`EDGE`/`FACE`: `all`, `indices`, `by_bounds`, `by_z_band`, `by_boundary`, `by_sharp_angle`, `by_material_index`, `by_normal`), `world_bbox(evaluated=True)`, `apply_modifiers` con reporte por modificador (sin silenciar errores), protección `shape_keys` y copia automática de `obj.data` multi-usuario, `try/finally: bm.free()`, y ops nuevas en `apply_mesh_edit`: `crease_edges`, `bridge_loops`, `smooth`, `symmetrize`, `bisect_plane`, `delete_geometry`, `proportional_move`, `origin_to_bottom`, `scale_to_dims`, `set_vertices`. `configure_modifier` ampliado con `WELD`, `SMOOTH`, `SCREW`, `SIMPLE_DEFORM`, `TRIANGULATE`, `angle_deg`/`profile` en `BEVEL` y `solver="EXACT"` en `BOOLEAN`.
  - `studio/scripts/blender_engine/session_manager.py`: `list_checkpoints`, `inspect_object`, `snapshot_scene`/`scene_diff` extendidos (edges/faces/dims/modifiers/materials/parent), e `inspect_node_graph` con stops de `ColorRamp` y metadata de `TEX_IMAGE`.
  - `studio/scripts/blender_engine/style_pipelines.py`: `update_material` no destructivo (busca `BSDF_PRINCIPLED` por tipo), carga de `textures` (`base_color`/`roughness`/`metallic`/`emission`/`normal` con colorspace `sRGB`/`Non-Color`), `alpha`/`anisotropic`/`emission_color`, e idempotencia de `Z_InkOutline`.
  - `studio/scripts/blender_engine/lighting_render.py`: `setup_lighting` reemplaza luces `ZKeyLight`/`ZFillLight`/`ZRimLight` existentes en vez de duplicarlas; `tune_world_hdri` soporta carga directa de `hdri_path`.
  - `studio/scripts/blender_pro/model_session.py`: búsqueda de `BSDF_PRINCIPLED` por tipo, modificadores ampliados (`WEIGHTED_NORMAL`, `REMESH`, `SCREW`, `SIMPLE_DEFORM`, `TRIANGULATE`), selectores `sharp_angle_deg`/`boundary`/`z_band` y ops `crease`/`symmetrize`/`bisect_plane`.
  - `studio/blender/zulvako_blender_daemon.py`: fix del no-op en `origin_to_bottom`, `clamp_overlap=True` y `try/finally: bm.free()` en `edit_mesh`/`sculpt_brush_stroke`, `solver="EXACT"` + conteo `non_manifold_edges` en `boolean_op`, e inyección de `Matrix`, `Quaternion`, `scene`, `sm/go/sp/rac/lr/qa` + `undo_push` y `duration_ms` en `execute_python`.
  - Verificación real: `py_compile` (`6/6 OK`) y `tests/blender-v2-engine.test.mjs` + `tests/blender-model-workflow.test.mjs` (`5/5 PASS`).
- **2026-12-25 (Measured Reference-Matching Loop - 30 Ops):**
  - Nuevo `studio/scripts/blender_engine/reference_matcher.py`: `load_ref_mask_and_rgb`, `render_subject_view`, `compute_likeness_metrics` (IoU `45%` + aspecto `15%` + color `25%` + 4 zonas `15%` + mapa ASCII + panel PNG 3-en-1), `calibrate_camera_from_reference` (`camera_calibration.json`), `audit_likeness` (`likeness_history.json`) y `apply_measured_edit` (backup -> edit incremental -> re-medir -> aceptar o rollback automático).
  - `session_manager.py`: `load_params` / `set_params` (`params.json`).
  - Nuevas ops en `BlenderEngine` (`26 -> 30`): `calibrate_camera`, `audit_likeness`, `measured_edit` y `params`.
  - Mejoras verificadas en producción (`2026-12-25`): `reference_matcher.py` ahora aísla el sujeto en fotos con fondos/sombras grises usando `center_component` (descarta losas y sombras proyectadas); `style_pipelines.py::update_material()` propaga `base_color` a nodos `MIX`/`AMBIENT_OCCLUSION` enlazados y `roughness` a `MAP_RANGE`.
- **2026-12-25 (Phase 3 - 34 Ops + Roblox Export/LOD Pipeline + X Research):**
  - `src/plus/blender-engine.mjs` modularizado en barrel (47 LOC) sobre `core-ops.mjs`, `lookdev-export-ops.mjs` y `reference-ops.mjs` (`<= 308 LOC`).
  - Nuevo `studio/scripts/blender_engine/roblox_export.py`: `auto_split_for_roblox` (`<= 10,000` tris rec / `20,000` cap Roblox), `generate_lod_chain` (`LOD0`/`LOD1`/`LOD2` con `DECIMATE` + `WEIGHTED_NORMAL`, sin `use_auto_smooth`), `validate_roblox_rig` (R15/R6), `prepare_pbr_textures_for_roblox` (`SurfaceAppearance` OpenGL normals, `<= 1024` rec / `4096` cap) y `export_for_roblox` (`1 stud = 0.28 m`, FBX `FBX_SCALE_UNITS` sin leaf bones o GLB `+Y Up`).
  - `geometry_ops.py`: primitivas componibles `loft_body_panel`, `add_panel_gap_seam` (paneles/seams automotrices) y `create_modular_grid_kit` (arquitectura urbana `3.0-3.6 m/piso` con ventanas empotradas, pilastras y cornisas).
  - `style_pipelines.py`: `dither_npr` (`ShaderToRGB` + noise dither + `ColorRamp`), recetas automotrices (`car_paint_clearcoat`, `automotive_glass` `IOR 1.52`, `headlight_optic`, `tire_rubber`, `brake_caliper_metal`) y urbanas (`urban_concrete_ao`, `facade_plaster_wear`).
  - Nuevas ops (`30 -> 34`): `generate_lods`, `auto_split_roblox`, `validate_roblox_rig`, `export_for_roblox` (también en `blender.*` facade).
  - Verificación real Blender 5.3.1 headless: fachada modular sin preset `audit_quality=100/100`, `LOD0=3300/LOD1=1484/LOD2=558`, `roundtrip_check passed=true`. Referencia: `docs/RESEARCH_X_BLENDER_ROBLOX_40PLUS.md` (48 posts verificados).
- **2026-12-26 (Python-First Facades `blender.py` / `blender.verify` + Clarification Gate):**
  - Prefer pure Python `bpy`/`bmesh` authoring via `blender.py(code, { blend_path, audit: true, preview: true })` and `blender.verify(modelPath)` (single-call `auditQuality` + 2x2 preview) instead of legacy preset generators (`quick_model`, `Commercial3D.*`).
  - When a user brief or reference image lacks dimensions, style, or target engine, clarify briefly (`/grill-me` or 2-4 concrete questions) before generating geometry.
  - Studio automotive lookdev standard (from X references): separate body panels with `2-4 mm` seams, dark reflective cyclorama floor (`Roughness 0.15-0.25`), overhead strip/rim `AREA` lights, `AgX`, and multi-pass visual inspection.
