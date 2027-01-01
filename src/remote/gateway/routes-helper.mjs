import crypto from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { createZulvakoMcpServer } from "../../../server.mjs";
import { readBoundedBody } from "../oauth-router.mjs";
import { readRecentAuditEvents, readRecentRemoteLogs } from "../local-dashboard.mjs";
import { loadVeloConfig } from "../../plus/velo-domain.mjs";
import { getDiagnostics } from "../../plus/diagnostics.mjs";
import { VERSION } from "../../../host/src/version.mjs";

const MAX_MCP_BODY_BYTES = 4 * 1024 * 1024;
function sendJson(res, status, payload, extraHeaders = {}) {
  if (!res || res.writableEnded || res.destroyed) return;
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extraHeaders });
  res.end(JSON.stringify(payload));
}

export function buildAdminStatus(gw) {
    const rawPin = gw.store.getActivePinInfo();
    const pinInfo = rawPin?.active
      ? { ...rawPin, expiresAt: Date.now() + Number(rawPin.expiresInSec || 0) * 1000 }
      : { ...rawPin, expiresAt: 0 };
    const avgLatencyMs = gw.stats.callsTotal > 0 ? Math.round(gw.stats.totalLatencyMs / gw.stats.callsTotal) : 0;
    const now = Date.now();
    const sessionSummaries = [...gw.sessions.entries()].map(([sid, entry]) => ({
      id: `${String(sid).slice(0, 8)}...`,
      source: entry.source || "unknown",
      idleSec: Math.max(0, Math.floor((now - Number(entry.lastUsedAt || now)) / 1000)),
    }));
    const compactTools = gw.kernel.listTools({ mode: "compact" }).map((t) => ({ name: t.name, description: t.description }));
    const fullToolsList = gw.kernel.listTools({ mode: "full" });
    const fullDomains = [...gw.kernel.domains.values()].map((s) => ({
      name: s.name,
      description: s.description,
      total_actions: gw.kernel._collectActionsForSpec(s).length,
    }));
    const compactChars = JSON.stringify(gw.kernel.listTools({ mode: "compact" })).length;
    const fullChars = JSON.stringify(fullToolsList).length;
    const reductionPct = fullChars > 0 ? Number(((1 - compactChars / fullChars) * 100).toFixed(1)) : 0;
    const effToolMode = gw.toolMode || process.env.SAKIRO_REMOTE_TOOL_MODE || "full";
    const toolUsage = Object.entries(gw.stats.callsByTool || {})
      .map(([tool, info]) => ({
        tool,
        calls: info.calls,
        errors: info.errors,
        avgMs: info.calls > 0 ? Math.round(info.totalMs / info.calls) : 0,
        lastAt: info.lastAt,
        lastAction: info.lastAction || "",
        topActions: Object.entries(info.actions || {})
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([name, count]) => ({ name, count })),
      }))
      .sort((a, b) => b.calls - a.calls);
    return {
      ok: true,
      service: "sakiro-remote",
      version: VERSION,
      toolMode: effToolMode,
      domainsMatch: effToolMode === (process.env.SAKIRO_TOOL_MODE || "full"),
      compactTools,
      fullDomains,
      toolUsage,
      tokenStats: { compactChars, fullChars, reductionPct },
      publicUrl: gw.getPublicBaseUrl(),
      tunnelProvider: gw.tunnelProvider,
      tunnelState: gw.tunnelState,
      tunnelAttempt: gw.tunnelAttempt || 0,
      tunnelLastError: gw.tunnelLastError || "",
      tunnelConnectedAt: gw.tunnelConnectedAt || 0,
      tunnelReconnectCount: gw.tunnelReconnectCount || 0,
      uptimeSec: Math.max(0, Math.floor((now - gw.startedAt) / 1000)),
      paused: gw.paused,
      remotePolicy: gw.remotePolicy,
      activeSessions: gw.sessions.size,
      sessions: sessionSummaries,
      capabilities: {
        pulseX: Boolean(gw.pulseXAlive),
        cdp: true,
        ...(gw.externalBridge ? { externalMcps: gw.externalBridge.getAllStatus() } : {}),
      },
      stats: {
        callsTotal: gw.stats.callsTotal,
        callsError: gw.stats.callsError,
        avgLatencyMs,
        lastToolLabel: gw.stats.lastToolLabel,
        lastToolAt: gw.stats.lastToolAt,
        recentLatencies: gw.stats.recentLatencies.slice(-8),
        abortedStreams: gw.stats.abortedStreams || 0,
        expiredSessions: gw.stats.expiredSessions || 0,
        blockedProbes: gw.stats.blockedProbes || 0,
        lastDisconnectAt: gw.stats.lastDisconnectAt || 0,
        lastDisconnectReason: gw.stats.lastDisconnectReason || "",
      },
      diagnostics: (() => {
        try {
          const d = getDiagnostics({ only_errors: true, limit: 6 });
          return { count: d?.count || 0, recent_errors: d?.entries || [] };
        } catch {
          return { count: 0, recent_errors: [] };
        }
      })(),
      velo: { alive: Boolean(gw.pulseXAlive), config: loadVeloConfig() },
      pulseX: { alive: Boolean(gw.pulseXAlive), config: loadVeloConfig() },
      liveStream: gw.streamAuth ? gw.streamAuth.getStatus() : { enabled: false, active_tokens: 0, active_streams: 0, token_required: true },
      agentRegistry: gw.agentRegistry ? gw.agentRegistry.getSnapshot() : { active_leases: [], known_agents: [], by_source: {} },
      clients: typeof gw.store.listClients === "function" ? gw.store.listClients() : [],
      pinInfo,
      auditEvents: readRecentAuditEvents(25),
      recentLogs: readRecentRemoteLogs(60),
    };
}


export async function handleMcpRoute(gw, req, res) {
    const authHeader = String(req.headers.authorization || "");
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = bearerMatch ? bearerMatch[1].trim() : "";
    const tokenRecord = token ? gw.store.verifyAccessToken(token) : null;

    if (!tokenRecord) {
      const resourceMetadata = `${gw.getPublicBaseUrl()}/.well-known/oauth-protected-resource/mcp`;
      return sendJson(
        res,
        401,
        { error: "unauthorized", error_description: "Bearer token requerido o inválido." },
        { "WWW-Authenticate": `Bearer realm="sakiro", resource_metadata="${resourceMetadata}"` }
      );
    }

    if (gw.paused) {
      return sendJson(res, 503, {
        error: "remote_paused",
        error_description: "El conector remoto de Sakiro está pausado por el kill-switch local.",
      });
    }

    const sessionId = req.headers["mcp-session-id"] ? String(req.headers["mcp-session-id"]) : null;
    const shortSid = sessionId ? `${sessionId.slice(0, 8)}...` : "-";

    // Track abrupt client disconnects (e.g. mobile Wi-Fi <-> cellular handoff or sleep)
    let clientAborted = false;
    let sseKeepAlive = null;
    const onAborted = () => {
      clientAborted = true;
      // Only log/count POST /mcp aborts as disruptive; GET SSE stream rotation is normal on mobile/Google clients
      if (req.method !== "GET") {
        gw.stats.abortedStreams = (gw.stats.abortedStreams || 0) + 1;
        gw.stats.lastDisconnectAt = Date.now();
        gw.stats.lastDisconnectReason = `client_aborted_${req.method}`;
        gw.onLog?.(`[mcp] Client aborted ${req.method} /mcp (sid=${shortSid})`);
      }
    };
    const onClose = () => {
      if (sseKeepAlive) {
        clearInterval(sseKeepAlive);
        sseKeepAlive = null;
      }
      if (!res.writableEnded && !clientAborted) {
        clientAborted = true;
      }
    };
    req.once("aborted", onAborted);
    res.once("close", onClose);
    const cleanupSocketListeners = () => {
      if (sseKeepAlive) {
        clearInterval(sseKeepAlive);
        sseKeepAlive = null;
      }
      req.removeListener("aborted", onAborted);
      res.removeListener("close", onClose);
    };

    try {
      if (sessionId && gw.sessions.has(sessionId)) {
        const entry = gw.sessions.get(sessionId);
        entry.lastUsedAt = Date.now();
        // Keep SSE GET streams alive across Tailscale/Cloudflare/Google ~5m idle proxy timeouts
        if (req.method === "GET") {
          sseKeepAlive = setInterval(() => {
            if (res.writableEnded || res.destroyed || clientAborted) {
              clearInterval(sseKeepAlive);
              sseKeepAlive = null;
              return;
            }
            if (res.headersSent) {
              try { res.write(": keepalive\n\n"); } catch {}
            }
          }, 25_000);
          sseKeepAlive.unref?.();
        }
        const headerAgentId = req.headers["x-sakiro-agent-id"] ? String(req.headers["x-sakiro-agent-id"]).trim() : "";
        let parsedBody;
        if (req.method === "POST") {
          const raw = await readBoundedBody(req, MAX_MCP_BODY_BYTES);
          if (clientAborted) return;
          try {
            parsedBody = raw.trim() ? JSON.parse(raw) : undefined;
          } catch {
            return sendJson(res, 400, { jsonrpc: "2.0", error: { code: -32700, message: "Parse error" }, id: null });
          }
          if (headerAgentId && parsedBody && typeof parsedBody === "object" && parsedBody.method === "tools/call") {
            parsedBody.params = parsedBody.params && typeof parsedBody.params === "object" ? parsedBody.params : {};
            parsedBody.params._meta = parsedBody.params._meta && typeof parsedBody.params._meta === "object" ? parsedBody.params._meta : {};
            if (!parsedBody.params._meta.agent_id) {
              parsedBody.params._meta.agent_id = headerAgentId;
            }
          }
        }
        try {
          const reqT0 = Date.now();
          await entry.transport.handleRequest(req, res, parsedBody);
          if (req.method === "DELETE") {
            gw.onLog?.(`[mcp] DELETE /mcp (sid=${shortSid}) -> ${res.statusCode}`);
          } else if (req.method === "POST" && parsedBody?.method === "tools/call") {
            const dt = Date.now() - reqT0;
            gw.stats.callsTotal += 1;
            gw.stats.totalLatencyMs += dt;
            if (res.statusCode >= 400) gw.stats.callsError += 1;
            const tName = String(parsedBody?.params?.name || "tool");
            const tAction = String(parsedBody?.params?.arguments?.action || parsedBody?.params?.arguments?.operation || "").trim();
            const isErr = res.statusCode >= 400;
            gw.stats.lastToolLabel = tAction ? `${tName}.${tAction}` : tName;
            gw.stats.lastToolAt = Date.now();
            gw.stats.recentLatencies.push({ tool: tName, action: tAction || null, ms: dt, ok: !isErr, at: Date.now() });
            if (gw.stats.recentLatencies.length > 24) gw.stats.recentLatencies.shift();
            if (!gw.stats.callsByTool) gw.stats.callsByTool = {};
            const bucket = gw.stats.callsByTool[tName] || { calls: 0, errors: 0, totalMs: 0, lastAt: 0, lastAction: "", actions: {} };
            bucket.calls += 1;
            if (isErr) bucket.errors += 1;
            bucket.totalMs += dt;
            bucket.lastAt = Date.now();
            if (tAction) {
              bucket.lastAction = tAction;
              bucket.actions[tAction] = (bucket.actions[tAction] || 0) + 1;
            }
            gw.stats.callsByTool[tName] = bucket;
          }
        } catch (err) {
          if (clientAborted || res.destroyed) return;
          gw.stats.callsError += 1;
          gw.onLog?.(`[ERR] handleRequest session ${shortSid}: ${err?.message || err}`);
          if (!res.headersSent) {
            sendJson(res, 500, { jsonrpc: "2.0", error: { code: -32603, message: err?.message || "Internal MCP error" }, id: parsedBody?.id ?? null });
          }
        }
        return;
      }

      if (req.method === "POST") {
        const raw = await readBoundedBody(req, MAX_MCP_BODY_BYTES);
        if (clientAborted) return;
        let parsedBody;
        try {
          parsedBody = raw.trim() ? JSON.parse(raw) : undefined;
        } catch {
          return sendJson(res, 400, { jsonrpc: "2.0", error: { code: -32700, message: "Parse error" }, id: null });
        }

        if (!sessionId && isInitializeRequest(parsedBody)) {
          if (gw.sessions.size >= gw.maxSessions) {
            gw._pruneIdleSessions();
            if (gw.sessions.size >= gw.maxSessions) {
              // True LRU eviction (smallest lastUsedAt) instead of insertion order
              let oldestKey = null;
              let oldestTs = Infinity;
              for (const [k, v] of gw.sessions.entries()) {
                if ((v.lastUsedAt || 0) < oldestTs) {
                  oldestTs = v.lastUsedAt || 0;
                  oldestKey = k;
                }
              }
              if (oldestKey !== null) {
                const oldest = gw.sessions.get(oldestKey);
                gw.sessions.delete(oldestKey);
                Promise.resolve(oldest?.transport?.close()).catch(() => {});
                Promise.resolve(oldest?.server?.close()).catch(() => {});
              }
            }
          }

          let activeSessionId = null;
          const reqSource = "gemini_app";
          const mcpServer = createZulvakoMcpServer(gw.kernel, {
            isRemote: true,
            source: reqSource,
            agentRegistry: gw.agentRegistry,
            externalBridge: gw.externalBridge || null,
            toolMode: gw.toolMode || "full",
            remotePolicy: () => gw.remotePolicy,
            isPaused: () => gw.paused,
            defaultSessionId: () => activeSessionId,
          });

          const transport = new StreamableHTTPServerTransport({
            sessionIdGenerator: () => crypto.randomUUID(),
            enableDnsRebindingProtection: true,
            allowedHosts: gw._buildAllowedHosts(),
            onsessioninitialized: (sid) => {
              activeSessionId = sid;
              gw.sessions.set(sid, { transport, server: mcpServer, source: reqSource, lastUsedAt: Date.now() });
              gw.onLog?.(`[mcp] initialize (sid=${sid.slice(0, 8)}..., source=${reqSource})`);
            },
            onsessionclosed: (sid) => {
              gw.kernel?.sessionStore?.clear?.(sid);
              const had = gw.sessions.delete(sid);
              if (had && gw.sessions.size === 0) {
                gw._notifyHud("idle", "", { isRemote: true }).catch(() => {});
              }
            },
          });
          transport.onclose = () => {
            if (transport.sessionId) {
              gw.kernel?.sessionStore?.clear?.(transport.sessionId);
              const had = gw.sessions.delete(transport.sessionId);
              if (had && gw.sessions.size === 0) {
                gw._notifyHud("idle", "", { isRemote: true }).catch(() => {});
              }
            }
          };

          await mcpServer.connect(transport);
          await transport.handleRequest(req, res, parsedBody);
          gw._notifyHud("standby", "", {
            isRemote: true,
            source: reqSource || "gemini_app",
            icon: "gemini",
            ttlMs: 45000,
            pillHidden: true,
            stayStandby: true,
            standbyMs: 40000,
            ensureRunning: true,
          }).catch(() => {});
          return;
        }
      }

      if (sessionId) {
        gw.stats.expiredSessions = (gw.stats.expiredSessions || 0) + 1;
        gw.stats.lastDisconnectAt = Date.now();
        gw.stats.lastDisconnectReason = `expired_session_${shortSid}`;
        if (!gw._seenExpiredSids) gw._seenExpiredSids = new Set();
        if (!gw._seenExpiredSids.has(sessionId)) {
          if (gw._seenExpiredSids.size >= 200) gw._seenExpiredSids.clear();
          gw._seenExpiredSids.add(sessionId);
          gw.onLog?.(`[mcp] Expired or unknown session ${req.method} /mcp (sid=${shortSid})`);
        }
      }
      return sendJson(res, sessionId ? 404 : 400, {
        jsonrpc: "2.0",
        error: {
          code: sessionId ? -32001 : -32000,
          message: sessionId
            ? "Session not found or expired. Re-initialize with a fresh initialize handshake."
            : "Bad Request: missing or invalid Mcp-Session-Id",
        },
        id: null,
      });
    } finally {
      cleanupSocketListeners();
    }
  }
