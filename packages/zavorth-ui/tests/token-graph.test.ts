import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * The token graph is a contract: a name that is referenced must exist.
 *
 * CSS fails silently when a custom property is missing, so a typo in a
 * reference is invisible until an operator sees a transparent surface. This
 * suite turns that silence into a failing test.
 */

const CSS_FILES = [
  '../src/tokens/static.css',
  '../src/tokens/skin.css',
  '../src/tokens/foundation.css',
  '../src/tokens/alias.css',
  '../src/tokens/specific.css',
  '../src/tokens/tokens.css',
  '../src/motion/motion.css',
  '../src/primitives/primitives.css',
  '../src/base.css',
  '../src/tailwind.css',
] as const;

function readCss(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

/** A custom property together with the rule that declares it. */
interface Declaration {
  readonly name: string;
  readonly selector: string;
}

/**
 * Reads every custom property a stylesheet declares, with its rule.
 *
 * The rule matters: the skin tier declares the same palette twice — once for
 * light and once for dark — and that is an override on purpose, not a
 * duplicated token.
 */
function collectDeclarations(css: string): Declaration[] {
  const declarations: Declaration[] = [];

  for (const block of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = (block[1] as string).trim().replace(/\s+/g, ' ');
    for (const declaration of (block[2] as string).matchAll(/(--zv-[a-z0-9-]+)\s*:/g)) {
      declarations.push({ name: declaration[1] as string, selector });
    }
  }

  return declarations;
}

function collectReferences(css: string): string[] {
  return [...css.matchAll(/var\((--zv-[a-z0-9-]+)/g)].map((match) => match[1] as string);
}

const declared = new Set<string>();
const referenced = new Map<string, Set<string>>();

for (const file of CSS_FILES) {
  const css = readCss(file);
  for (const { name } of collectDeclarations(css)) {
    declared.add(name);
  }
  for (const name of collectReferences(css)) {
    const owners = referenced.get(name) ?? new Set<string>();
    owners.add(file);
    referenced.set(name, owners);
  }
}

describe('the token graph', () => {
  it('declares every token it references', () => {
    const dangling = [...referenced.entries()]
      .filter(([name]) => !declared.has(name))
      .map(([name, owners]) => `${name} (used by ${[...owners].join(', ')})`);

    expect(dangling).toEqual([]);
  });

  it('declares each token once per rule', () => {
    const counts = new Map<string, number>();

    for (const file of CSS_FILES) {
      for (const { name, selector } of collectDeclarations(readCss(file))) {
        const scope = `${name} in ${file} ${selector}`;
        counts.set(scope, (counts.get(scope) ?? 0) + 1);
      }
    }

    const duplicated = [...counts.entries()]
      .filter(([, count]) => count > 1)
      .map(([scope, count]) => `${scope} (${count} times)`);

    expect(duplicated).toEqual([]);
  });

  it('exposes every alias and specific token through the Tailwind bridge', () => {
    const bridge = readCss('../src/tailwind.css');
    const bridged = new Set(collectReferences(bridge));

    const expected = [...declared]
      .filter((name) => name.startsWith('--zv-alias-') || name.startsWith('--zv-specific-'))
      .filter((name) => !name.startsWith('--zv-specific-button-'))
      .filter((name) => !name.startsWith('--zv-specific-badge-'))
      .filter((name) => !name.startsWith('--zv-specific-card-'))
      .filter((name) => !name.startsWith('--zv-specific-approval-'))
      .filter((name) => !name.startsWith('--zv-specific-menu-'))
      .filter((name) => !name.startsWith('--zv-specific-input-'))
      .filter((name) => !name.startsWith('--zv-specific-tooltip-'))
      .filter((name) => !name.startsWith('--zv-specific-toast-'))
      .filter((name) => !name.startsWith('--zv-specific-dialog-'))
      .filter((name) => !name.startsWith('--zv-specific-sheet-'))
      .filter((name) => !name.startsWith('--zv-specific-popover-'))
      .filter((name) => !name.startsWith('--zv-specific-loader-'))
      .filter((name) => !name.startsWith('--zv-specific-skeleton-'))
      .filter((name) => !name.startsWith('--zv-specific-empty-state-'))
      .filter((name) => !name.startsWith('--zv-specific-kbd-'))
      .filter((name) => !name.startsWith('--zv-specific-confirm-dialog-'))
      .filter((name) => !name.startsWith('--zv-specific-anim-'));

    const missing = expected.filter((name) => !bridged.has(name));

    expect(missing).toEqual([]);
  });
});
