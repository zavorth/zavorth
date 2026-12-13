import { describe, it, expect, beforeEach } from 'vitest';
import {
  $conversationAllowances,
  grantConversationAllowance,
  revokeConversationAllowance,
  clearConversationAllowances,
} from '../src/core/approval/ConversationAllowancesStore';
import { extractMarkdownTablesFromMessages } from '../src/presentation/zones/workspace/SharedTablesModal';
import {
  $voiceNarrationEnabled,
  resolveVoiceLanguage,
  setVoiceLanguageOverride,
  setVoiceNarrationEnabled,
  toggleVoiceNarration,
  stripMarkdownForSpeech,
} from '../src/core/voice/VoiceNarrationService';
import {
  getEdgeIslandOverlayBounds,
  computeEdgeProximityScale,
  ISLAND_EDGE_FEEL_PX,
} from '../electron/surfaces/island-geometry';
import {
  $kanbanCards,
  createKanbanCard,
  moveKanbanCard,
  deleteKanbanCard,
} from '../src/core/kanban/KanbanStore';

describe('Wave 3 — Desktop 2.0 Enhancements', () => {
  beforeEach(() => {
    $conversationAllowances.set({});
    $kanbanCards.set([]);
    setVoiceNarrationEnabled(false);
  });

  describe('ConversationAllowancesStore', () => {
    it('grants, deduplicates, revokes, and clears session-scoped allowances', () => {
      const first = grantConversationAllowance('sess-1', 'shell_exec', 'session');
      const dup = grantConversationAllowance('sess-1', 'shell_exec', 'session');
      expect(dup.id).toBe(first.id);
      expect($conversationAllowances.get()['sess-1']).toHaveLength(1);

      const second = grantConversationAllowance('sess-1', 'file_write', 'duration');
      expect($conversationAllowances.get()['sess-1']).toHaveLength(2);

      revokeConversationAllowance('sess-1', first.id);
      expect($conversationAllowances.get()['sess-1']).toHaveLength(1);
      expect($conversationAllowances.get()['sess-1']?.[0]?.id).toBe(second.id);

      clearConversationAllowances('sess-1');
      expect($conversationAllowances.get()['sess-1']).toBeUndefined();
    });
  });

  describe('SharedTablesModal markdown table extractor', () => {
    it('extracts structured GFM tables from conversation messages', () => {
      const tables = extractMarkdownTablesFromMessages([
        {
          id: 'm1',
          role: 'assistant',
          content: [
            'Here is the benchmark comparison:',
            '',
            '| Model | Latency | Status |',
            '| --- | --- | --- |',
            '| MiniMax Flash | 420ms | Ready |',
            '| Local Qwen | 180ms | Ready |',
          ].join('\n'),
        },
      ]);

      expect(tables).toHaveLength(1);
      expect(tables[0]?.headers).toEqual(['Model', 'Latency', 'Status']);
      expect(tables[0]?.rows).toEqual([
        ['MiniMax Flash', '420ms', 'Ready'],
        ['Local Qwen', '180ms', 'Ready'],
      ]);
    });
  });

  describe('VoiceNarrationService', () => {
    it('strips markdown formatting cleanly for speech synthesis and toggles state', () => {
      const cleaned = stripMarkdownForSpeech(
        '### Summary\nRun `npm test` and check [docs](https://example.com).\n```ts\nconst x = 1;\n```',
      );
      expect(cleaned).toBe('Summary Run npm test and check docs.');

      expect($voiceNarrationEnabled.get()).toBe(false);
      expect(toggleVoiceNarration()).toBe(true);
      expect($voiceNarrationEnabled.get()).toBe(true);
      expect(toggleVoiceNarration()).toBe(false);
    });

    it('resolves spoken language as explicit > settings override > machine language', () => {
      try {
        setVoiceLanguageOverride('auto');
        expect(resolveVoiceLanguage()).toBe(navigator.language);
        setVoiceLanguageOverride('ja-JP');
        expect(resolveVoiceLanguage()).toBe('ja-JP');
        expect(resolveVoiceLanguage('fr-FR')).toBe('fr-FR');
        expect(localStorage.getItem('zavorth.voice.tts.language')).toBe('ja-JP');
      } finally {
        setVoiceLanguageOverride('auto');
      }
    });
  });

  describe('Edge Island Geometry', () => {
    const screen = { width: 1920, height: 1080 };

    it('computes overlay bounds for top, bottom, left, and right screen edges', () => {
      const top = getEdgeIslandOverlayBounds(screen, 'top');
      expect(top.y).toBe(0);
      expect(top.x).toBe(Math.round((1920 - top.width) / 2));

      const bottom = getEdgeIslandOverlayBounds(screen, 'bottom');
      expect(bottom.y).toBe(1080 - bottom.height);

      const left = getEdgeIslandOverlayBounds(screen, 'left');
      expect(left.x).toBe(0);
      expect(left.width).toBeLessThanOrEqual(360);

      const right = getEdgeIslandOverlayBounds(screen, 'right');
      expect(right.x).toBe(1920 - right.width);
    });

    it('maps pointer distance to [0..1] proximity scale within the magnetic feel radius', () => {
      expect(computeEdgeProximityScale(0)).toBe(1);
      expect(computeEdgeProximityScale(ISLAND_EDGE_FEEL_PX)).toBe(0);
      expect(computeEdgeProximityScale(ISLAND_EDGE_FEEL_PX / 2)).toBe(0.5);
    });
  });

  describe('KanbanStore', () => {
    it('creates, moves across columns, and deletes task cards', () => {
      const card = createKanbanCard({
        title: 'Audit neural graph palette',
        column: 'todo',
        sessionId: 'sess-42',
        botName: 'Architect',
      });
      expect($kanbanCards.get()).toHaveLength(1);
      expect(card.column).toBe('todo');

      moveKanbanCard(card.id, 'in_progress');
      expect($kanbanCards.get()[0]?.column).toBe('in_progress');

      moveKanbanCard(card.id, 'done');
      expect($kanbanCards.get()[0]?.column).toBe('done');

      deleteKanbanCard(card.id);
      expect($kanbanCards.get()).toHaveLength(0);
    });
  });
});
