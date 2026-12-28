/** Canonical 10 Active Local Domains Registry for Sakiro Host Engine. */

import { createDevDomain } from "./dev.mjs";
import { createDocumentsDomain } from "./documents.mjs";
import { createFilesDomain } from "./files.mjs";
import { createHostsDomain } from "./hosts.mjs";
import { createNetworkDomain } from "./network.mjs";
import { createSecurityDomain } from "./security.mjs";
import { createServicesDomain } from "./services.mjs";
import { createShellDomain } from "./shell.mjs";
import { createSystemDomain } from "./system.mjs";
import { createWindowControlDomain } from "./window-control.mjs";

export const CANONICAL_DOMAINS = [
  "Files",
  "Documents",
  "Shell",
  "System",
  "Network",
  "Hosts",
  "Dev",
  "Security",
  "WindowControl",
  "Services",
];

export function registerAllDomains(engine) {
  const factories = [
    createFilesDomain,
    createDocumentsDomain,
    createShellDomain,
    createSystemDomain,
    createNetworkDomain,
    createHostsDomain,
    createDevDomain,
    createSecurityDomain,
    createWindowControlDomain,
    createServicesDomain,
  ];
  for (const factory of factories) {
    engine.registerDomain(factory());
  }
}
