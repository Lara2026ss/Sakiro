/**
 * ZULVAKO — CANONICAL DOMAIN SPECS & TOOL MODE SETS
 * Extracted from plus-kernel.mjs (Modularization Block 1).
 */

import { SIMPLE_ACTIONS } from "./simple-actions.mjs";
import { PULSE_X_ACTIONS } from "./pulse-x-domain.mjs";

export const CLOUDFLARE_TOOL_NAMES = new Set(["search", "execute"]);
export const COMPACT_TOOL_NAMES = new Set(["Search", "Code", "Terminal", "Plus"]);

export const PLUS_DOMAIN_SPECS = [
  {
    name: "Workspace",
    description:
      "Automatización rápida headless de Windows y escritorio (ShunX .NET 10: desktop.understand UIA+OCR, fastDiff, actAndWait, clickAndVerify, pulse bursts en 1 turno), edición quirúrgica de archivos (files.*) y Office/PDF (docs.*).",
    starCapabilities: [
      "desktop.understand({ scope: 'foreground' }) / desktop.fastDiff() — Mapa semántico UIA + OCR y diff incremental",
      "desktop.actAndWait(action) / desktop.clickAndVerify(target) / pulse(steps) — Ráfagas UI + verificación en 1 turno",
      "files.{readLines,patch,multiPatch,outline,grep,tree} + docs.{wordRead,wordCreate,pdfRead,pdfCreate,excelRead,excelWrite}",
    ],
    executeOneLiner: 'await desktop.understand({ scope: "foreground", include_ocr: true })',
    hostDomains: ["Files", "Documents", "Orbit", "LinkedIn", "WindowControl", "Shortcuts"],
    studioSubdomains: [],
    simpleActions: [...Object.keys(SIMPLE_ACTIONS.Workspace), ...Object.keys(PULSE_X_ACTIONS)],
    prefixMap: {
      orbit_: "Orbit",
      linkedin_: "LinkedIn",
    },
  },
  {
    name: "Terminal",
    description:
      "Terminal PowerShell pre-calentada (default_session ~25-80ms, UTF-8 garantizado, shell:'cold' opcional), execFile directo sin shell, jobs en segundo plano, pipelines multi-paso e inspección Git/proyecto con cero fricción personal.",
    starCapabilities: [
      "sh(cmd, { cwd?, tail?, grep?, shell?: 'auto'|'cold' }) — PowerShell persistente pre-calentado",
      "sh.exec(bin, args) / sh.git(op, args) — Ejecución directa execFile ultrarrápida",
      "sh.bg(cmd) + jobs.{status,logs,stop} — Trabajos largos asincrónicos",
      "Terminal.git_inspect / project_check — Estado Git + diff y validación de proyecto en 1 llamada",
    ],
    executeOneLiner: 'await sh("git status --short")',
    hostDomains: ["Shell", "Dev", "Workflows"],
    studioSubdomains: [],
    simpleActions: Object.keys(SIMPLE_ACTIONS.Terminal).filter(
      (a) => a !== "exec_file" && a !== "list_sessions" && a !== "close_session"
    ),
  },
  {
    name: "System",
    description:
      "Telemetría del equipo Windows (CPU, RAM instalada/usable, discos, procesos, servicios), portapapeles, entorno, bóveda DPAPI, política de seguridad y ejecución PSeInt.",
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
      "Automatización nativa de Chrome/Edge vía CDP en perfil aislado (browser.* / cdp_*), peticiones HTTP protegidas contra SSRF, diagnóstico de conectividad y resolución DNS.",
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
      "Cloudflare Code Mode acelerado en Node.js 24: execute (sandbox node:vm con barrera real de realm, compilación cacheada, parallel/mapLimit/batch/sleep y estado de sesión), search (.d.ts indexado), describe y snippets.",
    starCapabilities: [
      "execute({ code }) — Orquesta 5-20 pasos multi-dominio en 1 sola llamada MCP",
      "parallel(tasks) / mapLimit(items, n, fn) / batch(calls) — Concurrencia controlada",
      "state.{get,set,keys} + snippets.{save,run,list} — Memoria entre turnos y macros reutilizables",
    ],
    executeOneLiner: 'await parallel([() => sys.telemetry(), () => desktop.windows()])',
    hostDomains: [],
    studioSubdomains: [],
    simpleActions: ["execute", "batch", "search", "describe", "snippet"],
  },
  {
    name: "RobloxStudio",
    description:
      "Ingeniería en vivo para Roblox Studio (15 subdominios: instancias, scripts Luau, mundo, terreno, iluminación, UI, física, rigging, playtest).",
    starCapabilities: [
      "roblox.status() / roblox.execute(luauCode) — Inspección y ejecución Luau en Studio",
      "roblox.{listInstances,getScript,setScript,playtest} — Edición de scripts y pruebas",
    ],
    executeOneLiner: "await roblox.status()",
    hostDomains: [],
    studioSubdomains: [
      "Studio",
      "Instances",
      "Properties",
      "Scripts",
      "Luau",
      "World",
      "Terrain",
      "Lighting",
      "UI",
      "Assets",
      "Physics",
      "Selection",
      "Playtest",
      "Effects",
      "Rig",
    ],
    studioMega: "RobloxStudio",
    includeStudioRoutingParams: true,
    simpleActions: [],
  },
  {
    name: "Guide",
    description:
      "Mapa vivo de los 7 Mega-Dominios, buscador tokenizado .d.ts, recetas ejecutables, diagnóstico integral de herramientas (doctor), gestión de plugins ESM y Flight Recorder de errores/trazas.",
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
