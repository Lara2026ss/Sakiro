---
name: roblox-studio-pipeline
description: "Roblox Studio MCP control (roblox.*) and BlenderEngine HD to Roblox asset export/roundtrip pipeline. Use when: inspecting Studio status, editing Luau scripts, managing instances, running playtests, or exporting manifold GLB/FBX assets scaled for Roblox. Do NOT use when: playing Roblox via GUI/mouse (use shunx-desktop-hud) or rendering standalone non-Roblox 3D scenes (use blender-hd-mastery)."
---

# Roblox Studio Pipeline

## Stage 1: Trigger, Scope & Connectivity Rule

Use this skill for Roblox Studio automation via `roblox.*` inside Sakiro `execute` and for transferring validated Blender 5.x models into Roblox-ready `.glb` / `.fbx` meshes.

- Always confirm live Studio connectivity first with `await roblox.status()`. If Studio is closed, report `connected: false` cleanly without retry loops.

## Stage 2: Studio & Asset Pipeline

1. **Studio DataModel operations:**
   - `await roblox.listInstances({ ... })`
   - `await roblox.getScript({ ... })` / `await roblox.setScript({ ... })`
   - `await roblox.execute("...", opts)`
   - `await roblox.playtest({ ... })`
2. **Blender 5.x HD to Roblox export:**
   - Validate in `blender-hd-mastery` first (`audit_quality` -> `score >= 85`, `non_manifold === 0`, `gap_mm <= 2.0`).
   - Run `export_asset` / `blender.export(blendPath, { format: "glb", output_path, roblox_scale: true, decimate })`.
   - Confirm scale, normals, and UVs with `export_roundtrip_check` before importing into Studio.
3. Keep meshes manifold, UV-unwrapped, and within target game triangle budgets.

## Stage 3: Guardrails & Verification

- Never hardcode local user directory paths in Luau scripts or pipeline configs.
- Check `roblox.status()` before mutating the Studio DataModel.
- **Anti-Stub & Real Transfer Gate:** Never export a throwaway `< 1,500` tri hero kit to disk and silently replace cities with black `BackdropBlock` boxes or asphalt puddles with flat cylinders. Check `get_permissions`; if `upload_directories` is empty, call `request_permission_change` so verified Blender `.glb`/`.fbx` + PBR `SurfaceAppearance` assets actually import into Studio.
- **Depth Over Speed & Animation/Audio Hygiene:** Never rush all AAA pillars in one pass; pause for visual `screen_capture` verification after environment + hero asset import. Do not guess complex R15/R6 animations with hundreds of raw `CFrame.Angles` in Luau (use `generate_animation`, Blender FBX `validate_roblox_rig`, or verified assets + playback inspection). Verify audio IDs (`IsReady` / `TimeLength > 0`) in playtest.
- Verify every exported `.glb` / `.fbx` exists, is non-empty, and passed `export_roundtrip_check`.

## Autoactualización de Skill

Al completar tareas relevantes en este dominio, actualiza este skill en estilo **ADD-first** (agrega hechos verificados, APIs de Studio nuevas y la fecha `YYYY-MM-DD`; evita borrar reglas activas sin reemplazo confirmado).

- **2026-12-25 (Phase 4 - AAA Domains, Human Luau & Official Creator Hub Specs):**
  - Estandar obligatorio Luau humano (`--!strict`): cero banners o categorias estilo IA (`-- === SERVICES ===`, `-- #region`, `-- Category`, `-- [CONSTANTS]`), cero APIs deprecadas (`wait`, `spawn`, `delay`, `BodyVelocity`), desconexion limpia de `RBXScriptConnection`. Validador: `Luau.validate_human_style` (`studio/src/domains/roblox-core/luau-human-validator.mjs`).
  - **Importador Blender -> Roblox:** `World.import_blender_package` y `Pipeline.import_blender_package` leen el manifiesto de `blender.exportForRoblox`, configuran `SurfaceAppearance` PBR (OpenGL normals, `<= 1024` rec / `4096` max), `CollisionFidelity` por rol (`Box`/`Hull`/`PreciseConvexDecomposition`), `RenderFidelity`, desactivan `CanTouch`/`CanQuery` en mallas decorativas y fijan `ModelStreamingMode`.
  - **VFX en capas (`Effects`):** `create_vfx_layer_stack` (`FlipbookLayout` / `FlipbookSizeX` / `FlipbookSizeY`, `Beam`, `Trail`, `Highlight`, `PointLight`) y `scaffold_vfx_pool_module` (pooling y distance-culling).
  - **Animaciones R15/R6 (`Rig`):** `create_keyframe_sequence` (R15 15 partes y R6 6 partes `Motor6D`), `setup_ik_control` (`IKControl`), `scaffold_spring_motion_module`.
  - **UI responsiva (`UI`):** `create_flex_container` (`UIFlexItem`/`UIListLayout`), `create_canvas_group_card` (`CanvasGroup` + `UICorner` + `UIStroke`), `scaffold_ui_motion_module`.
  - **Mundos/Autos AAA (`World`/`Playtest`):** `configure_streaming_world` (`StreamingEnabled`), `scaffold_vehicle_replication` (`UnreliableRemoteEvent` + `workspace:BulkMoveTo`, server-authoritative), `scaffold_parallel_actor_pool` (`Actor` + `task.desynchronize()` / `task.synchronize()`, sin `require()` en fase paralela), `audit_place_performance`.
- **2026-12-25 (60-Post X Research Part 2 + Urban/Interior/Tactical Subskills):**
  - Catalogo adicional en `docs/RESEARCH_X_ROBLOX_AAA_60PLUS_PART2.md` (total 108 posts X verificados): ciudades extensas/metro/puentes, interiores densos, animaciones de puerta de auto/escalera con IK, `WindShake`/rocas Blender/pasto reactivo, acustica por zona y armas/equipos tacticos.
  - Verificacion de colisiones obligatoria en marcos de puerta, esquinas (`Mod_CornerChamfer`), ventanas rompibles trepables y escaleras colocables; extender siempre `Terrain:FillBlock` para evitar bordes de mar/losas flotantes.
