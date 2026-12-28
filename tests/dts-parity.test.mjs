import test from "node:test";
import assert from "node:assert/strict";
import { createPlusServer } from "../server.mjs";
import { PLUS_DOMAIN_SPECS } from "../src/plus/domain-specs.mjs";
import { describeTargetsDts } from "../src/plus/dts-generator.mjs";

test("Sakiro v4.2: default full mode (6 domains), opt-in cloudflare (2 tools, >=80% smaller), compact (4) and .d.ts parity", async () => {
  const prev = process.env.ZULVAKO_TOOL_MODE;
  const prevSak = process.env.SAKIRO_TOOL_MODE;
  delete process.env.ZULVAKO_TOOL_MODE;
  delete process.env.SAKIRO_TOOL_MODE;
  const { kernel } = await createPlusServer({ lazyRobloxBridge: true, loadPlugins: false });
  try {
    const defaultTools = kernel.listTools();
    assert.equal(defaultTools.length, 6, "Default mode must expose 6 Sakiro domains");
    assert.deepEqual(defaultTools.map((t) => t.name).sort(), ["Browser", "Guide", "Machine", "Runner", "Shell", "Workspace"]);

    const cfTools = kernel.listTools({ mode: "cloudflare" });
    assert.equal(cfTools.length, 2, "Opt-in cloudflare mode must expose 2 tools (search, execute)");
    assert.deepEqual(cfTools.map((t) => t.name).sort(), ["execute", "search"]);

    const fullTools = kernel.listTools({ mode: "full" });
    const compactTools = kernel.listTools({ mode: "compact" });
    assert.equal(compactTools.length, 4, "Opt-in compact mode must expose 4 tools");
    assert.equal(fullTools.length, 6, "Full mode must expose all 6 Sakiro domains");

    const cfChars = JSON.stringify(cfTools).length;
    const fullChars = JSON.stringify(fullTools).length;
    const reductionPct = (1 - cfChars / fullChars) * 100;
    assert.ok(reductionPct >= 80, `Expected >=80% reduction, got ${reductionPct.toFixed(1)}%`);

    // 100% .d.ts parity check against PLUS_DOMAIN_SPECS
    const missing = [];
    for (const [domain, spec] of Object.entries(PLUS_DOMAIN_SPECS)) {
      const actions = Array.isArray(spec.actions) ? spec.actions : Object.keys(spec.actions || {});
      const dtsRes = describeTargetsDts(kernel, [domain], { max_chars: 250000 });
      const dts = typeof dtsRes === "string" ? dtsRes : (dtsRes?.dts || JSON.stringify(dtsRes));
      for (const action of actions) {
        if (!dts.includes(action)) {
          missing.push(`${domain}.${action}`);
        }
      }
    }
    assert.deepEqual(missing, [], `Missing actions in generated .d.ts: ${missing.join(", ")}`);
  } finally {
    if (prev !== undefined) process.env.ZULVAKO_TOOL_MODE = prev;
    if (prevSak !== undefined) process.env.SAKIRO_TOOL_MODE = prevSak;
    await kernel.shutdown();
  }
});
