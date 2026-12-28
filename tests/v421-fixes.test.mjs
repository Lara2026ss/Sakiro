import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TamperEvidentAuditLog } from "../host/src/security/audit.mjs";
import { createPlusServer } from "../server.mjs";
import { RECIPES } from "../src/plus/recipes.mjs";

test("v4.2.1 Audit chain: concurrent TamperEvidentAuditLog instances keep valid SHA-256 chain & support SAKIRO_AUDIT_LOG", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sakiro_audit_conc_"));
  const logFile = path.join(tmpDir, "audit.jsonl");
  const prevEnv = process.env.SAKIRO_AUDIT_LOG;
  try {
    // 1. Interleaved writes from 2 independent instances pointing to the same file
    const a = new TamperEvidentAuditLog(logFile);
    const b = new TamperEvidentAuditLog(logFile);
    for (let i = 0; i < 8; i++) {
      a.record({ domain: "Machine", operation: "vitals", risk: "READ", outcome: "ok", details: { seq: `a-${i}` } });
      b.record({ domain: "Shell", operation: "exec_file", risk: "SENSITIVE", outcome: "ok", details: { seq: `b-${i}` } });
    }
    const check = a.verifyChain();
    assert.equal(check.valid, true, JSON.stringify(check));
    assert.equal(check.entries, 16);

    // 2. Rotation by instance A while instance B still exists must not break the new chain
    const rotFile = path.join(tmpDir, "audit_rot.jsonl");
    const rA = new TamperEvidentAuditLog(rotFile, { maxBytes: 400 });
    const rB = new TamperEvidentAuditLog(rotFile, { maxBytes: 400 });
    rA.record({ domain: "Machine", operation: "vitals", risk: "READ", outcome: "ok", details: { pad: "x".repeat(350) } });
    rA.record({ domain: "Machine", operation: "vitals", risk: "READ", outcome: "ok", details: { step: "after_rotate_a" } });
    rB.record({ domain: "Shell", operation: "exec", risk: "SENSITIVE", outcome: "ok", details: { step: "after_rotate_b" } });
    const rotCheck = rB.verifyChain();
    assert.equal(rotCheck.valid, true, JSON.stringify(rotCheck));

    // 3. SAKIRO_AUDIT_LOG env override
    const envFile = path.join(tmpDir, "env_audit.jsonl");
    process.env.SAKIRO_AUDIT_LOG = envFile;
    const c = new TamperEvidentAuditLog();
    assert.equal(c.logPath, path.resolve(envFile));
    c.record({ domain: "Guide", operation: "overview", risk: "READ", outcome: "ok" });
    assert.equal(c.verifyChain().valid, true);
  } finally {
    if (prevEnv === undefined) delete process.env.SAKIRO_AUDIT_LOG;
    else process.env.SAKIRO_AUDIT_LOG = prevEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("v4.2.1 Runner.run: sys.* routes to Machine, sh.exec/sh.git align with ExecFileSchema, and runner_multi_domain succeeds", async () => {
  const { kernel } = await createPlusServer({ lazyRobloxBridge: true });
  try {
    // 1. sys.telemetry, sys.processes, sys.clipboard, sys.env
    const sysRes = await kernel.execute("Runner", {
      action: "run",
      code: `
        const [tel, procs, clip, env] = await parallel([
          () => sys.telemetry(),
          () => sys.processes({ limit: 5 }),
          () => sys.clipboard(),
          () => sys.env(),
        ]);
        return { telOk: tel?.ok, procsOk: procs?.ok, clipOk: clip?.ok, envOk: env?.ok };
      `,
    });
    assert.equal(sysRes.ok, true, JSON.stringify(sysRes.error));
    assert.equal(sysRes.data.result.telOk, true);
    assert.equal(sysRes.data.result.procsOk, true);
    assert.equal(sysRes.data.result.clipOk, true);
    assert.equal(sysRes.data.result.envOk, true);

    // 2. sh.exec("node", ["-v"]) & sh.git("log", ["-n", "2", "--oneline"], { cwd: "." })
    const shRes = await kernel.execute("Runner", {
      action: "run",
      code: `
        const nodeV = await sh.exec("node", ["-v"]);
        const gitLog = await sh.git("log", ["-n", "2", "--oneline"], { cwd: "." });
        return {
          nodeOk: nodeV?.ok,
          nodeOut: String(nodeV?.data?.stdout || "").trim(),
          gitOk: gitLog?.ok,
          gitOut: String(gitLog?.data?.stdout || "").trim(),
        };
      `,
    });
    assert.equal(shRes.ok, true, JSON.stringify(shRes.error));
    assert.equal(shRes.data.result.nodeOk, true, JSON.stringify(shRes.data.result));
    assert.match(shRes.data.result.nodeOut, /^v\d+\./);
    assert.equal(shRes.data.result.gitOk, true, JSON.stringify(shRes.data.result));
    assert.ok(shRes.data.result.gitOut.length > 0);

    // 3. runner_multi_domain recipe executes cleanly
    const recipeStep = RECIPES.runner_multi_domain.steps[0];
    const recRes = await kernel.execute(recipeStep.tool, { action: recipeStep.action, ...recipeStep.args });
    assert.equal(recRes.ok, true, JSON.stringify(recRes.error));
    assert.equal(recRes.data.result.vitals?.ok, true);
    assert.equal(recRes.data.result.git?.ok, true);
    assert.equal(typeof recRes.data.result.windows, "number");
  } finally {
    await kernel.shutdown();
  }
});
