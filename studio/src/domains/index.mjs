import { registerCoreDomains } from "./core-domains.mjs";
import { registerWorldDomains } from "./world-domains.mjs";
import { registerExpertDomains } from "./expert-domains.mjs";

export const ROBLOX_STUDIO_SUBDOMAINS = [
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
];

export function registerAllDomains(kernel) {
  registerCoreDomains(kernel);
  registerWorldDomains(kernel);
  registerExpertDomains(kernel);

  kernel.registerMegaDomain({
    name: "RobloxStudio",
    description:
      "Control unificado de Roblox Studio (15 sub-dominios: Studio, Instances, Properties, Scripts, Luau, World, Terrain, Lighting, UI, Assets, Physics, Selection, Playtest, Effects, Rig).",
    subdomains: ROBLOX_STUDIO_SUBDOMAINS,
    includeStudioRoutingParams: true,
  });
}
