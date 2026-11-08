import { fnv1aUtf16 } from "./fnv1a.js";

export function codexDayHash(now: Date): number {
  return fnv1aUtf16(`${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`);
}

export function isCodexDay(now: Date): boolean {
  return codexDayHash(now) % 16 === 3;
}

export const zavorthDayHash = codexDayHash;
export const isZavorthDay = isCodexDay;
