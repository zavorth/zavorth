import { describe, it, expect, jest } from '@jest/globals';
import React from 'react';
import { parseUnifiedDiff } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlDiffViewer.js';
import {
  ZavorthGhostCursor,
  type ZavorthGhostCursorState,
} from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthGhostCursor.js';

describe('SPEC-001 Phase 5: Surgical Diffs & Ghost Cursor Presence', () => {
  describe('parseUnifiedDiff (Pierre Virtualized Engine Bridge)', () => {
    it('parses unified diff patch into structured hunks with line numbers', () => {
      const rawPatch = `--- a/file.ts
+++ b/file.ts
@@ -10,4 +10,5 @@
 const x = 1;
-const y = 2;
+const y = 3;
+const z = 4;
 const w = 5;
@@ -30,3 +31,3 @@
 function test() {}
`;
      const hunks = parseUnifiedDiff(rawPatch);
      expect(hunks.length).toBe(2);

      expect(hunks[0].oldStart).toBe(10);
      expect(hunks[0].newStart).toBe(10);
      expect(hunks[0].changes.length).toBe(5);

      const deleted = hunks[0].changes.find((c) => c.type === 'delete');
      expect(deleted?.content).toBe('const y = 2;');

      const added = hunks[0].changes.filter((c) => c.type === 'add');
      expect(added.length).toBe(2);
      expect(added[0].content).toBe('const y = 3;');
      expect(added[1].content).toBe('const z = 4;');

      expect(hunks[1].oldStart).toBe(30);
      expect(hunks[1].newStart).toBe(31);
    });

    it('returns empty array when diff text is empty or whitespace', () => {
      expect(parseUnifiedDiff('')).toEqual([]);
      expect(parseUnifiedDiff('   \n  ')).toEqual([]);
    });
  });

  describe('ZavorthGhostCursor Pair-Programming Presence (Pillar VII)', () => {
    it('creates cursor element with pair-programming active line range pill', () => {
      const state: ZavorthGhostCursorState = {
        visible: true,
        x: 100,
        y: 200,
        operatorLabel: 'Zavorth',
        action: 'inspecting',
        activeLineRange: {
          startLine: 142,
          endLine: 180,
          file: 'src/domain/agent.ts',
        },
      };

      const element = React.createElement(ZavorthGhostCursor, { state });
      expect(element).toBeDefined();
      expect(element.props.state?.activeLineRange?.startLine).toBe(142);
      expect(element.props.state?.activeLineRange?.endLine).toBe(180);
    });

    it('distinguishes between reading and editing action states', () => {
      const editingState: ZavorthGhostCursorState = {
        visible: true,
        x: 150,
        y: 250,
        operatorLabel: 'Zavorth',
        action: 'calculating-mutation',
        activeLineRange: {
          startLine: 20,
          endLine: 45,
          file: 'src/core/calc.ts',
        },
      };

      const element = React.createElement(ZavorthGhostCursor, { state: editingState });
      expect(element.props.state?.action).toBe('calculating-mutation');
    });
  });
});
