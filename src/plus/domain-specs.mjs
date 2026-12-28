/**
 * SAKIRO v3.0 — CANONICAL 6-DOMAIN ARCHITECTURE
 * Clean, zero-bloat domains: Workspace (Velo + Files/Docs), Terminal, System, Web (CDP), Code, Guide.
 */

import { SIMPLE_ACTIONS } from "./simple-actions.mjs";
import { VELO_ACTIONS } from "./velo-domain.mjs";

export const CLOUDFLARE_TOOL_NAMES = new Set(["search", "execute"]);
export const COMPACT_TOOL_NAMES = new Set(["Search", "Code", "Terminal", "Plus"]);

export const PLUS_DOMAIN_SPECS = [
  {
    name: "Workspace",
    description:
      "Motor de escritorio Velo (.NET 10 headless, más rápido que Skydive: velo_run, velo_see, velo_act, velo_record, velo_service; UIA+OCR sin píxeles, actAndWait y ráfagas en 1 turno), edición quirúrgica de archivos (files.*) y documentos Office/PDF (docs.*).",
    starCapabilities: [
      "velo.understand() / velo.fastDiff() — Percepción semántica UIA+OCR con refs @N y diff incremental",
      "velo.run(steps) / velo.actAndWait(action) / velo.clickAndVerify(target) — Ráfagas y verificación visual en 1 turno",
      "files.{readLines,patch,multiPatch,outline,grep,tree} + docs.{wordRead,wordCreate,pdfRead,pdfCreate,excelRead,excelWrite}",
    ],
    executeOneLiner: 'await velo.understand({ scope: "foreground", include_ocr: true })',
    hostDomains: ["Files", "Documents", "WindowControl"],
    studioSubdomains: [],
    simpleActions: [...Object.keys(SIMPLE_ACTIONS.Workspace), ...Object.keys(VELO_ACTIONS)],
  },
  {
    name: "Terminal",
    description:
      "Terminal PowerShell pre-calentada (~25-80ms, UTF-8 garantizado), execFile directo sin shell, jobs en segundo plano, pipelines multi-paso e inspección Git/proyecto.",
    starCapabilities: [
      "sh(cmd, { cwd?, tail?, grep?, shell?: 'auto'|'cold' }) — PowerShell persistente pre-calentado",
      "sh.exec(bin, args) / sh.git(op, args) — Ejecución directa execFile ultrarrápida",
      "sh.bg(cmd) + jobs.{status,logs,stop} — Trabajos largos asincrónicos",
      "Terminal.git_inspect / project_check — Estado Git + diff y validación en 1 llamada",
    ],
    executeOneLiner: 'await sh("git status --short")',
    hostDomains: ["Shell", "Dev"],
    studioSubdomains: [],
    simpleActions: Object.keys(SIMPLE_ACTIONS.Terminal).filter(
      (a) => a !== "exec_file" && a !== "list_sessions" && a !== "close_session"
    ),
  },
  {
    name: "System",
    description:
      "Telemetría del equipo Windows (CPU, RAM, discos, procesos, servicios), portapapeles, entorno, bóveda DPAPI, política de seguridad y PSeInt.",
    starCapabilities: [
      "sys.telemetry() / sys.processes() / sys.services(filter) — Diagnóstico vivo de Windows",
      "sys.clipboard() / sys.env() — Portapapeles y variables seguras",
      "sys.lastErrors() — Últimos fallos capturados en el Flight Recorder",
    ],
    executeOneLiner: "await sys.telemetry()",
    hostDomains: ["System", "Security", "Services"],
    studioSubdomains: [],
    simpleActions: [],
  },
  {
    name: "Web",
    description:
      "Automatización nativa de Chrome/Edge vía CDP en perfil aislado (browser.* / cdp_*), peticiones HTTP protegidas contra SSRF, conectividad y DNS.",
    starCapabilities: [
      "browser.launch({ browser: 'chrome' }) -> browser.open(url) -> browser.dom() -> browser.click/fill()",
      "browser.screenshot() — Captura real del viewport vía CDP con entrega _mcp_images",
      "web.fetch(url) / web.dnsResolve(host) / web.testConnection(url)",
    ],
    executeOneLiner: 'await browser.open("https://example.com")',
    hostDomains: ["Network", "Hosts"],
    studioSubdomains: [],
    simpleActions: Object.keys(SIMPLE_ACTIONS.Web),
  },
  {
    name: "Code",
    description:
      "Code Mode v3 acelerado en Node.js: execute (sandbox node:vm blindado con compact shaping, parallel/mapLimit/batch/sleep y estado de sesión), search (.d.ts indexado), describe y snippets.",
    starCapabilities: [
      "execute({ code, compact: true }) — Orquesta 5-20 pasos multi-dominio en 1 sola llamada MCP",
      "parallel(tasks) / mapLimit(items, n, fn) / batch(calls) — Concurrencia controlada",
      "state.{get,set,keys} + snippets.{save,run,list} — Memoria entre turnos y macros reutilizables",
    ],
    executeOneLiner: "await parallel([() => sys.telemetry(), () => velo.windows()])",
    hostDomains: [],
    studioSubdomains: [],
    simpleActions: ["execute", "batch", "search", "describe", "snippet"],
  },
  {
    name: "Guide",
    description:
      "Mapa vivo de los 6 Mega-Dominios, buscador tokenizado .d.ts, recetas ejecutables, diagnóstico integral (doctor), plugins ESM y Flight Recorder.",
    starCapabilities: [
      "zulvako.Guide.overview() / recipes() / doctor({ fix: true }) — Mapa completo y auto-reparación",
      "debug.diagnostics() / debug.trace(traceId) — Flight Recorder de bugs y latencias",
      "zulvako.Guide.plugins({ op: 'list'|'reload'|'scaffold' }) — Extensibilidad ESM en caliente",
    ],
    executeOneLiner: "await debug.diagnostics({ limit: 10 })",
    hostDomains: [],
    studioSubdomains: [],
    simpleActions: ["overview", "list_domains", "list_actions", "search", "explain", "doctor", "recipes", "plugins", "diagnostics"],
  },
];
