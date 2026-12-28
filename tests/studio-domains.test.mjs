import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerCoreDomains } from "../studio/src/domains/core-domains.mjs";
import { registerWorldDomains } from "../studio/src/domains/world-domains.mjs";
import { PlusKernel } from "../src/plus/plus-kernel.mjs";

const __testsDir = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__testsDir, "..");

function collectDomains(registerFn) {
  const map = new Map();
  registerFn({
    registerDomain(def) {
      map.set(def.name, def);
    },
  });
  return map;
}

test("Studio Domains Barrels: preservan catálogo exacto de subdominios y acciones (0 perdidas)", () => {
  const coreMap = collectDomains(registerCoreDomains);
  assert.deepEqual([...coreMap.keys()], ["Studio", "Instances", "Properties", "Scripts", "Luau"]);
  assert.equal(Object.keys(coreMap.get("Studio").operations).length, 36);
  assert.equal(Object.keys(coreMap.get("Instances").operations).length, 19);
  assert.equal(Object.keys(coreMap.get("Properties").operations).length, 14);
  assert.equal(Object.keys(coreMap.get("Scripts").operations).length, 23);
  assert.equal(Object.keys(coreMap.get("Luau").operations).length, 7);

  const worldMap = collectDomains(registerWorldDomains);
  assert.deepEqual([...worldMap.keys()], ["World", "Terrain", "Lighting", "UI", "Assets", "Physics", "Selection", "Playtest"]);
  assert.equal(Object.keys(worldMap.get("World").operations).length, 26);
  assert.equal(Object.keys(worldMap.get("Terrain").operations).length, 15);
  assert.equal(Object.keys(worldMap.get("Lighting").operations).length, 8);
  assert.equal(Object.keys(worldMap.get("UI").operations).length, 15);
  assert.equal(Object.keys(worldMap.get("Assets").operations).length, 24);
  assert.equal(Object.keys(worldMap.get("Physics").operations).length, 10);
  assert.equal(Object.keys(worldMap.get("Selection").operations).length, 16);
  assert.equal(Object.keys(worldMap.get("Playtest").operations).length, 26);
});

test("Studio Domains Bugfixes: validación de rutas/URLs/IDs", async () => {
  const coreMap = collectDomains(registerCoreDomains);

  const placeDirRes = await coreMap.get("Studio").operations.open_place_file.local({
    nativeStudio: {},
    args: { filePath: ROOT_DIR },
  });
  assert.equal(placeDirRes.ok, false);
  assert.match(placeDirRes.error, /no encontrado/i);

  // 3. Studio.http_get blocks metadata IP and non-http schemes
  const metaRes = await coreMap.get("Studio").operations.http_get.local({
    args: { url: "http://169.254.169.254/latest/meta-data/" },
  });
  assert.equal(metaRes.ok, false);
  assert.match(metaRes.error, /metadata/i);

  const ftpRes = await coreMap.get("Studio").operations.http_get.local({
    args: { url: "ftp://example.com/file" },
  });
  assert.equal(ftpRes.ok, false);

  // 4. publish_place_open_cloud rejects non-numeric universeId/placeId
  const tmpPlace = path.join(os.tmpdir(), `zulvako_test_place_${Date.now()}.rbxlx`);
  fs.writeFileSync(tmpPlace, "<roblox></roblox>", "utf8");
  try {
    const pubRes = await coreMap.get("Studio").operations.publish_place_open_cloud.local({
      args: { filePath: tmpPlace, universeId: "123;evil", placeId: "456", apiKey: "dummy" },
    });
    assert.equal(pubRes.ok, false);
    assert.match(pubRes.error, /numéricos/i);
  } finally {
    fs.rmSync(tmpPlace, { force: true });
  }
});

test("Studio Domains .d.ts Search: indexa acciones de RobloxStudio normalmente", async () => {
  const kernel = new PlusKernel({ rootDir: ROOT_DIR });
  try {
    await kernel.init({ lazyRobloxBridge: true, loadPlugins: false });

    const sRoblox = await kernel.execute("search", { query: "RobloxStudio generate_hills" });
    assert.equal(sRoblox.ok, true);
    assert.ok(sRoblox.data.dts.includes("generate_hills"));
  } finally {
    await kernel.shutdown();
  }
});
