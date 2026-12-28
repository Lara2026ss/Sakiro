import test from "node:test";
import assert from "node:assert/strict";
import { createPlusServer } from "../server.mjs";

test("Guide.doctor reports full as tool_mode_default when SAKIRO_TOOL_MODE/ZULVAKO_TOOL_MODE are unset", async () => {
  const prev = process.env.ZULVAKO_TOOL_MODE;
  const prevSak = process.env.SAKIRO_TOOL_MODE;
  delete process.env.ZULVAKO_TOOL_MODE;
  delete process.env.SAKIRO_TOOL_MODE;
  const { kernel } = await createPlusServer({ lazyRobloxBridge: true, loadPlugins: false });
  try {
    const res = await kernel.execute("Guide", { action: "doctor" });
    assert.equal(res.ok, true);
    assert.equal(res.data?.tool_mode_default, "full");
  } finally {
    if (prev !== undefined) process.env.ZULVAKO_TOOL_MODE = prev;
    if (prevSak !== undefined) process.env.SAKIRO_TOOL_MODE = prevSak;
    if (typeof kernel?.shutdown === "function") await kernel.shutdown();
  }
});
