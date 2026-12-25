# Research Report: 48 Verified X Posts + Official Blender 5.x & Roblox Creator Hub Docs

Date verified: `2026-12-25`
Navigation mode: Single sequential built-in browser tab, anti-bot pacing (`5-9 s` pauses, progressive human scroll, zero login walls, zero captchas, zero rate-limits).

## 1. Summary
- **Total real verified X posts:** **48** (`11` required seed URLs + `13` thread/author-discovered posts + `24` targeted expansion posts across Blender Vehicles, Blender Cities/LODs, Roblox UI, Roblox R15/R6 Anim, Roblox VFX, and Roblox AAA Opt/Luau).
- **Host-verified origin:** `https://x.com` (`blocked_origins: none`).

## 2. All 11 Seed URLs

| # | Author / Post URL | Category | Verified Technique Extracted | Concrete Application in Sakiro |
| :--- | :--- | :--- | :--- | :--- |
| 1 | [@toyxyz3](https://x.com/toyxyz3/status/2136214228696719781) | Blender Character | 3-view turnaround sheet + quad-loop facial topology (~8.2K verts / ~7.9K faces), stage-by-stage visual guidance | `load_reference`, `blender-hd-mastery` metric turnaround rules |
| 2 | [@ditherxyz](https://x.com/ditherxyz/status/2136229468687503637) | Blender Lookdev/MCP | Art-directed Blender MCP prompt: 4K-8K PBR, micro-displacement, AO, edge wear, wet reflections, foot IK, Cycles 256 + OIDN + AgX, iterative frame critique | `style_pipelines.py` 3-scale PBR + `audit_likeness`/`render_inspection` loops |
| 3 | [@gognaa](https://x.com/gognaa/status/2135435633418256684) | Rendering Pipeline | Universal AAA rendering upgrade: HDRI IBL, normal/roughness maps, contact shadows, atmospheric depth, tone mapping, TAA, perf preservation | `world_hdri_tune`, `lighting_setup`, Roblox `Lighting` presets |
| 4 | [@rodesignerai](https://x.com/rodesignerai/status/2135216160102846859) | Roblox UI | Radial/hexagonal skill tree `ScreenGui`, stat sidebar, lock/unlock progression states, coin cost badges | `ui-pro-domain.mjs` (`CanvasGroup`, `UIFlexItem`, modular HUD cards) |
| 5 | [@VantaSystems](https://x.com/VantaSystems/status/2134762239278133483) | Roblox Movement | Custom R6 movement controller (sprint, slide, vault, wall run, dive, cape glide) | `animation-rig-domain.mjs` R6 `Motor6D` & spring motion helpers |
| 6 | [@GeorgieVfx19481](https://x.com/GeorgieVfx19481/status/2134410269287690666) | Roblox VFX | `EditableMesh` vertex deformation for gravitational lensing / skybox distortion (superior to stacked `Glass` distortion) | `roblox-studio-pipeline` VFX guidance & `vfx-domain.mjs` mesh shockwaves |
| 7 | [@Nxght_Devv](https://x.com/Nxght_Devv/status/2136287508841308664) | Roblox Vehicles/AI | Wet reflective night lighting + **server-authoritative driving AI** (zero client AI math; client only interpolates state) | `aaa-world-domain.mjs` `scaffold_vehicle_replication` (`UnreliableRemoteEvent` + `BulkMoveTo`) |
| 8 | [@NAAGStudio](https://x.com/NAAGStudio/status/2134154847649968459) | Roblox VFX | Large-scale reverse-engineered VFX card presets (`ParticleEmitter` + `Beam` combat/anime layers) | `vfx-domain.mjs` `create_vfx_layer_stack` + object pooling |
| 9 | [@danie262kd](https://x.com/danie262kd/status/2135383999786754386) | Roblox Terrain/Perf | Real-time deformable sand/snow/dirt surfaces optimized for populated servers | `roblox-performance` spatial chunking guidance |
| 10 | [@dylxnwins](https://x.com/dylxnwins/status/2135677716653568469) | Roblox UI | Custom animated `ProximityPromptService` UI presets (*Chunky*, *Simple*, *Bubble*) | `ui-pro-domain.mjs` `scaffold_ui_motion_module` |
| 11 | [@Yrizev](https://x.com/Yrizev/status/2134217092195074453) | Roblox R6 Anim | Open-sourced R6 locomotion pack with paired `.rbxm` + Blender `.blend` source rigs | `animation-rig-domain.mjs` R6/R15 parity + `roblox_export.py` rig validator |

## 3. Related Posts from Seed Authors (12-24)

| # | Author / Post URL | Category | Verified Technique Extracted |
| :--- | :--- | :--- | :--- |
| 12 | [@ditherxyz](https://x.com/ditherxyz/status/2135843391292510690) | Blender Cities/MCP | Pinned Claude + Blender guide: Python-driven rainy Tokyo street (1.3M polys, water droplets) |
| 13 | [@ditherxyz](https://x.com/ditherxyz/status/2136592373270344021) | Blender Character/MCP | Procedural sculpting, fur strands, fabric folds via multi-pass MCP prompt |
| 14 | [@toyxyz3](https://x.com/toyxyz3/status/2136497813542633671) | Blender Mocap | Vive 11p tracker mocap vs Flowhmr AI mocap side-by-side comparison |
| 15 | [@toyxyz3](https://x.com/toyxyz3/status/1630273740692140037) | Blender Rigging | OpenPose-style bone rig with Depth + Canny + Landmark + MediaPipeFace |
| 16 | [@GeorgieVfx19481](https://x.com/GeorgieVfx19481/status/2125096943039005163) | Roblox VFX | Wormhole travel VFX in Roblox |
| 17 | [@GeorgieVfx19481](https://x.com/GeorgieVfx19481/status/2065232366537175469) | Roblox VFX | Open-sourced black hole VFX |
| 18 | [@NAAGStudio](https://x.com/NAAGStudio/status/2134154737406603280) | Roblox VFX | Reverse-engineering 12,100 Roblox effects from 579 gameplay videos |
| 19 | [@NAAGStudio](https://x.com/NAAGStudio/status/2133255632757129668) | Roblox UX/Growth | Thumbnail QPTR study across 7,882 Roblox thumbnails |
| 20 | [@rodesignerai](https://x.com/rodesignerai/status/2136371386600030459) | Roblox UI/3D | 3D card pack opening with animated creatures exiting cards |
| 21 | [@rodesignerai](https://x.com/rodesignerai/status/2136461969204916484) | Roblox Cinematics | In-engine short film blending 32+ Roblox renders per frame |
| 22 | [@VantaSystems](https://x.com/VantaSystems/status/2135478938684059952) | Roblox UI | Radial weapon wheel, focus mode, stats & minimap (*Wanted Kit*) |
| 23 | [@Yrizev](https://x.com/Yrizev/status/2114321430833926562) | Roblox R6 Anim | R6 combat & heavy-metal animation showcase |
| 24 | [@Yrizev](https://x.com/Yrizev/status/2110953648205541870) | Roblox R6 Anim | R6 combat/action animation reel |

## 4. Curated Expansion Posts (25-48)

| # | Author / Post URL | Category | Verified Technique Extracted |
| :--- | :--- | :--- | :--- |
| 25 | [@shmopixbzn](https://x.com/shmopixbzn/status/2126823979008610332) | Blender Vehicles | Procedural `bpy` BMW X6M from 4 refs: 44 boolean cuts, 17 real panel gaps, carbon kit, lit LEDs, 23" wheels (rebuilds in 2s) |
| 26 | [@Story91_](https://x.com/Story91_/status/2131362350699872724) | Blender Vehicles | Original game-ready Blender racing cars exported for drift physics |
| 27 | [@sachoslks](https://x.com/sachoslks/status/2130826609611755789) | Blender Vehicles | Clean stylized starter-car body silhouette workflow for game engines |
| 28 | [@louszbd](https://x.com/louszbd/status/2093329203387343224) | Blender Vehicles | Scripted multi-car automotive museum showcase lighting & staging |
| 29 | [@Promixyz](https://x.com/Promixyz/status/2123734453486842008) | Blender Vehicles | 12-skill hard-surface roadmap: curves/subsurf, precision internals, open-hood engine bay, PBR layering |
| 30 | [@chirovisuals](https://x.com/chirovisuals/status/2104548658171834749) | Blender Cities/LODs | Procedural buildings via Geometry Nodes wrapped in live city lighting/cameras |
| 31 | [@80Level](https://x.com/80Level/status/1549484221026238466) | Blender Cities/LODs | **Buildify** modular Geometry Nodes building library (footprint-driven facades) |
| 32 | [@CamilaQuirinoMH](https://x.com/CamilaQuirinoMH/status/2133112342737010818) | Blender Cities/LODs | **Blosm** OSM city import + `bpy`/GeoNodes facade generators, roof props, street furniture, tree scattering |
| 33 | [@MJV3D](https://x.com/MJV3D/status/2133496061255897408) | Blender Cities/LODs | Blender 5.3 Geometry Nodes guide simulation with self-collision |
| 34 | [@specoolar](https://x.com/specoolar/status/1591068894114238464) | Blender Cities/LODs | Custom Geometry Nodes simulation solver generating procedural curve trails |
| 35 | [@cusersvns](https://x.com/cusersvns/status/2113989938043834370) | Roblox UI | Dynamic curved `ScrollingFrame` item layouts |
| 36 | [@Zac1kio](https://x.com/Zac1kio/status/1960429790973808735) | Roblox UI | In-Studio UI importer (`Blob. Canvas`) with smooth animated onboarding |
| 37 | [@Simoon67](https://x.com/Simoon67/status/2079240431498563870) | Roblox UI | Persona-style snappy multi-layer menu transitions & angled typography |
| 38 | [@mortaluiux](https://x.com/mortaluiux/status/2127742989586100644) | Roblox UI | Animated Settings `ScreenGui` with interactive toggles, sliders, category tabs |
| 39 | [@YorusDevs](https://x.com/YorusDevs/status/2136383550706336016) | Roblox R15/R6 Anim | Cross-rig animation retargeting across R15, R6, and Unreal mannequin |
| 40 | [@JohnKlerAI](https://x.com/JohnKlerAI/status/2109369651843018844) | Roblox R15/R6 Anim | Local video-to-R15 pose tracking preserving foot planting |
| 41 | [@offmozi](https://x.com/offmozi/status/2135726954401910886) | Roblox R15/R6 Anim | Side-by-side R15 & R6 locomotion parity packs |
| 42 | [@NovaAnimated](https://x.com/NovaAnimated/status/2076095362721595411) | Roblox R15/R6 Anim | Standard R15 locomotion + Dynamic Head facial rig animations |
| 43 | [@Nibade57](https://x.com/Nibade57/status/2134462408349409378) | Roblox AAA Opt/Luau | Real-time `EditableImage` + **Parallel Luau** sustaining 40-60 FPS |
| 44 | [@froredion](https://x.com/froredion/status/2009267917838287301) | Roblox AAA Opt/Luau | **2,000+ NPCs** optimized with MicroProfiler budgeting (reduced CPU & replication) |
| 45 | [@DanielM00512725](https://x.com/DanielM00512725/status/2129352518597824748) | Roblox AAA Opt/Luau | `EditableMesh` spatial chunking (high subdivision only on player's active chunk) |
| 46 | [@iimedd_](https://x.com/iimedd_/status/1960544666958348465) | Roblox AAA Opt/Luau | `SerializationService` + `EditableMesh` custom `MeshPart` collision hull inspection |
| 47 | [@s7dev](https://x.com/s7dev/status/2136116924446921083) | Roblox AAA Opt/Luau | Smooth custom Roblox vehicle chassis physics (suspension & steering) |
| 48 | [@02bbq](https://x.com/02bbq/status/2135682994971242718) | Roblox VFX | `EditableMesh` dynamic combat weapon trails with manual runtime optimization |

## 5. Official Documentation Verification Checklist (`2026-12-25`)

### Roblox Creator Hub
- [x] **MeshPart triangle limit:** `20,000` hard max per MeshPart (`10,000` recommended for general assets, `4,000` UGC rigid accessories).
- [x] **SurfaceAppearance PBR:** ColorMap (RGB 24-bit), NormalMap (RGB 24-bit **OpenGL** tangent space), RoughnessMap (8-bit grayscale), MetalnessMap (8-bit grayscale), single UV set `0..1`, `4096x4096` hard max (`<= 1024x1024` recommended for mobile/city props).
- [x] **CollisionFidelity:** `Box` (background props), `Hull` (convex shells/chassis/facades), `Default`, `PreciseConvexDecomposition` (use sparingly), `Tunable`.
- [x] **RenderFidelity:** `Automatic` | `Performance` | `Precise`.
- [x] **StreamingEnabled & ModelStreamingMode:** `StreamingMinRadius`, `StreamingTargetRadius`, `StreamOutBehavior`; modes `Default`, `Atomic`, `Persistent`, `PersistentPerPlayer`, `Nonatomic`.
- [x] **Luau `--!strict` & New Type Solver:** `export type`, strict narrowing, minimal `::` casts.
- [x] **Parallel Luau:** `Actor` isolation, `task.desynchronize()` / `task.synchronize()`, `ConnectParallel`, never `require()` in parallel phase.
- [x] **High-frequency replication & transforms:** `UnreliableRemoteEvent` (non-critical state only, client interpolation) + `workspace:BulkMoveTo(parts, cframes, mode)`.
- [x] **Animation R15 & R6:** `IKControl` (procedural foot/hand/head IK), `CurveAnimation`, `KeyframeSequence`, `Motor6D`.
- [x] **VFX:** `ParticleEmitter` with `FlipbookLayout` (`Grid2x2`, `Grid4x4`, `Grid8x8`, `Custom` + `FlipbookSizeX`/`FlipbookSizeY`), `Beam`, `Trail`, `Highlight`, `EditableMesh`.
- [x] **Responsive UI:** `UIFlexItem` / `UIListLayout` / `UIGridLayout`, `CanvasGroup` (unified alpha/tint/scale layer).

### Blender 5.x Python API (`Blender 5.3.1` installed locally)
- [x] **Principled BSDF sockets by name ONLY (never indices):** `Base Color`, `Subsurface Weight`, `Metallic`, `Specular IOR Level`, `Roughness`, `Sheen Weight`, `Coat Weight`, `Coat Roughness`, `IOR`, `Transmission Weight`, `Emission Color`, `Emission Strength`, `Alpha`, `Normal`, `Tangent`.
- [x] **Deprecated APIs avoided:** never assign `mesh.use_auto_smooth`; use `AgX` / `Standard` view transform and `CYCLES` / `BLENDER_EEVEE`.
- [x] **Roblox Export:** FBX (`apply_scale_options='FBX_SCALE_UNITS'`, `add_leaf_bones=False`, `path_mode='COPY'`, `embed_textures=True`) for rigs/animations; glTF 2.0 `.glb` (`+Y Up`, `+Z Forward`, applied transforms) for static PBR props.
