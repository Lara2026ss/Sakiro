import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

import {
  VALID_HUD_ICONS,
  GEMINI_SUBAGENT_ICONS,
  getAgentBaseIcon,
  getGeminiSubagentIcon,
  detectHudForToolCall,
  detectHudForSubAction,
} from "../src/plus/hud-icon-detector.mjs";
import { narrateActivity } from "../src/plus/activity-narrator.mjs";
import { loadPulseConfig, notifyHudStateBestEffort } from "../src/plus/pulse-x/service-client.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const ICONS_DIR = path.join(REPO_ROOT, "services", "shunx-service", "Assets", "icons");
const ICONS3D_DIR = path.join(REPO_ROOT, "services", "shunx-service", "Assets", "icons3d");
const SOUNDS_DIR = path.join(REPO_ROOT, "services", "shunx-service", "Assets", "sounds");

test("ShunX v2.1.0 headless build has no bundled HUD icon or sound directories", () => {
  assert.equal(fs.existsSync(ICONS_DIR), false, "Assets/icons should stay removed in headless v2.1.0");
  assert.equal(fs.existsSync(ICONS3D_DIR), false, "Assets/icons3d should stay removed in headless v2.1.0");
  assert.equal(fs.existsSync(SOUNDS_DIR), false, "Assets/sounds should stay removed in headless v2.1.0");
});

test("Gemini base icon and subagent slot helpers remain pure and deterministic", () => {
  assert.equal(getAgentBaseIcon(true), "gemini");
  assert.equal(getAgentBaseIcon(false), "antigravity");
  assert.deepEqual(GEMINI_SUBAGENT_ICONS, ["gemini_blue", "gemini_purple", "gemini_red"]);
  for (let i = 0; i < 6; i++) {
    assert.ok(GEMINI_SUBAGENT_ICONS.includes(getGeminiSubagentIcon(i)));
  }
});

test("hud-icon-detector and activity-narrator emit canonical keys and colon-free Spanish labels", () => {
  const validSet = new Set(VALID_HUD_ICONS);
  const samples = [
    detectHudForToolCall({ name: "search", args: { query: "blender" }, isRemote: true }),
    detectHudForToolCall({ name: "execute", args: { code: "desktop.understand()" }, isRemote: true }),
    detectHudForToolCall({ name: "execute", args: { code: "files.patch({ path: 'src/server.mjs' })" }, isRemote: false }),
    detectHudForToolCall({ name: "Blender", args: { action: "hdBuild" }, isRemote: true }),
    detectHudForToolCall({ name: "RobloxStudio", args: { action: "execute_luau" }, isRemote: false }),
    detectHudForSubAction({ kind: "browser", action: "navigate", args: { url: "https://mail.google.com" }, isRemote: true }),
    detectHudForSubAction({ kind: "desktop", action: "captureScreen", args: {}, isRemote: true }),
    detectHudForSubAction({ kind: "Video", domain: "Video", action: "render", args: {}, isRemote: true }),
    narrateActivity({ toolName: "execute", domain: "Workspace", action: "files.write", args: { path: "report.docx" }, isRemote: true }),
    narrateActivity({ toolName: "invoke_subagent", action: "delegate", isSubagent: true, role: "QA", isRemote: true }),
  ];

  for (const res of samples) {
    assert.ok(validSet.has(res.icon), `Emitted icon "${res.icon}" is not in VALID_HUD_ICONS`);
    assert.ok(!res.label.includes(":"), `Label "${res.label}" must not contain colons`);
    assert.ok(!/pensando|pensamiento/i.test(res.label), `Label "${res.label}" must not contain forbidden thinking words`);
    assert.ok(!res.past_label.includes(":"), `Past label "${res.past_label}" must not contain colons`);
  }
});

test("loadPulseConfig defaults hud_enabled and hud_sound_enabled to false and notifyHudStateBestEffort is a no-op", async () => {
  const prevPath = process.env.SAKIRO_SHUNX_CONFIG_PATH;
  const prevHud = process.env.SAKIRO_SHUNX_HUD;
  const tmpFile = path.join(os.tmpdir(), `sakiro-shunx-missing-${Date.now()}.json`);
  try {
    process.env.SAKIRO_SHUNX_CONFIG_PATH = tmpFile;
    delete process.env.SAKIRO_SHUNX_HUD;
    const cfgDefault = loadPulseConfig();
    assert.equal(cfgDefault.hud_enabled, false);
    assert.equal(cfgDefault.hud_sound_enabled, false);
    await notifyHudStateBestEffort("thinking", "HeadlessNoOp");
  } finally {
    if (prevPath === undefined) delete process.env.SAKIRO_SHUNX_CONFIG_PATH;
    else process.env.SAKIRO_SHUNX_CONFIG_PATH = prevPath;
    if (prevHud === undefined) delete process.env.SAKIRO_SHUNX_HUD;
    else process.env.SAKIRO_SHUNX_HUD = prevHud;
  }
});
