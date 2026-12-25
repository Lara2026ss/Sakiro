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
import { loadPulseConfig } from "../src/plus/pulse-x/service-client.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const ICONS_DIR = path.join(REPO_ROOT, "services", "shunx-service", "Assets", "icons");
const ICONS3D_DIR = path.join(REPO_ROOT, "services", "shunx-service", "Assets", "icons3d");

const ICON_ALIASES = {
  done: "tasks",
  gemini_star: "gemini",
  vision_camera: "vision",
  code: "pencil",
  video: "camera_live",
};

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function resolveIconPngPath(key) {
  const canonical = ICON_ALIASES[key] || key;
  const primary = path.join(ICONS_DIR, `${canonical}.png`);
  if (fs.existsSync(primary)) return primary;
  const fallback3d = path.join(ICONS3D_DIR, `${canonical}.png`);
  if (fs.existsSync(fallback3d)) return fallback3d;
  const raw3d = path.join(ICONS3D_DIR, `${key}.png`);
  if (fs.existsSync(raw3d)) return raw3d;
  return null;
}

test("Every key in VALID_HUD_ICONS resolves to a valid PNG file", () => {
  assert.ok(VALID_HUD_ICONS.length >= 35, `Expected >= 35 icons, got ${VALID_HUD_ICONS.length}`);
  const validSet = new Set(VALID_HUD_ICONS);

  for (const key of validSet) {
    const pngPath = resolveIconPngPath(key);
    assert.ok(pngPath, `Missing PNG asset for HUD icon key "${key}"`);
    const fd = fs.openSync(pngPath, "r");
    try {
      const buf = Buffer.alloc(8);
      const bytesRead = fs.readSync(fd, buf, 0, 8, 0);
      assert.equal(bytesRead, 8, `Short read for ${pngPath}`);
      assert.ok(buf.equals(PNG_MAGIC), `Invalid PNG magic bytes in ${pngPath}`);
    } finally {
      fs.closeSync(fd);
    }
  }
});

test("Gemini base icon and subagent slot icons map cleanly", () => {
  assert.equal(getAgentBaseIcon(true), "gemini");
  assert.equal(getAgentBaseIcon(false), "antigravity");
  assert.deepEqual(GEMINI_SUBAGENT_ICONS, ["gemini_blue", "gemini_purple", "gemini_red"]);
  for (let i = 0; i < 6; i++) {
    const slotIcon = getGeminiSubagentIcon(i);
    assert.ok(GEMINI_SUBAGENT_ICONS.includes(slotIcon));
    assert.ok(fs.existsSync(path.join(ICONS_DIR, `${slotIcon}.png`)));
  }
});

test("hud-icon-detector and activity-narrator emit canonical icons and colon-free Spanish labels", () => {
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

test("loadPulseConfig defaults hud_enabled to true when primary config is missing and honors SAKIRO_SHUNX_HUD=off", () => {
  const prevPath = process.env.SAKIRO_SHUNX_CONFIG_PATH;
  const prevHud = process.env.SAKIRO_SHUNX_HUD;
  const tmpFile = path.join(os.tmpdir(), `sakiro-shunx-missing-${Date.now()}.json`);
  try {
    process.env.SAKIRO_SHUNX_CONFIG_PATH = tmpFile;
    delete process.env.SAKIRO_SHUNX_HUD;
    const cfgDefault = loadPulseConfig();
    assert.equal(cfgDefault.hud_enabled, true);

    process.env.SAKIRO_SHUNX_HUD = "off";
    const cfgOff = loadPulseConfig();
    assert.equal(cfgOff.hud_enabled, false);
  } finally {
    if (prevPath === undefined) delete process.env.SAKIRO_SHUNX_CONFIG_PATH;
    else process.env.SAKIRO_SHUNX_CONFIG_PATH = prevPath;
    if (prevHud === undefined) delete process.env.SAKIRO_SHUNX_HUD;
    else process.env.SAKIRO_SHUNX_HUD = prevHud;
  }
});
