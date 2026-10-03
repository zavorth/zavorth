import type { ZavorthPaletteEntry, ZavorthPaletteQueryResult } from './ZavorthPaletteEntry.js';

function normalize(value: string): string {
  return String(value || '').trim().toLowerCase();
}

function isSubsequence(query: string, target: string): boolean {
  let index = 0;
  for (let i = 0; i < target.length && index < query.length; i += 1) {
    if (target[i] === query[index]) {
      index += 1;
    }
  }
  return index === query.length;
}

function scoreMatch(query: string, target: string): number {
  if (target === query) return 1000;
  if (target.startsWith(query)) return 700;
  const wordIndex = target.indexOf(` ${query}`);
  if (wordIndex >= 0) return 600 - Math.min(wordIndex, 100);
  return 200;
}

export function fuzzySearchPalette(
  entries: ZavorthPaletteEntry[],
  rawQuery: string,
  limit = 20,
): ZavorthPaletteQueryResult[] {
  const query = normalize(rawQuery);
  if (!query) {
    const ranked = entries
      .map((entry) => ({
        entry,
        score: entry.suggested ? 100 : 50,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
    return ranked;
  }

  const results: ZavorthPaletteQueryResult[] = [];
  for (const entry of entries) {
    const command = normalize(entry.command);
    const title = normalize(entry.title);
    const keywords = entry.keywords.map(normalize);

    if (command === query) {
      results.push({ entry, score: 1000 });
      continue;
    }

    if (command.startsWith(query)) {
      results.push({ entry, score: 700 });
      continue;
    }

    const fuzzyTargets = [title, ...keywords];
    let best = -1;
    for (const partial of fuzzyTargets) {
      if (isSubsequence(query, partial)) {
        const partialScore = scoreMatch(query, partial);
        if (partialScore > best) {
          best = partialScore;
        }
      }
    }
    if (best > 0) {
      results.push({ entry, score: best });
    }
  }

  return results.sort((a, b) => b.score - a.score).slice(0, limit);
}
