/**
 * OAuth Provider Registry — Extracted from monolithic providers.js
 *
 * Each provider is now defined in its own module under providers/.
 * This index re-exports the full PROVIDERS map and utility functions.
 *
 * Provider modules follow the interface:
 *   { config, flowType, buildAuthUrl?, exchangeToken?, requestDeviceCode?, pollToken?, postExchange?, mapTokens }
 *
 * @module lib/oauth/providers/index
 */

import type { ZavorthProviderAuthHandler } from "../authPlane";
import { claude } from "./claude";
import { codex } from "./codex";
import { gemini } from "./gemini";
import { zavorthBridge } from "./zavorthBridge";
import { qoder } from "./qoder";
import { qwen } from "./qwen";
import { kimiCoding } from "./kimi-coding";
import { github } from "./github";
import { kiro } from "./kiro";
import { cursor } from "./cursor";
import { kilocode } from "./kilocode";
import { cline } from "./cline";

export const PROVIDERS = {
  claude,
  codex,
  "gemini-cli": gemini,
  zavorthBridge,
  qoder,
  qwen,
  "kimi-coding": kimiCoding,
  github,
  kiro,
  cursor,
  kilocode,
  cline,
} satisfies Record<string, ZavorthProviderAuthHandler>;

export default PROVIDERS;
