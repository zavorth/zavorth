import { isRecord } from './primitives';

/**
 * Reports whether a simulator or slider report carries a native block tree.
 *
 * The block tree is the only simulator contract the host renders: the model
 * supplies the sliders, the formulas and the output labels, so the host never
 * ships a domain formula of its own.
 */
export function hasBlockTree(report: unknown): boolean {
  if (!isRecord(report)) return false;
  const blocks = report.blocks;
  return Array.isArray(blocks) && blocks.length > 0;
}
