---
name: velo-desktop
description: "Velo (SakiroVelo.exe) headless .NET 10 Windows desktop engine faster than Skydive: velo.understand() UIA+OCR semantic map, velo.run(steps) single-turn bursts, velo.actAndWait(), velo.clickAndVerify(), velo.fastDiff(), and velo.live.* streaming. Use when: inspecting or automating Windows apps or games. Do NOT use when: automating Chrome/Edge DOM (use browser-cdp-automation)."
---

# Velo Desktop Engine (v3.0.0 - Headless High-Speed Actions)

Use Velo (`velo.*` / `desktop.*` inside `execute`, backed by `services/velo-service/SakiroVelo.csproj` -> `SakiroVelo.exe`) for low-latency Windows automation with zero HUD or overlay overhead.

## Fast Perception & Single-Turn Action Pipeline

1. **Zero-image semantic perception (`velo.understand` + `velo.fastDiff`):**
   - Call `await velo.understand({ interactive_only: true, max_elements: 60 })` to get a compact UIA + OCR outline with clickable `@1..@N` refs.
   - Call `await velo.fastDiff()` on subsequent turns to receive only semantic changes.
2. **Single-turn action + verification (`velo.actAndWait` / `velo.clickAndVerify` / `velo.run`):**
   - `await velo.clickAndVerify("Guardar")` clicks and waits for real visual delta in 1 MCP turn.
   - `await velo.run([{ verb: "attach", window_title: "..." }, { verb: "click_text", text: "..." }, { verb: "read" }])` executes multi-step bursts with short-circuit and auto-diff.
3. **Live frame ring buffer (`velo.live.*`):** Use `velo.live.waitForChange` and `velo.captureDiff` instead of blind `sleep()` polling.
4. **Actions in Workspace:** `velo_run`, `velo_see`, `velo_act`, `velo_record`, `velo_service`.
