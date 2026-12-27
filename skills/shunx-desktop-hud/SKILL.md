---
name: shunx-desktop-hud
description: "ShunX (SakiroShunX.exe) Windows semantic perception (shunx.*/desktop.*, shunx_run/see/act/service, interactive_only, versioned @s<snapId>:e<n> refs), fast UI/game automation, and 75 FPS compact HUD (FramePacer75Hz, DIBSectionSurface, BurstSuppressor, GeminiHudController vs AgyHudController). Use when: inspecting or controlling Windows apps/games, toggling ShunX HUD/audio, or maintaining services/shunx-service/. Do NOT use when: automating Chrome/Edge DOM (use browser-cdp-automation) or editing source files (use sakiro-agent-ops)."
---

# ShunX Desktop & 75 FPS Compact HUD (v2.0.0)

## Stage 1: Trigger, Scope & Surface Map

Use this skill for Windows desktop perception, background/foreground UI and game automation, and maintenance of **ShunX** (`services/shunx-service/SakiroShunX.csproj`, output `SakiroShunX.exe`).

- **MCP surface:** `shunx.*` / `desktop.*` inside `execute` (`shunx_run`, `shunx_see`, `shunx_act`, `shunx_service`).
- **HUD architecture (`services/shunx-service/Overlay/`):**
  - `FramePacer75Hz.cs`: smooth 75 FPS animation pacing with zero idle spin (`0%` CPU when hidden).
  - `DIBSectionSurface.cs`: direct layered Win32 surface rendering (no WPF, no WebView2).
  - `BurstSuppressor.cs`: coalesces rapid status updates to eliminate visual flicker.
  - `GeminiHudController.cs`: displays clean `"Trabajando..."` state (zero trailing `:`) for Gemini App sessions.
  - `AgyHudController.cs`: zero-noise mode, hidden unless a checklist or subagent run is active, renders vector `✓` completion glyphs.

## Stage 2: Semantic Perception & Action Pipeline

1. **See first (`interactive_only` + versioned refs):**

```js
const view = await desktop.understand({ interactive_only: true, max_elements: 60 });
// Returns window, cursor, spatial zones, and versioned refs like @s12:e4
await desktop.click({ target: "@s12:e4" });
```

   If a snapshot expires after UI change, re-call `desktop.understand` (or `shunx_see`) and use the fresh `@s<snapId>:e<n>` ref instead of guessing stale coordinates.
2. **Additional perception:** `desktop.windows()`, `desktop.ocr({ preset: "default" | "pixel_hud" | "minecraft_f3" })`, `desktop.captureScreen({ format: "jpeg", max_width: 960 })`, `desktop.mouse.pos()`.
3. **Burst & Unicode actions:**
   - `await pulse([{ verb: "attach", window_title: "..." }, { verb: "click_text", text: "..." }, { verb: "read" }])`
   - `await desktop.pastePrompt({ window: "Antigravity", text: "...", submit: false, restore_clipboard: true })`
4. **Live games (LWJGL/DirectX/RawInput):** `desktop.game.observe`, `desktop.game.actAndObserve`, `desktop.watch`, and `desktop.game.{click,place,mine,press,holdKey,hudRead,scanGrid,scan360,turnDeg,turnTo}`.
5. **HUD control:** `await desktop.hud({ action: "status" | "on" | "off" | "toggle" | "sound_on" | "sound_off" })` or global hotkey `Ctrl+Alt+Shift+P` / system tray `TrayKillSwitch.cs`.

## Stage 3: Guardrails & Verification

- Keep `WS_EX_LAYERED`, `WS_EX_TOPMOST`, `WS_EX_NOACTIVATE`, `WDA_EXCLUDEFROMCAPTURE`, `Esc` kill-switch, and `0%` CPU when hidden.
- Never add WPF or WebView2 dependencies to `SakiroShunX.csproj`.
- Never force-click through lost focus in `pastePrompt`; report `FOCUS_FAILED` or `unverified` honestly.
- Always confirm `SakiroShunX.exe` health after rebuilds (`shunx_service` or `desktop.hud({ action: "status" })`).

## Autoactualización de Skill

Al completar tareas relevantes en este dominio, actualiza este skill en estilo **ADD-first** (agrega hechos verificados, refs/ops nuevas y la fecha `YYYY-MM-DD`; evita borrar reglas activas sin reemplazo confirmado).

- **2026-12-25 (v2.1.0 Headless-Only - HUD, Icons & Sounds Removed):**
  - Eliminados por completo los 13 archivos de overlay/HUD/watchers/tray en `services/shunx-service/Overlay/` (solo se conserva `PulseConfigManager.cs` con `HudEnabled=false` y `HudSoundEnabled=false` forzados) y las 141 piezas de assets (`Assets/icons/`, `Assets/icons3d/`, `Assets/sounds/`).
  - `Program.cs`, `BackgroundDispatcher.cs`, `BackgroundDispatcher.Burst.cs` y `ActionRecorder.cs` conservan el 100% de acciones y percepcion (`/windows`, `/understand`, `/ocr`, `/capture`, `/click`, `/type`, `/batch`, `/record/*`, etc.), respondiendo no-op headless en `/hud/status` y `/hud/state`.
  - `src/plus/pulse-x/service-client.mjs`: `notifyHudStateBestEffort()` es ahora un no-op instantaneo de costo cero.
  - Verificacion real: `SakiroShunX.dll` paso de `8.8 MB -> 523 KB`, arranque en frio de `674 ms -> 286 ms`, `/health` (`version: "2.1.0"`, `hud_removed: true`, `loaded_icons_count: 0`), `/windows` (`ok: true`), `DOTNET_ROOT` no requerido (`--self-contained true`).
- **2026-12-26 (`Guide.search` Fix & Chess/Game Latency Rule):**
  - `src/plus/guide-handler.mjs`: `Guide(search)` ahora reutiliza `searchCatalogDts` (indice tokenizado + sinonimos ES/EN + runtime helpers) en lugar de substring literal; consultas multi-palabra como `"mouse click drag screenshot desktop"` devuelven `desktop.*` en 1 llamada.
  - Para juegos por turnos/tablero (p. ej. Chess.com bots): usar `desktop.captureDiff` / `desktop.live.waitForChange` y tablero/estado en `state` en lugar de `sleep(4500..6000)` fijos y doble turno `captureScreen + read_file`.
- **2026-12-26 (Composite Low-Latency Helpers + Dead HUD Hook Removal):**
  - Added single-turn composite desktop helpers in Code Mode: `desktop.actAndWait(action, opts)`, `desktop.clickAndVerify(targetOrXY, opts)`, and `desktop.fastDiff(opts)` (shorthand for `understand({ since_last: true, diff_only: true })`).
  - Removed dead `notifyHudStateBestEffort` calls from `src/plus/code-mode/vm-runner.mjs` and upgraded `compact: true` output shaping to strip redundant envelope boilerplate (`success`, `operation`, `error: null`, empty `logs`).
