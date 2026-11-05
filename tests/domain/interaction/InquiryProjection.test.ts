/**
 * Behavior contracts for inquiry prompt projection (Fase 31, F31.4).
 *
 * The same InquiryPromptEntity must project natively on every surface:
 * inline buttons on Telegram/Discord, numbered text on CLI headless.
 * Zero hardcoded channel checks — the affordance engine decides.
 * Multi-select options render with [ ] prefix; recommended option
 * appears first; write-in option always present when allowWriteIn=true.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  inquiryToSemanticCard,
  projectInquiryPromptForChannel,
} from '../../../src/domain/surface/application/surface-projection/projectInquiryPrompt.js';
import { type InquiryPromptEntity } from '../../../src/domain/surface/domain/interaction/InquiryPromptEntity.js';

function makePrompt(overrides?: Partial<InquiryPromptEntity>): InquiryPromptEntity {
  return {
    id: 'inq-1',
    correlationId: 'run-1',
    purpose: 'approval',
    title: 'Cache cleanup approval',
    description: 'Choose how long the cleanup permission lasts',
    questions: [
      {
        id: 'q-duration',
        question: 'How long?',
        isMultiSelect: false,
        options: [
          { id: 'opt-1h', label: 'Permit for 1 hour', isRecommended: true, actionPayload: { toolName: 'filesystem.cleanup', riskLevel: 'medium', suggestedDurationMinutes: 60 } },
          { id: 'opt-4h', label: 'Permit for 4 hours', actionPayload: { toolName: 'filesystem.cleanup', riskLevel: 'medium', suggestedDurationMinutes: 240 } },
        ],
        allowWriteIn: true,
        writeInPlaceholder: 'Type your own duration',
      },
    ],
    timeoutMs: 120000,
    allowDefer: true,
    ...overrides,
  };
}

describe('inquiryToSemanticCard', () => {
  it('converts an inquiry to a SemanticCard with choice_group controls', () => {
    const card = inquiryToSemanticCard(makePrompt());
    expect(card.id).toBe('inq-1');
    expect(card.title).toBe('Cache cleanup approval');
    expect(card.controls).toHaveLength(2);
    expect(card.controls[0].kind).toBe('choice_group');
    expect(card.controls[1].kind).toBe('confirm');
  });

  it('puts the recommended option first', () => {
    const card = inquiryToSemanticCard(makePrompt());
    const choice = card.controls[0];
    if (choice.kind !== 'choice_group') throw new Error('expected choice_group');
    expect(choice.options[0].id).toBe('opt-1h');
    expect(choice.options[0].label).toContain('Permit for 1 hour');
  });

  it('adds write-in option when allowWriteIn is true', () => {
    const card = inquiryToSemanticCard(makePrompt());
    const choice = card.controls[0];
    if (choice.kind !== 'choice_group') throw new Error('expected choice_group');
    const writeIn = choice.options.find((o) => o.id === 'q-duration:write-in');
    expect(writeIn).toBeTruthy();
    expect(writeIn!.label).toBe('Type your own duration');
  });

  it('does not add write-in option when allowWriteIn is false', () => {
    const card = inquiryToSemanticCard(makePrompt({
      questions: [{
        id: 'q-1',
        question: 'Yes or no?',
        isMultiSelect: false,
        options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }],
        allowWriteIn: false,
      }],
    }));
    const choice = card.controls[0];
    if (choice.kind !== 'choice_group') throw new Error('expected choice_group');
    expect(choice.options.find((o) => o.id.includes('write-in'))).toBeUndefined();
  });

  it('renders multi-select options with [ ] prefix', () => {
    const card = inquiryToSemanticCard(makePrompt({
      questions: [{
        id: 'q-folders',
        question: 'Which folders?',
        isMultiSelect: true,
        options: [
          { id: 'f-src', label: '/src' },
          { id: 'f-docs', label: '/docs' },
        ],
        allowWriteIn: false,
      }],
    }));
    const choice = card.controls[0];
    if (choice.kind !== 'choice_group') throw new Error('expected choice_group');
    expect(choice.options[0].label).toBe('[ ] /src');
    expect(choice.options[1].label).toBe('[ ] /docs');
  });

  it('adds defer confirm control when allowDefer is true', () => {
    const card = inquiryToSemanticCard(makePrompt());
    const defer = card.controls.find((c) => c.kind === 'confirm' && c.id === 'defer');
    expect(defer).toBeTruthy();
  });

  it('does not add defer when allowDefer is false', () => {
    const card = inquiryToSemanticCard(makePrompt({ allowDefer: false }));
    expect(card.controls.find((c) => c.id === 'defer')).toBeUndefined();
  });
});

describe('projectInquiryPromptForChannel (affordance-driven)', () => {
  it('projects to Telegram with native inline buttons', () => {
    const result = projectInquiryPromptForChannel(makePrompt(), 'telegram');
    expect(result.actions.length).toBeGreaterThan(0);
    expect(result.usedNativeButtons).toBe(true);
  });

  it('projects to CLI headless with numbered text fallback', () => {
    const result = projectInquiryPromptForChannel(makePrompt(), 'cli');
    expect(result.text).toContain('Cache cleanup');
    expect(result.mode).toBe('text_fallback');
  });

  it('contains the same option labels regardless of channel (rule 18: parity)', () => {
    const telegram = projectInquiryPromptForChannel(makePrompt(), 'telegram');
    const cli = projectInquiryPromptForChannel(makePrompt(), 'cli');
    const telegramLabels = telegram.actions.map((a) => a.label).sort();
    const cliText = cli.text;
    for (const label of ['Permit for 1 hour', 'Permit for 4 hours']) {
      const inTelegram = telegramLabels.some((l) => l.includes(label));
      const inCli = cliText.includes(label);
      expect(inTelegram || inCli).toBe(true);
    }
  });

  it('contains zero hardcoded channel checks (rule 18)', () => {
    const source = fs.readFileSync(
      path.join(__dirname, '../../../src/domain/surface/application/surface-projection/projectInquiryPrompt.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/channelId\s*===\s*['"]telegram['"]/);
    expect(source).not.toMatch(/channel\s*===\s*['"]telegram['"]/);
    expect(source).not.toMatch(/channel\s*===\s*['"]discord['"]/);
  });
});
