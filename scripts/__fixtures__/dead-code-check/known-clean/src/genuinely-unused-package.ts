/**
 * Negative control for the clean fixture.
 *
 * `known-clean` proves the analyzer emits nothing for shapes it used to misread. This file
 * proves the opposite direction: an external package import that is genuinely never used IS
 * reported. Without it, the clean fixture could pass merely because the analyzer is silent
 * about every package import.
 */
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';

export function readFromDisk(path: string): string {
  return readFileSync(path, 'utf8');
}

export const declaredButUnread = 'never referenced';