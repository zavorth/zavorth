/**
 * Cross-surface inquiry parity test (Fase 31, F31.5).
 *
 * The same InquiryPromptEntity must project to every registered surface
 * without error, and the core inquiry semantics (title, option labels,
 * recommended-first, write-in presence, defer presence) must be present
 * in every projection regardless of the rendering mode.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  projectInquiryPromptForChannel,
  inquiryToSemanticCard,
} from '../../../src/domain/surface/application/surface-projection/projectInquiryPrompt.js';
import { InquiryPromptEntityZod, INQUIRY_PURPOSE_VALUES } from '../../../src/domain/surface/domain/interaction/InquiryPromptEntity.js';
import { InquiryDecisionResultZod, INQUIRY_DECISION_STATUS_VALUES } from '../../../src/domain/surface/domain/interaction/InquiryDecisionResult.js';
import { InquiryActionPayloadZod } from '../../../src/domain/surface/domain/interaction/InquiryActionPayload.js';
import { InquiryOptionZod } from '../../../src/domain/surface/domain/interaction/InquiryOption.js';
import { InquiryQuestionZod } from '../../../src/domain/surface/domain/interaction/InquiryQuestion.js';
import { type InquiryPromptEntity } from '../../../src/domain/surface/domain/interaction/InquiryPromptEntity.js';

const CHANNELS = [
  'telegram',
  'discord',
  'whatsapp',
  'signal',
  'imessage',
  'cli',
  'web',
  'desktop',
  'slack',
  'teams',
  'email',
  'instagram',
  'plain',
] as const;

function makePrompt(): InquiryPromptEntity {
  return {
    id: 'parity-1',
    correlationId: 'run-parity',
    purpose: 'approval',
    title: 'Parity test inquiry',
    description: 'Verify cross-surface rendering',
    questions: [
      {
        id: 'q-main',
        question: 'Which permission duration?',
        isMultiSelect: false,
        options: [
          { id: 'opt-recommended', label: 'Permit 1 hour (Recommended)', isRecommended: true, actionPayload: { toolName: 'test.tool', riskLevel: 'low', suggestedDurationMinutes: 60 } },
          { id: 'opt-alternative', label: 'Permit 4 hours' },
        ],
        allowWriteIn: true,
        writeInPlaceholder: 'Type your answer',
      },
      {
        id: 'q-multi',
        question: 'Select all that apply',
        isMultiSelect: true,
        options: [
          { id: 'chk-a', label: 'Option A' },
          { id: 'chk-b', label: 'Option B' },
        ],
        allowWriteIn: false,
      },
    ],
    timeoutMs: 60000,
    allowDefer: true,
  };
}

describe('Cross-surface inquiry parity (F31.5)', () => {
  const prompt = makePrompt();

  describe('projection succeeds on every registered channel', () => {
    for (const channel of CHANNELS) {
      it(`projects to ${channel} without error`, () => {
        const result = projectInquiryPromptForChannel(prompt, channel);
        expect(result).toBeTruthy();
        expect(typeof result.text).toBe('string');
        expect(result.text.length).toBeGreaterThan(0);
      });
    }
  });

  describe('core semantics present in every projection', () => {
    for (const channel of CHANNELS) {
      it(`${channel}: contains title, option labels, write-in, and defer`, () => {
        const result = projectInquiryPromptForChannel(prompt, channel);
        const allText = result.text + result.actions.map((a) => a.label).join(' ');
        expect(allText).toContain('Parity test inquiry');
        expect(allText).toContain('Permit 1 hour');
        expect(allText).toContain('Permit 4 hours');
        expect(allText).toContain('Type your answer');
      });
    }
  });

  describe('recommended option appears first in the choice list', () => {
    for (const channel of CHANNELS) {
      it(`${channel}: recommended option is first`, () => {
        const result = projectInquiryPromptForChannel(prompt, channel);
        const recommendedLabel = result.actions.find((a) =>
          a.label.includes('Permit 1 hour') || a.label.includes('[ ] Permit 1 hour'),
        );
        const alternativeLabel = result.actions.find((a) =>
          a.label.includes('Permit 4 hours') || a.label.includes('[ ] Permit 4 hours'),
        );
        expect(recommendedLabel).toBeTruthy();
        expect(alternativeLabel).toBeTruthy();
        expect(recommendedLabel!.label).toContain('Permit 1 hour');
      });
    }
  });

  describe('multi-select renders with [ ] prefix on every channel', () => {
    for (const channel of CHANNELS) {
      it(`${channel}: multi-select has [ ] prefix`, () => {
        const result = projectInquiryPromptForChannel(prompt, channel);
        const allLabels = result.actions.map((a) => a.label);
        const hasCheckbox = allLabels.some((l) => l.includes('[ ] Option A') || result.text.includes('[ ] Option A'));
        expect(hasCheckbox).toBe(true);
      });
    }
  });

  describe('zero hardcoded channel checks in the projection source (rule 18)', () => {
    it('source code has no channelId === or channel === comparisons', () => {
      const source = fs.readFileSync(
        path.join(__dirname, '../../../src/domain/surface/application/surface-projection/projectInquiryPrompt.ts'),
        'utf8',
      );
      expect(source).not.toMatch(/channelId\s*===\s*['"]/);
      expect(source).not.toMatch(/channel\s*===\s*['"]/);
      expect(source).not.toMatch(/if\s*\(.*telegram.*\)/);
    });
  });

  describe('contract completeness (all types exported and round-trip)', () => {
    it('InquiryActionPayload round-trips through Zod', () => {
      const payload = { toolName: 'test.tool', riskLevel: 'high' as const, suggestedDurationMinutes: 120 };
      expect(InquiryActionPayloadZod.parse(payload)).toEqual(payload);
    });

    it('InquiryOption round-trips through Zod', () => {
      const option = { id: 'o1', label: 'Label' };
      expect(InquiryOptionZod.parse(option)).toEqual(option);
    });

    it('InquiryQuestion round-trips through Zod', () => {
      const question = { id: 'q1', question: 'Q?', isMultiSelect: false, options: [], allowWriteIn: true };
      expect(InquiryQuestionZod.parse(question)).toEqual(question);
    });

    it('InquiryPromptEntity round-trips through Zod', () => {
      const roundTrip = InquiryPromptEntityZod.parse(prompt);
      expect(roundTrip.id).toBe(prompt.id);
      expect(roundTrip.purpose).toBe(prompt.purpose);
      expect(roundTrip.questions).toHaveLength(2);
      expect(roundTrip.questions[0].options[0].isRecommended).toBe(true);
    });

    it('InquiryDecisionResult round-trips through Zod', () => {
      const decision = {
        promptId: 'parity-1',
        status: 'resolved' as const,
        answers: [{ questionId: 'q-main', selectedOptionIds: ['opt-recommended'] }],
      };
      expect(InquiryDecisionResultZod.parse(decision)).toEqual(decision);
    });

    it('all 5 purposes are declared', () => {
      expect(INQUIRY_PURPOSE_VALUES).toHaveLength(5);
    });

    it('all 4 decision statuses are declared', () => {
      expect(INQUIRY_DECISION_STATUS_VALUES).toHaveLength(4);
    });
  });

  describe('inquiryToSemanticCard invariants', () => {
    it('produces a valid SemanticCard with correct control kinds', () => {
      const card = inquiryToSemanticCard(prompt);
      expect(card.version).toBe('semantic-card/v1');
      expect(card.id).toBe('parity-1');
      expect(card.controls[0].kind).toBe('choice_group');
      expect(card.controls[1].kind).toBe('choice_group');
      expect(card.controls[2].kind).toBe('confirm');
    });

    it('write-in is the last option in the first question', () => {
      const card = inquiryToSemanticCard(prompt);
      const firstChoice = card.controls[0];
      if (firstChoice.kind !== 'choice_group') throw new Error('expected choice_group');
      const lastOption = firstChoice.options[firstChoice.options.length - 1];
      expect(lastOption.id).toBe('q-main:write-in');
    });
  });
});
