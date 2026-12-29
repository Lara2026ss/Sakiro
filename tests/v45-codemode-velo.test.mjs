import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createPlusServer } from "../server.mjs";

test("v4.5 Cloudflare Code Mode v4 helpers, Velo Skydive methods, search discovery & token budget", async () => {
  const { kernel } = await createPlusServer({ lazyRobloxBridge: true, loadPlugins: false });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sakiro_v45_"));
  const sampleLog = path.join(tmpDir, "app.log");
  fs.writeFileSync(sampleLog, "alpha\nbeta\nwarn disk\ngamma\n", "utf8");
  try {
    // 1. Cloudflare mode stays ultra-compact (2 tools, >= 78% reduction vs full)
    const cfTools = kernel.listTools({ mode: "cloudflare" });
    const fullTools = kernel.listTools({ mode: "full" });
    assert.deepEqual(cfTools.map((t) => t.name), ["search", "execute"]);
    const cfChars = JSON.stringify(cfTools).length;
    const fullChars = JSON.stringify(fullTools).length;
    const reduction = (1 - cfChars / fullChars) * 100;
    assert.ok(reduction >= 78, `Expected >=78% reduction, got ${reduction.toFixed(1)}%`);
    assert.ok(Math.ceil(cfChars / 4) <= 280, `Expected <=280 est tokens, got ${Math.ceil(cfChars / 4)}`);

    // 2. Search discovers new v4.5 runtime helpers
    const sVelo = await kernel.execute("search", { query: "velo form actUntil waitText" });
    assert.equal(sVelo.ok, true);
    assert.ok(sVelo.data.dts.includes("form") || JSON.stringify(sVelo.data).includes("actUntil"));

    const sMd = await kernel.execute("search", { query: "toMarkdown networkInfo" });
    assert.equal(sMd.ok, true);
    assert.ok(JSON.stringify(sMd.data).includes("toMarkdown"));

    // 3. New Code Mode v4 shortcuts work end-to-end inside Runner.run
    const r = await kernel.execute("Runner", {
      action: "run",
      session_id: "v45_test_sess",
      code: `
        const methods = {
          waitText: typeof velo.waitText,
          actUntil: typeof velo.actUntil,
          clickAndType: typeof velo.clickAndType,
          form: typeof velo.form,
          smartOpen: typeof velo.smartOpen,
          safety: typeof velo.safety,
          replay: typeof velo.replay,
          browserMd: typeof browser.markdown,
        };
        const md = await files.toMarkdown(${JSON.stringify(sampleLog)});
        const tail = await sh.tail(${JSON.stringify(sampleLog)}, { grep: "warn" });
        const net = await sys.networkInfo();
        const batchOut = await sh.batch(["node -v", "echo ok_batch"]);
        let computed = 0;
        const v1 = await state.getOrSet("memo_k", async () => { computed += 1; return { answer: 42 }; });
        const v2 = await state.getOrSet("memo_k", async () => { computed += 1; return { answer: 99 }; });
        return {
          methods,
          mdOk: md?.ok && String(md?.data?.markdown || "").includes("alpha"),
          tailOk: tail?.ok && tail?.data?.returned === 1,
          netOk: net?.ok && typeof net?.data?.hostname === "string",
          batchOk: Array.isArray(batchOut) && batchOut.length === 2 && batchOut.every((x) => x?.ok),
          memoOk: computed === 1 && v1.answer === 42 && v2.answer === 42,
        };
      `,
    });
    assert.equal(r.ok, true, JSON.stringify(r.error));
    const res = r.data.result;
    for (const [k, t] of Object.entries(res.methods)) {
      assert.equal(t, "function", `Expected velo/browser helper ${k} to be function`);
    }
    assert.equal(res.mdOk, true);
    assert.equal(res.tailOk, true);
    assert.equal(res.netOk, true);
    assert.equal(res.batchOk, true);
    assert.equal(res.memoOk, true);
  } finally {
    await kernel.shutdown();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
