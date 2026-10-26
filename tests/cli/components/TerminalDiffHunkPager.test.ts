import { DiffHunkPager } from '../../../src/presentation/cli/components/TerminalDiffViewerComponent.js';

const TWO_FILE_DIFF = `--- a/src/a.ts
+++ b/src/a.ts
@@ -1,3 +1,3 @@
 line1
-old-a
+new-a
 line3
--- a/src/b.ts
+++ b/src/b.ts
@@ -5,3 +5,3 @@
 keep
-old-b
+new-b
 trailing
`;

describe('DiffHunkPager', () => {
  it('flattens hunks across files and navigates', () => {
    const pager = new DiffHunkPager(TWO_FILE_DIFF);
    expect(pager.total).toBe(2);
    expect(pager.current()?.newPath).toBe('src/a.ts');
    expect(pager.next()?.newPath).toBe('src/b.ts');
    expect(pager.next()?.newPath).toBe('src/b.ts');
    expect(pager.previous()?.newPath).toBe('src/a.ts');
    expect(pager.last()?.newPath).toBe('src/b.ts');
    expect(pager.first()?.newPath).toBe('src/a.ts');
  });

  it('records and clears per-hunk decisions', () => {
    const pager = new DiffHunkPager(TWO_FILE_DIFF);
    pager.decide('accept');
    expect(pager.current()?.decision).toBe('accept');
    pager.next();
    pager.decide('reject');
    expect(pager.summary()).toMatchObject({ total: 2, decided: 2, accepted: 1, rejected: 1, pending: 0 });
    pager.clearDecision();
    expect(pager.summary().pending).toBe(1);
  });

  it('jumps to the next pending hunk', () => {
    const pager = new DiffHunkPager(TWO_FILE_DIFF);
    pager.decide('accept');
    expect(pager.nextPending()?.newPath).toBe('src/b.ts');
  });

  it('renders the focused hunk with progress', () => {
    const pager = new DiffHunkPager(TWO_FILE_DIFF);
    const rendered = pager.renderFocused(80);
    expect(rendered).toContain('Hunk 1/2');
    expect(rendered).toContain('new-a');
  });

  it('handles empty diffs safely', () => {
    const pager = new DiffHunkPager('no diff here');
    expect(pager.total).toBe(0);
    expect(pager.current()).toBeNull();
    expect(pager.next()).toBeNull();
    expect(pager.renderFocused()).toBe('No hunks to review.');
  });
});
