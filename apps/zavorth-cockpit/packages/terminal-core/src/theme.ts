import chalk, { Chalk } from "chalk";
import { codex_PALETTE } from "./palette.js";

// Shared terminal color theme that respects NO_COLOR and FORCE_COLOR.

const hasForceColor =
  typeof process.env.FORCE_COLOR === "string" &&
  process.env.FORCE_COLOR.trim().length > 0 &&
  process.env.FORCE_COLOR.trim() !== "0";

const baseChalk = process.env.NO_COLOR && !hasForceColor ? new Chalk({ level: 0 }) : chalk;

const hex = (value: string) => baseChalk.hex(value);

/** Shared terminal theme color functions. */
export const theme = {
  accent: hex(codex_PALETTE.accent),
  accentBright: hex(codex_PALETTE.accentBright),
  accentDim: hex(codex_PALETTE.accentDim),
  info: hex(codex_PALETTE.info),
  success: hex(codex_PALETTE.success),
  warn: hex(codex_PALETTE.warn),
  error: hex(codex_PALETTE.error),
  muted: hex(codex_PALETTE.muted),
  heading: baseChalk.bold.hex(codex_PALETTE.accent),
  command: hex(codex_PALETTE.accentBright),
  option: hex(codex_PALETTE.warn),
} as const;

/** Return true when color styling is active. */
export const isRich = () => baseChalk.level > 0;

/** Conditionally apply a color function based on caller rich-output state. */
export const colorize = (rich: boolean, color: (value: string) => string, value: string) =>
  rich ? color(value) : value;
