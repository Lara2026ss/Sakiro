/**
 * SAKIRO v3.0 — VELO DESKTOP ENGINE BARREL
 * Headless .NET 10 Windows automation faster and leaner than Skydive.
 */
export {
  VELO_EXE,
  VELO_PORT,
  VELO_URL,
  getVeloConfigPath,
  loadVeloConfig,
  saveVeloConfig,
  applyVeloConfigLive,
  ensureVeloService,
  callVeloService,
  pingVelo,
  readVeloToken,
  notifyHudStateBestEffort,
} from "./velo/client.mjs";
import { VELO_ACTIONS_PART1 } from "./velo/actions-part1.mjs";
import { VELO_ACTIONS_PART2 } from "./velo/actions-part2.mjs";

export const VELO_ACTIONS = {
  ...VELO_ACTIONS_PART1,
  ...VELO_ACTIONS_PART2,
};
