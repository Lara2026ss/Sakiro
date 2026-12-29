export const VM_PREFIX_PART2 = `

            // Optional tooltip pass using internal calls (does NOT burn user max_calls)
            const splitLines = (res) => {
              const raw = typeof res?.text === "string" && res.text
                ? res.text
                : Array.isArray(res?.lines)
                ? res.lines.map((l) => l?.text || "").join("\\n")
                : "";
              return raw.split(/\\r?\\n/).map((s) => s.trim()).filter((s) => s.length >= 2);
            };
            await invokeInternal("desktop", "mouse", "", { op: "mouse_move", x: Math.max(8, x0 - 48), y: Math.max(8, y0 - 48), physical: true, mode: "game", ...winFilter });
            await sleep(settleMs);
            const baseOcr = await invokeInternal("desktop", "ocr", "", { compact: true, include_text: true, capture_mode: o.capture_mode || "auto", ...winFilter });
            const baseLines = new _Set(splitLines(baseOcr));

            const out = [];
            for (const c of cells) {
              if (!c.likely_occupied && !o.read_empty) {
                out.push({ ...c, text: "" });
                continue;
              }
              await invokeInternal("desktop", "mouse", "", { op: "mouse_move", x: c.x, y: c.y, physical: true, mode: "game", ...winFilter });
              await sleep(settleMs);
              const cellOcr = await invokeInternal("desktop", "ocr", "", { compact: true, include_text: true, capture_mode: o.capture_mode || "auto", ...winFilter });
              const diffLines = splitLines(cellOcr).filter((ln) => !baseLines.has(ln));
              out.push({ ...c, text: diffLines.join(" | ") });
            }
            return { ok: true, single_capture: false, read_tooltips: true, rows, cols, hide_f3: hideF3, cells: out };
          } finally {
            if (hideF3) {
              await invokeInternal("desktop", "keys", "", { op: "key_hold", key: "F3", duration_ms: 120, mode: "game", ...winFilter });
            }
          }
        },
        scan360: async (opts = {}) => {
          const o = opts && typeof opts === "object" ? opts : {};
          const steps = Math.max(2, Math.min(8, Number(o.steps || 4)));
          const dx = Number(o.dx_per_step || 540);
          const wantOcr = o.ocr !== false;
          const includeImg = Boolean(o.include_image);
          const scans = [];
          for (let i = 0; i < steps; i++) {
            const s = await (i === 0 ? invoke : invokeInternal)("desktop", "scanRegions", "", {
              preset: o.preset || "minecraft_f3",
              ocr: wantOcr,
              capture_mode: o.capture_mode || "auto",
              ...(includeImg ? { include_image: true } : {}),
              ...(o.window_title ? { window_title: o.window_title } : {}),
              ...(o.hwnd ? { hwnd: o.hwnd } : {}),
            });
            const p = s?.parsed || {};
            const ocrText =
              typeof s?.ocr_text === "string" && s.ocr_text
                ? s.ocr_text
                : [s?.regions?.f3_left?.ocr_text, s?.regions?.f3_right?.ocr_text].filter(Boolean).join("\\n");
            scans.push({
              step: i,
              facing: p.facing || null,
              xyz: p.xyz || null,
              target_block: p.target_block || null,
              client_light: p.client_light || null,
              avg_lum: s?.full?.avg_lum ?? null,
              day_phase: s?.full?.day_phase ?? null,
              day_phase_source: s?.day_phase_source || null,
              paused: Boolean(p.paused),
              gui_open: p.gui_open || null,
              capture_mode_used: s?.capture_mode_used || s?.capture_mode || null,
              ocr_text: ocrText,
            });
            if (i < steps - 1) {
              await invokeInternal("desktop", "mouse", "", {
                op: "camera_rotate",
                dx,
                dy: 0,
                right_hold: Boolean(o.right_hold),
                mode: "game",
                steps: Number(o.rotate_steps || 12),
                duration_ms: Number(o.rotate_ms || 180),
              });
              await sleep(Math.max(50, Number(o.settle_ms || 120)));
            }
          }
          return { ok: true, steps, dx_per_step: dx, scans };
        },
        rotateCamera: (dx, dy, opts = {}) => invoke("desktop", "mouse", "", { op: "camera_rotate", dx, dy, right_hold: true, mode: "game", ...(opts || {}) }),
        sequence: (steps = [], opts = {}) => {
          const list = Array.isArray(steps) ? steps : [];
          const normalized = [];
          for (const st of list) {
            if (!st || typeof st !== "object") continue;
            normalized.push({ mode: "game", physical: true, raw_input: true, hold_ms: 64, settle_ms: 26, ...st });
            if (Number(st.delay_ms) > 0) normalized.push({ op: "wait", ms: Number(st.delay_ms) });
          }
          return invoke("shortcut", "velo.run", "", { steps: normalized, task_label: opts?.task_label || "Control de juego", ...(opts || {}) });
        },
        observe: async (opts = {}) => {
          const o = opts && typeof opts === "object" ? opts : {};
          const winFilter = o.hwnd ? { hwnd: o.hwnd } : (o.window_title ? { window_title: o.window_title } : {});
          const wantLive = o.live !== false;
          const frames = Math.max(1, Math.min(8, Number(o.frames || 1)));
          const startedAt = Date.now();
          let visual = null;
          if (wantLive) {
            const st = await invokeInternal("desktop", "live", "", { op: "status" }).catch(() => null);
            if (!st?.running) {
              await invokeInternal("desktop", "live", "", {
                op: "start",
                fps: Number(o.fps || 12),
                max_width: Number(o.max_width || 960),
                quality: Number(o.quality || 72),
                ...winFilter,
              }).catch(() => null);
            }
            if (frames > 1) {
              visual = await invoke("desktop", "watch", "", {
                frames,
                interval_ms: Number(o.interval_ms || 200),
                live: true,
                only_changed: Boolean(o.only_changed),
                include_scene_map: o.include_scene_map !== false,
                ...winFilter,
              }).catch(() => null);
            } else {
              visual = await invoke("desktop", "live", "", {
                op: "peek",
                return_image: true,
                include_scene_map: o.include_scene_map !== false,
              }).catch(() => null);
            }
          }
          if (!visual || visual.ok === false) {
            visual = await invoke("desktop", "captureScreen", "", {
              format: "jpeg",
              max_width: Number(o.max_width || 960),
              quality: Number(o.quality || 75),
              fallback_map: o.include_scene_map !== false,
              ...winFilter,
            });
          }
          const [hud, mcMeta] = await Promise.all([
            o.hud !== false
              ? invokeInternal("desktop", "scanRegions", "", {
                  preset: o.preset || "minecraft_f3",
                  ocr: o.ocr !== false,
                  capture_mode: o.capture_mode || "auto",
                  ...winFilter,
                }).catch(() => null)
              : Promise.resolve(null),
            invokeInternal("desktop", "minecraft", "", { mc_action: "coords.diagnose", mc_args: winFilter }).catch(() => null),
          ]);
          const capTs = Date.now();
          const changed = visual?.changed ?? null;
          const uiRes = await invokeInternal("desktop", "minecraft", "", {
            mc_action: "ui.classify",
            mc_args: { parsed: hud?.parsed || null, ocr_text: hud?.ocr_text || "" },
          }).catch(() => null);
          return {
            ok: Boolean(visual?.ok !== false),
            mode: wantLive ? "live" : "capture",
            frame_id: visual?.seq != null ? "live_" + visual.seq : "cap_" + capTs,
            capture_timestamp: capTs,
            frame_age_ms: Math.max(0, capTs - startedAt),
            geometry_version: mcMeta?.geometry_version || null,
            capture_backend: wantLive && visual?.ok !== false ? "live_frame_hub" : "capture_screen",
            ui_state: uiRes?.ui_state || "unknown",
            secondary_states: uiRes?.secondary_states || [],
            frames,
            seq: visual?.seq ?? null,
            changed,
            verification_status: changed === true ? "confirmed_change" : changed === false ? "no_change" : "unverified",
            scene_map: visual?.scene_map || null,
            hud: hud ? { parsed: hud.parsed || null, day_phase: hud.full?.day_phase ?? null, avg_lum: hud.full?.avg_lum ?? null } : null,
            visual,
          };
        },
        actAndObserve: async (steps = [], opts = {}) => {
          const o = opts && typeof opts === "object" ? opts : {};
          const list = Array.isArray(steps) ? steps : [];
          const normalized = [];
          for (const st of list) {
            if (!st || typeof st !== "object") continue;
            normalized.push({ mode: "game", physical: true, raw_input: true, hold_ms: 64, settle_ms: 26, ...st });
            if (Number(st.delay_ms) > 0) normalized.push({ op: "wait", ms: Number(st.delay_ms) });
          }
          const actionStartedAt = Date.now();
          const action = normalized.length > 0
            ? await invoke("shortcut", "velo.run", "", { steps: normalized, task_label: o.task_label || "Juego: Act + Observe" })
            : { ok: true, skipped: true };
          const actionCompletedAt = Date.now();
          await sleep(Math.max(40, Number(o.settle_ms || 120)));
          const obs = await desktop.game.observe(o);
          return {
            ok: Boolean(action?.ok !== false && obs?.ok !== false),
            action_started_at: actionStartedAt,
            action_completed_at: actionCompletedAt,
            frame_id: obs?.frame_id || null,
            frame_age_ms: obs?.frame_age_ms ?? null,
            geometry_version: obs?.geometry_version || null,
            ui_state: obs?.ui_state || "unknown",
            changed: obs?.changed ?? null,
            verification_status: action?.ok === false ? "action_failed" : (obs?.verification_status || "unverified"),
            action,
            observation: obs,
          };
        },
        calibrateCamera: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "calibrateCamera", mc_args: opts || {} }),
        coords: {
          convert: (point, from = "capture", to = "screen", opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "coords.convert", mc_args: { point, from, to, ...(opts || {}) } }),
          diagnose: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "coords.diagnose", mc_args: opts || {} }),
        },
        ui: {
          classify: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "ui.classify", mc_args: opts || {} }),
        },
        crafting: {
          observe: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "crafting.observe", mc_args: opts || {} }),
          inspectRecipe: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "crafting.inspectRecipe", mc_args: opts || {} }),
          pickItem: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "crafting.pickItem", mc_args: opts || {} }),
          placeIngredient: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "crafting.placeIngredient", mc_args: opts || {} }),
          takeResult: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "crafting.takeResult", mc_args: opts || {} }),
          returnHeldItem: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "crafting.returnHeldItem", mc_args: opts || {} }),
          craft: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "crafting.craft", mc_args: opts || {} }),
        },
        inventory: {
          inspect: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "inventory.inspect", mc_args: opts || {} }),
          selectHotbarSlot: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "inventory.selectHotbarSlot", mc_args: typeof opts === "number" ? { slot: opts } : (opts || {}) }),
          inspectSlot: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "inventory.inspectSlot", mc_args: opts || {} }),
          moveItem: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "inventory.moveItem", mc_args: opts || {} }),
          splitStack: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "inventory.splitStack", mc_args: opts || {} }),
        },
        emi: {
          focusSearch: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "emi.focusSearch", mc_args: opts || {} }),
          search: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "emi.search", mc_args: typeof opts === "string" ? { query: opts } : (opts || {}) }),
          openRecipe: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "emi.openRecipe", mc_args: opts || {} }),
          readRecipe: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "emi.readRecipe", mc_args: opts || {} }),
          close: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "emi.close", mc_args: opts || {} }),
        },
        create: {
          inspectSetup: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "create.inspectSetup", mc_args: opts || {} }),
          verifyPressOverDepot: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "create.verifyPressOverDepot", mc_args: opts || {} }),
          checkRotation: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "create.checkRotation", mc_args: opts || {} }),
          checkProcessing: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "create.checkProcessing", mc_args: opts || {} }),
        },
        memory: {
          get: (sessionId) => invoke("desktop", "minecraft", "", { mc_action: "memory.get", mc_args: { session_id: sessionId } }),
          update: (patch, sessionId) => invoke("desktop", "minecraft", "", { mc_action: "memory.update", mc_args: { patch, session_id: sessionId } }),
          reset: (sessionId) => invoke("desktop", "minecraft", "", { mc_action: "memory.reset", mc_args: { session_id: sessionId } }),
          planRecipe: (recipe, sessionId) => invoke("desktop", "minecraft", "", { mc_action: "memory.planRecipe", mc_args: { recipe, session_id: sessionId } }),
        },
        recorder: {
          trace: (opts = {}) => invoke("desktop", "minecraft", "", { mc_action: "recorder.trace", mc_args: opts || {} }),
          clear: () => invoke("desktop", "minecraft", "", { mc_action: "recorder.clear", mc_args: {} }),
          replay: (frames = []) => invoke("desktop", "minecraft", "", { mc_action: "recorder.replay", mc_args: { frames } }),
        },
      },
      record: (opts = {}) => invoke("desktop", "record", "", typeof opts === "string" ? { op: opts } : (opts || {})),
      watch: (opts = {}) => invoke("desktop", "watch", "", opts || {}),
      window: (selector) => {
        const base = typeof selector === "number" ? { hwnd: selector } : typeof selector === "string" ? { window_title: selector } : { ...(selector || {}) };
        const winCall = (op, opts = {}) => invoke("desktop", "window_op", "", { op, base, opts });
        return {
          snapshot: (opts = {}) => winCall("snapshot", opts),
          understand: (opts = {}) => invoke("desktop", "understand", "", { ...base, ...(opts || {}) }),
          readText: () => winCall("readText", {}),
          capture: (opts = {}) => winCall("capture", opts),
          waitFor: (q, opts = {}) => winCall("waitFor", typeof q === "string" ? { query: q, ...opts } : { ...(q || {}), ...opts }),
          click: (target, opts = {}) => winCall("click", typeof target === "string" && target.startsWith("@") ? { ref: target, ...opts } : typeof target === "string" ? { target, ...opts } : { ...(target || {}), ...opts }),
          type: (targetOrText, maybeText, opts = {}) => winCall("type", maybeText === undefined ? { text: String(targetOrText), ...opts } : typeof targetOrText === "string" && targetOrText.startsWith("@") ? { ref: targetOrText, text: String(maybeText), ...opts } : { target: String(targetOrText), text: String(maybeText), ...opts }),
          hotkey: (keys, opts = {}) => winCall("hotkey", { keys, ...opts }),
          scroll: (delta = -360, opts = {}) => winCall("scroll", { delta, ...opts }),
          focus: (opts = {}) => invoke("desktop", "focus", "", { ...base, ...opts }),
          close: (opts = {}) => invoke("desktop", "close", "", { ...base, ...opts }),
        };
      }
    };

    const sh = (cmd, opts = {}) => invoke("shortcut", "sh", "", { command: String(cmd || ""), ...(opts || {}) });
    sh.exec = (bin, args = [], opts = {}) => invoke("shortcut", "sh.exec", "", { bin: String(bin || ""), args: Array.isArray(args) ? args : [], ...(opts || {}) });
    sh.bg = (cmd, opts = {}) => invoke("shortcut", "sh.bg", "", { command: String(cmd || ""), ...(opts || {}) });
    sh.pipeline = (steps, opts = {}) => invoke("shortcut", "sh.pipeline", "", { steps: Array.isArray(steps) ? steps : [], ...(opts || {}) });
    sh.git = (op, args = [], opts = {}) => sh.exec("git", [String(op || "status"), ...(Array.isArray(args) ? args : [])], opts);
    sh.tail = (p, opts = {}) => invoke("zulvako", "Shell", "tail_file", { path: String(p || ""), ...(opts || {}) });
    sh.batch = async (cmds, opts = {}) => {
      const list = Array.isArray(cmds) ? cmds : [];
      if (opts && opts.parallel) return parallel(list.map((c) => () => sh(c, opts)), opts);
      const out = [];
      for (const c of list) out.push(await sh(c, opts));
      return out;
    };
    sh.closeSession = (session = "default") => invoke("shortcut", "sh.closeSession", "", session === true ? { all: true } : { session: String(session || "default") });
    sh.session = (name = "default") => {
      const sName = String(name || "default");
      return {
        name: sName,
        run: (cmd, opts = {}) => sh(cmd, { ...(opts || {}), session: sName }),
        close: () => sh.closeSession(sName),
      };
    };
    const workspace = {
      bootstrap: (p, opts = {}) => invoke("shortcut", "workspace.bootstrap", "", { ...(p ? { path: String(p) } : {}), ...(opts || {}) }),
    };
    const velo = desktop;
    const files = {
      read: (p, opts = {}) => invoke("shortcut", "files.read", "", { path: String(p || ""), ...(opts || {}) }),
      toMarkdown: (p, opts = {}) => invoke("zulvako", "Workspace", "file_to_markdown", { path: String(p || ""), ...(opts || {}) }),
      write: (p, content, opts = {}) => invoke("shortcut", "files.write", "", { path: String(p || ""), content: String(content ?? ""), ...(opts || {}) }),
      list: (p = ".", opts = {}) => invoke("shortcut", "files.list", "", { path: String(p || "."), ...(opts || {}) }),
      exists: (p) => invoke("shortcut", "files.exists", "", { path: String(p || "") }),
      viewImage: (p, opts = {}) => invoke("desktop", "viewImage", "", typeof p === "string" ? { path: p, ...(opts || {}) } : (p || {})),
      readLines: (p, startLine = 1, endLine) => invoke("shortcut", "files.readLines", "", { path: String(p || ""), start_line: startLine, ...(endLine !== undefined ? { end_line: endLine } : {}) }),
      readBatch: (requests, opts = {}) => invoke("shortcut", "files.readBatch", "", { requests: Array.isArray(requests) ? requests : [], ...(opts || {}) }),
      patch: (p, oldText, newText, opts = {}) => invoke("shortcut", "files.patch", "", { path: String(p || ""), old_text: String(oldText ?? ""), new_text: String(newText ?? ""), ...(opts || {}) }),
      editLines: (p, edits, opts = {}) => invoke("shortcut", "files.editLines", "", { path: String(p || ""), edits: Array.isArray(edits) ? edits : [], ...(opts || {}) }),
      insertLines: (p, line, content, opts = {}) => invoke("shortcut", "files.insertLines", "", { path: String(p || ""), line, content: String(content ?? ""), ...(opts || {}) }),
      deleteLines: (p, start, end, opts = {}) => invoke("shortcut", "files.deleteLines", "", { path: String(p || ""), start, ...(end !== undefined ? { end } : {}), ...(opts || {}) }),
      diff: (p, opts = {}) => invoke("shortcut", "files.diff", "", { path: String(p || ""), ...(opts || {}) }),
      grep: (p = ".", pattern = "", opts = {}) => invoke("shortcut", "files.grep", "", { path: String(p || "."), pattern: String(pattern || ""), ...(opts || {}) }),
      tree: (p = ".", opts = {}) => invoke("shortcut", "files.tree", "", { path: String(p || "."), ...(opts || {}) }),
      outline: (p) => invoke("shortcut", "files.outline", "", { path: String(p || "") }),
      readSymbol: (p, name, opts = {}) => invoke("shortcut", "files.readSymbol", "", { path: String(p || ""), name: String(name || ""), ...(opts || {}) }),
      multiPatch: (edits, opts = {}) => invoke("shortcut", "files.multiPatch", "", { edits: Array.isArray(edits) ? edits : [], ...(opts || {}) }),
      applyAndCheck: (edits, opts = {}) => invoke("shortcut", "files.applyAndCheck", "", { edits: Array.isArray(edits) ? edits : [], ...(opts || {}) }),
      findAndReplaceBatch: (dir, find, replace, opts = {}) => invoke("shortcut", "files.findAndReplaceBatch", "", { dir: String(dir || "."), find: String(find ?? ""), replace: String(replace ?? ""), ...(opts || {}) }),
      checkSyntax: (paths) => invoke("shortcut", "files.checkSyntax", "", { paths: Array.isArray(paths) ? paths : [String(paths || "")] }),
      undoLast: (p) => invoke("shortcut", "files.undoLast", "", p ? { path: String(p) } : {}),
      removeTempDir: (p) => invoke("shortcut", "files.removeTempDir", "", typeof p === "string" ? { path: p } : (p || {})),
    };
    const debug = {
      diagnostics: (opts = {}) => invoke("shortcut", "debug.diagnostics", "", opts || {}),
      trace: (traceId) => invoke("shortcut", "debug.trace", "", { trace_id: String(traceId || "") }),
    };
    const help = (query = "", opts = {}) => invoke("shortcut", "help", "", { query: String(query || ""), include_dts: true, ...(opts || {}) });
    const snippets = {
      run: (name, input = {}) => invoke("shortcut", "snippets", "", { op: "run", name: String(name || ""), ...(input || {}) }),
      list: () => invoke("shortcut", "snippets", "", { op: "list" }),
      get: (name) => invoke("shortcut", "snippets", "", { op: "get", name: String(name || "") }),
      save: (name, snippetCode, description = "") => invoke("shortcut", "snippets", "", { op: "save", name: String(name || ""), code: String(snippetCode || ""), description: String(description || "") }),
      delete: (name) => invoke("shortcut", "snippets", "", { op: "delete", name: String(name || "") }),
    };
    const jobs = {
      start: (domain, action, args = {}, label = "") => invoke("jobs", "start", "", { domain, action, args, label }),
      status: (id) => invoke("jobs", "status", "", { job_id: String(id || "") }),
      list: () => invoke("jobs", "list", "", {}),
      logs: (id, opts = {}) => invoke("jobs", "logs", "", { job_id: String(id || ""), ...(opts || {}) }),
      stop: (id) => invoke("jobs", "cancel", "", { job_id: String(id || "") }),
      cancel: (id) => invoke("jobs", "cancel", "", { job_id: String(id || "") }),
    };
    const docs = {
      read: (p, opts = {}) => invoke("shortcut", "files.read", "", { path: String(p || ""), ...(opts || {}) }),
      toMarkdown: (p, opts = {}) => invoke("zulvako", "Workspace", "file_to_markdown", { path: String(p || ""), ...(opts || {}) }),
      write: (p, opts = {}) => invoke("shortcut", "files.write", "", { path: String(p || ""), ...(opts || {}) }),
      wordRead: (p, opts = {}) => invoke("zulvako", "Workspace", "word_read", { path: String(p || ""), ...(opts || {}) }),
      wordCreate: (p, opts = {}) => invoke("zulvako", "Workspace", "word_create", { path: String(p || ""), ...(opts || {}) }),
      pdfRead: (p, opts = {}) => invoke("zulvako", "Workspace", "pdf_read", { path: String(p || ""), ...(opts || {}) }),
      pdfCreate: (p, opts = {}) => {
        const o = typeof opts === "string" ? { text: opts } : (opts && typeof opts === "object" ? opts : {});
        return invoke("zulvako", "Workspace", "pdf_create", { path: String(p || ""), ...o });
      },
      excelRead: (p, opts = {}) => invoke("zulvako", "Workspace", "excel_read", { path: String(p || ""), ...(opts && typeof opts === "object" ? opts : {}) }),
      excelWrite: (p, opts = {}) => invoke("zulvako", "Workspace", "excel_write", { path: String(p || ""), ...(Array.isArray(opts) ? { rows: opts } : (opts && typeof opts === "object" ? opts : {})) }),
      csv: (p, opts = {}) => {
        if (typeof opts === "string") {
          const m = opts.toLowerCase() === "write" ? "write" : "read";
          return invoke("zulvako", "Workspace", "csv_read_write", { path: String(p || ""), mode: m });
        }
        if (Array.isArray(opts)) {
          return invoke("zulvako", "Workspace", "csv_read_write", { path: String(p || ""), rows: opts });
        }
        return invoke("zulvako", "Workspace", "csv_read_write", { path: String(p || ""), ...(opts && typeof opts === "object" ? opts : {}) });
      },
    };
    const web = {
      testConnection: (opts = {}) => invoke("zulvako", "Browser", "test_connection", typeof opts === "string" ? { url: opts } : (opts || {})),
      httpGet: (url, opts = {}) => invoke("zulvako", "Browser", "http_request", { url: String(url || ""), method: "GET", ...(opts || {}) }),
      fetch: (url, opts = {}) => invoke("zulvako", "Browser", "http_request", { url: String(url || ""), ...(opts || {}) }),
      dnsResolve: (host) => invoke("zulvako", "Browser", "dns_resolve", { domain: String(host || "") }),
    };
    const sys = {
      telemetry: () => invoke("zulvako", "Machine", "get_telemetry", {}),
      processes: (opts = {}) => invoke("zulvako", "Machine", "list_processes", opts || {}),
      clipboard: () => invoke("zulvako", "Machine", "get_clipboard", {}),
      env: () => invoke("zulvako", "Machine", "get_environment_info", {}),
      networkInfo: () => invoke("zulvako", "Machine", "network_info", {}),
      lastErrors: (opts = {}) => invoke("shortcut", "debug.diagnostics", "", { only_errors: true, ...(opts || {}) }),
      services: async (opts = {}) => {
        const filter = typeof opts === "string" ? opts : (opts && (opts.filter || opts.name) || "");
        const safeFilter = String(filter).replace(/'/g, "");
        const psCmd = safeFilter
          ? "Get-Service | Where-Object { $_.Name -like '*" + safeFilter + "*' -or $_.DisplayName -like '*" + safeFilter + "*' } | Select-Object -First 60 Name,DisplayName,@{n='Status';e={$_.Status.ToString()}} | ConvertTo-Json -Compress"
          : "Get-Service | Select-Object -First 60 Name,DisplayName,@{n='Status';e={$_.Status.ToString()}} | ConvertTo-Json -Compress";
        const ps = await invoke("zulvako", "Shell", "run_powershell", { command: psCmd });
        const raw = (ps && ps.data && ps.data.stdout) || (ps && ps.stdout) || "";
        try {
          const parsed = JSON.parse(raw);
          const list = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
          return { ok: true, count: list.length, services: list };
        } catch {
          return { ok: Boolean(ps && ps.ok), count: 0, services: [], raw: String(raw).slice(0, 500) };
        }
      },
    };
    const state = {
      set: (key, value) => invoke("state", "set", "", { key: String(key ?? ""), value }),
      get: function(key, fallback) { return invoke("state", "get", "", { key: String(key ?? ""), hasFallback: arguments.length > 1, fallback }); },
      del: (key) => invoke("state", "del", "", { key: String(key ?? "") }),
      keys: () => invoke("state", "keys", "", {}),
      clear: () => invoke("state", "clear", "", {}),
      stats: () => invoke("state", "stats", "", {}),
      getOrSet: async (key, fn) => {
        const cur = await invoke("state", "get", "", { key: String(key ?? ""), hasFallback: false });
        if (cur !== null && cur !== undefined) return cur;
        const val = typeof fn === "function" ? await fn() : fn;
        await invoke("state", "set", "", { key: String(key ?? ""), value: val });
        return val;
      },
    };
    const browser = {
      status: (opts = {}) => invoke("browser", "status", "", opts || {}),
      launch: (opts = {}) => invoke("browser", "launch", "", opts || {}),
      targets: (opts = {}) => invoke("browser", "targets", "", opts || {}),
      open: (opts = {}) => invoke("browser", "open", "", typeof opts === "string" ? { url: opts } : (opts || {})),
      dom: (opts = {}) => invoke("browser", "dom", "", opts || {}),
      click: (opts = {}) => invoke("browser", "click", "", typeof opts === "string" ? { selector: opts } : (opts || {})),
      fill: (opts = {}) => invoke("browser", "fill", "", opts || {}),
      eval: (opts = {}) => invoke("browser", "eval", "", typeof opts === "string" ? { expr: opts } : (opts || {})),
      screenshot: (opts = {}) => invoke("browser", "screenshot", "", opts || {}),
      closeTab: (targetId, opts = {}) => invoke("browser", "closeTab", "", typeof targetId === "string" ? { target_id: targetId, ...(opts || {}) } : (targetId || {})),
      stop: (opts = {}) => invoke("browser", "stop", "", opts || {}),
      console: (opts = {}) => invoke("browser", "console", "", opts || {}),
      network: (opts = {}) => invoke("browser", "network", "", opts || {}),
      perf: (opts = {}) => invoke("browser", "perf", "", opts || {}),
      a11y: (opts = {}) => invoke("browser", "a11y", "", opts || {}),
      storage: (opts = {}) => invoke("browser", "storage", "", opts || {}),
      emulate: (opts = {}) => invoke("browser", "emulate", "", typeof opts === "string" ? { preset: opts } : (opts || {})),
      hover: (opts = {}) => invoke("browser", "hover", "", typeof opts === "string" ? { selector: opts } : (opts || {})),
      scroll: (opts = {}) => invoke("browser", "scroll", "", typeof opts === "string" ? { direction: opts } : (opts || {})),
      press: (opts = {}) => invoke("browser", "press", "", typeof opts === "string" ? { key: opts } : (opts || {})),
      waitFor: (opts = {}) => invoke("browser", "wait_for", "", typeof opts === "string" ? { selector: opts } : (opts || {})),
      styles: (opts = {}) => invoke("browser", "styles", "", typeof opts === "string" ? { selector: opts } : (opts || {})),
      reload: (opts = {}) => invoke("browser", "reload", "", opts || {}),
      elementShot: (opts = {}) => invoke("browser", "element_shot", "", typeof opts === "string" ? { selector: opts } : (opts || {})),
      audit: (opts = {}) => invoke("browser", "audit", "", opts || {}),
      markdown: (opts = {}) => invoke("browser", "markdown", "", opts || {}),
    };

    const console = {
      log: (...a) => __hostLog("log", a.map((x) => (typeof x === "string" ? x : _stringify(x))).join(" ")),
      warn: (...a) => __hostLog("warn", a.map((x) => (typeof x === "string" ? x : _stringify(x))).join(" ")),
      error: (...a) => __hostLog("error", a.map((x) => (typeof x === "string" ? x : _stringify(x))).join(" ")),
    };
    const sleep = (ms) => invoke("sleep", ms, "", {});
    const wait = sleep;
    const parallel = async (tasks, opts = {}) => {
      const list = Array.isArray(tasks) ? tasks : [];
      const limit = Math.min(Math.max(Number(opts?.concurrency || 6), 1), 16);
      const results = new Array(list.length);
      let idx = 0;
      const worker = async () => {
        while (idx < list.length) {
          const cur = idx++;
          const item = list[cur];
          results[cur] = typeof item === "function" ? await item() : await item;
        }
      };
      await Promise.all(Array.from({ length: Math.min(limit, list.length) }, () => worker()));
      return results;
    };
    const mapLimit = async (items, limit, fn) => {
      const list = Array.isArray(items) ? items : [];
      const cap = Math.min(Math.max(Number(limit || 4), 1), 16);
      const out = new Array(list.length);
      let idx = 0;
      const worker = async () => {
        while (idx < list.length) {
          const cur = idx++;
          out[cur] = await fn(list[cur], cur);
        }
      };
      await Promise.all(Array.from({ length: Math.min(cap, list.length) }, () => worker()));
      return out;
    };
    const retry = async (fn, opts = {}) => {
      const times = Math.min(Math.max(Number(opts?.times ?? 2), 1), 5);
      const delayMs = Math.min(Math.max(Number(opts?.delay_ms ?? 200), 0), 5000);
      let lastErr;
      for (let attempt = 1; attempt <= times; attempt++) {
        try { return await fn(attempt); }
        catch (err) {
          lastErr = err;
          if (attempt < times && delayMs > 0) await sleep(delayMs);
        }
      }
      throw lastErr;
    };
    const batch = (calls, opts = {}) => {
      const list = Array.isArray(calls) ? calls : [];
      if (list.length > 0 && typeof list[0] === "function") return parallel(list, opts);
      return invoke("batch", "run", "", { calls: list, ...(opts || {}) });
    };
    const session = {};
    const sakiro = zulvako;

    return async function runUserCode(sakiro, zulvako, z, desktop, velo, console, sleep, wait, parallel, mapLimit, retry, session, sh, files, help, snippets, jobs, state, browser, plugins, workspace, docs, web, sys, debug, batch) {
      "use strict";\n`;
export const VM_SUFFIX = `\n    }.bind(null, sakiro, zulvako, zulvako, desktop, velo, console, sleep, wait, parallel, mapLimit, retry, session, sh, files, help, snippets, jobs, state, browser, plugins, workspace, docs, web, sys, debug, batch);
  })`;
