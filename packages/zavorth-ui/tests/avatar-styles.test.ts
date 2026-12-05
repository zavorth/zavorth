/*
 * The host imports one stylesheet, so a component sheet that nobody imports
 * ships no styles at all. That is exactly how the avatar reached a packaged
 * build with a 0x0 sidebar face and a 680px preview: the markup was right and
 * the CSS was absent. These assertions keep the sheet wired to the entry.
 */

import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (relative: string): string =>
  fs.readFileSync(new URL(relative, import.meta.url), 'utf8');

describe('the shared stylesheet', () => {
  it('imports the assistant avatar sheet', () => {
    const entry = read('../src/styles.css');

    expect(entry).toContain("@import './features/avatar/avatar.css';");
  });

  it('sizes every avatar the product renders', () => {
    const sheet = read('../src/features/avatar/avatar.css');

    for (const size of ['24', '32', '40', '64']) {
      expect(sheet).toContain(`.zv-assistant-avatar--${size} {`);
    }
  });
});
