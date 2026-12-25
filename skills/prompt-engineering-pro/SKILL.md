---
name: prompt-engineering-pro
description: "High-precision technical prompt authoring grounded in verified Sakiro v2.0.0 docs, explicit invariants, and concise completion criteria. Use when: drafting agent/subagent prompts, release mission specs, system instructions, or optimizing existing prompts. Do NOT use when: executing code refactors directly (use sakiro-core-dev) or running runtime MCP calls (use sakiro-agent-ops)."
---

# Prompt Engineering Pro

## Stage 1: Trigger, Scope & Discovery

Use this skill when designing technical prompts, release missions, subagent briefs, or skill instructions that execute cleanly in minimal turns.

- If purpose, target runner (Gemini App Remote vs. Antigravity), references, or Definition of Done are missing, ask up to 3-4 short clarifying questions first (`blender_3d`, `roblox_studio`, `shunx_desktop`, `technical_mcp`, or `general`).

## Stage 2: Grounded Authoring Workflow

1. **Verify official docs & real code:** check actual APIs, Blender 5.x named sockets, ShunX ref syntax (`@s<snapId>:e<n>`), tool modes (`cloudflare` default 2-tool), flags, and file paths before writing constraints.
2. **Route by domain (zero fluff, zero decoration):**
   - **Blender 5.x HD (`BlenderEngine`):** metric scale, 3-tier detail, stage-gated gray clay blockout FIRST (`01_blockout_clay.blend` inspected in front/side/3Q before materials; forbid one-shot scripts stacking spheres/tubes for organic reference models; state honest base-mesh/Image-to-3D fallback for exact sculpted character clones), 34 composable ops (including `calibrate_camera`, `audit_likeness`, `measured_edit`, `params`, `scene_diff`, `inspect_node_graph`, `world_hdri_tune`, `diagnostic_orbit_capture`, `export_roundtrip_check`, `export_for_roblox`, `generate_lods`, `auto_split_roblox`, `validate_roblox_rig`), `audit_quality >= 85`, and `AgX` final render.
   - **Roblox Studio AAA:** depth over speed (NEVER pack 6 AAA pillars into one rushed non-stop run; require a Human Visual Stop-Gate after Milestone 1 city/hero-asset lookdev); ground in X/Twitter AAA references (`docs/RESEARCH_X_BLENDER_ROBLOX_40PLUS.md`); `roblox.status()` first; real Blender 5.x transfer (`request_permission_change` if `upload_directories` is empty, forbid `< 1,500` tri stubs, black `BackdropBlock` cubes, neon grids, and cylinder-disc puddles); forbid blind Luau `CFrame.Angles` animation guesses (use `generate_animation` / Blender FBX + visual playback check); verify audio `IsReady`/`TimeLength > 0` and server-authoritative anti-exploit checks.
   - **ShunX Desktop/Live Gaming:** `interactive_only: true`, versioned refs `@s<snapId>:e<n>`, perception before clicking, honest focus reporting.
   - **Technical / MCP:** Role & Runner, Hard Invariants, File Boundaries, Ordered Blocks, Verification & Report Schema.
3. Eliminate filler prose, decorative banners, emojis, fake precision, and vague "improve everything" instructions.

## Stage 3: Guardrails & Verification

- Put destructive boundaries (no `git push --force`, no killing active gateways, no secret leaks) in Hard Invariants.
- Isolate volatile values (versions, model names, counts) in clearly labeled blocks for easy maintenance.
- Require real execution evidence (`audit:all`, `validate-skills.mjs`, tests, exit codes) before declaring completion.

## Autoactualización de Skill

Al completar tareas relevantes en este dominio, actualiza este skill en estilo **ADD-first** (agrega hechos verificados, patrones de prompt nuevos y la fecha `YYYY-MM-DD`; evita borrar reglas activas sin reemplazo confirmado).
