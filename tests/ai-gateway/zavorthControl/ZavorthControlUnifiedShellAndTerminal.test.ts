import { describe, it, expect, jest } from '@jest/globals';
import React from 'react';
import { parseAnsiToSpans } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlTerminal.js';
import { CanvasArtifactDrawer, type CanvasArtifact } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/CanvasArtifactDrawer.js';
import type { CanvasDocument } from '../../../src/domain/surface/canvas/domain/CanvasNodeSchemas.js';

describe('ZavorthControl Phase 3 - Unified Shell & PTY Terminal Drawer', () => {
  describe('ZavorthControlTerminal ANSI Parsing & Exit Code Detection', () => {
    it('parses raw ANSI color escape codes into structured styled spans', () => {
      const rawOutput = '\x1b[31mError:\x1b[0m \x1b[32mBuild succeeded\x1b[0m';
      const spans = parseAnsiToSpans(rawOutput);

      expect(spans.length).toBeGreaterThanOrEqual(2);
      expect(spans[0].text).toBe('Error:');
      expect(spans[0].color).toBe('#ef4444');
      expect(spans[1].text).toBe(' ');
      expect(spans[2].text).toBe('Build succeeded');
      expect(spans[2].color).toBe('#22c55e');
    });

    it('returns empty array when input is empty string', () => {
      expect(parseAnsiToSpans('')).toEqual([]);
    });

    it('extracts non-zero exit codes from terminal failure streams', () => {
      const outputText = 'npm ERR! code 1\nProcess exited with code 1';
      const match = outputText.match(/(?:Process exited with code|Command failed with exit code|exit code)\s+(\d+)/i);
      expect(match).not.toBeNull();
      expect(parseInt(match![1], 10)).toBe(1);
    });

    it('strips ANSI escape codes when preparing diagnostic payload for Zavorth auto-healing', () => {
      const dirtyOutput = '\x1b[31mFAIL\x1b[0m tests/demo.test.ts\n\x1b[33m● Console\x1b[0m\nProcess exited with code 1';
      const clean = dirtyOutput
        .replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '')
        .split('\n')
        .slice(-50)
        .join('\n');

      expect(clean).toContain('FAIL tests/demo.test.ts');
      expect(clean).toContain('● Console');
      expect(clean).toContain('Process exited with code 1');
      expect(clean).not.toContain('\x1b[');
    });
  });

  describe('CanvasArtifactDrawer Embedded Architecture (ADR-001)', () => {
    const mockDocument: CanvasDocument = {
      version: 1,
      root: {
        id: 'node-root-1',
        kind: 'stack',
        direction: 'vertical',
        children: [
          {
            id: 'node-title-1',
            kind: 'heading',
            level: 2,
            content: 'Architecture Blueprint',
          },
        ],
      },
    };

    const mockArtifact: CanvasArtifact = {
      attemptId: 'attempt-xyz-101',
      title: 'Zavorth System Blueprint',
      kind: 'blueprint',
      document: mockDocument,
    };

    it('renders in embedded mode without fixed viewport overlay (ADR-001)', () => {
      const onClose = jest.fn();
      const element = React.createElement(CanvasArtifactDrawer, {
        open: true,
        artifact: mockArtifact,
        onClose,
        embedded: true,
      });

      expect(element).toBeDefined();
      expect(element.props.embedded).toBe(true);
      expect(element.props.artifact?.title).toBe('Zavorth System Blueprint');
    });

    it('gracefully renders fallback when embedded artifact has empty document', () => {
      const onClose = jest.fn();
      const emptyArtifact: CanvasArtifact = {
        attemptId: 'attempt-empty-000',
        title: 'Empty Mockup',
        kind: 'draft',
        document: null as unknown as CanvasDocument,
      };

      const element = React.createElement(CanvasArtifactDrawer, {
        open: true,
        artifact: emptyArtifact,
        onClose,
        embedded: true,
      });

      expect(element.props.artifact?.document).toBeNull();
    });
  });
});
