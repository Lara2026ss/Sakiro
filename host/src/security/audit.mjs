/** Tamper-evident rotating JSONL audit logger with SHA-256 hash chain. */

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { redactData } from "./redactor.mjs";

function canonicalStringify(obj) {
  if (obj === null || typeof obj !== "object") return JSON.stringify(obj);
  if (Array.isArray(obj)) return `[${obj.map(canonicalStringify).join(",")}]`;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(obj[k])}`).join(",")}}`;
}

const _sleepBuf = new Int32Array(new SharedArrayBuffer(4));
function sleepSyncMs(ms) {
  Atomics.wait(_sleepBuf, 0, 0, ms);
}

export class TamperEvidentAuditLog {
  constructor(logPath = null, { maxBytes = 5 * 1024 * 1024 } = {}) {
    const envAuditLog = process.env.SAKIRO_AUDIT_LOG || process.env.ZULVAKO_AUDIT_LOG;
    if (logPath) {
      this.logPath = path.resolve(logPath);
    } else if (envAuditLog) {
      this.logPath = path.resolve(envAuditLog);
    } else {
      const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
      this.logPath = path.join(localApp, "ZulvakoHost", "logs", "audit.jsonl");
    }
    this.maxBytes = maxBytes;
    this._lastHash = this._recoverLastHash();
  }

  _withFileLock(fn, { timeoutMs = 3000, staleMs = 10_000 } = {}) {
    const dir = path.dirname(this.logPath);
    fs.mkdirSync(dir, { recursive: true });
    const lockPath = `${this.logPath}.lock`;
    const deadline = Date.now() + timeoutMs;
    let acquired = false;

    while (Date.now() < deadline) {
      try {
        const fd = fs.openSync(lockPath, "wx");
        try {
          fs.writeFileSync(fd, `${process.pid}:${Date.now()}`, "utf8");
        } finally {
          fs.closeSync(fd);
        }
        acquired = true;
        break;
      } catch (err) {
        if (err && (err.code === "EEXIST" || err.code === "EPERM" || err.code === "EBUSY" || err.code === "EACCES")) {
          if (err.code === "EEXIST") {
            try {
              const st = fs.statSync(lockPath);
              if (Date.now() - st.mtimeMs > staleMs) {
                fs.unlinkSync(lockPath);
                continue;
              }
            } catch {
              continue;
            }
          }
          sleepSyncMs(5);
          continue;
        }
        throw err;
      }
    }

    try {
      return fn();
    } finally {
      if (acquired) {
        try {
          fs.unlinkSync(lockPath);
        } catch {}
      }
    }
  }

  _recoverLastHash() {
    if (!fs.existsSync(this.logPath)) return "GENESIS";
    try {
      const lines = fs.readFileSync(this.logPath, "utf8").split(/\r?\n/).filter((l) => l.trim());
      if (lines.length === 0) return "GENESIS";
      const last = JSON.parse(lines[lines.length - 1]);
      return String(last.entry_hash || "GENESIS");
    } catch {
      return "GENESIS";
    }
  }

  _rotateIfNeeded() {
    if (!fs.existsSync(this.logPath)) return null;
    if (fs.statSync(this.logPath).size < this.maxBytes) return null;
    const stamp = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
    const archived = path.join(path.dirname(this.logPath), `audit.${stamp}.jsonl`);
    fs.renameSync(this.logPath, archived);
    const marker = `ROTATED:${path.basename(archived)}`;
    this._lastHash = marker;
    return marker;
  }

  record({ domain, operation, risk, outcome, details = {}, auditId = null }) {
    const aid = auditId || crypto.randomUUID();
    const safeDetails = redactData(details);
    return this._withFileLock(() => {
      const rotatedMarker = this._rotateIfNeeded();
      const prevHash = rotatedMarker || this._recoverLastHash();

      const core = {
        audit_id: aid,
        timestamp: new Date().toISOString(),
        domain,
        operation,
        risk,
        outcome,
        prev_hash: prevHash,
        details: safeDetails,
      };
      const entryHash = crypto.createHash("sha256").update(canonicalStringify(core), "utf8").digest("hex");
      const full = { ...core, entry_hash: entryHash };
      fs.appendFileSync(this.logPath, `${JSON.stringify(full)}\n`, "utf8");
      this._lastHash = entryHash;
      return aid;
    });
  }

  verifyChain() {
    if (!fs.existsSync(this.logPath)) {
      return { valid: true, entries: 0, log_path: this.logPath };
    }
    const lines = fs.readFileSync(this.logPath, "utf8").split(/\r?\n/).filter((l) => l.trim());
    let expectedPrev = null;
    for (let idx = 0; idx < lines.length; idx++) {
      const rec = JSON.parse(lines[idx]);
      const storedHash = rec.entry_hash || "";
      delete rec.entry_hash;
      if (expectedPrev !== null && rec.prev_hash !== expectedPrev) {
        return { valid: false, broken_at_index: idx, reason: "prev_hash_mismatch" };
      }
      const recalc = crypto.createHash("sha256").update(canonicalStringify(rec), "utf8").digest("hex");
      if (recalc !== storedHash) {
        return { valid: false, broken_at_index: idx, reason: "entry_hash_tampered" };
      }
      expectedPrev = storedHash;
    }
    return { valid: true, entries: lines.length, log_path: this.logPath };
  }

  readRecent(limit = 50) {
    if (!fs.existsSync(this.logPath)) return [];
    const lines = fs.readFileSync(this.logPath, "utf8").split(/\r?\n/).filter((l) => l.trim());
    const n = Math.max(1, Math.min(limit, 250));
    return lines.slice(-n).map((l) => JSON.parse(l));
  }
}
