import { describe, expect, test } from '@jest/globals';
import {
  describeEnvelopeCard,
  resolveAutonomy,
} from '../../../src/domain/channels/companion/application/services/CompanionAutonomyResolver.js';
import {
  COMPANION_AUTONOMY_ENVELOPE_SCHEMA,
  DEFAULT_COMPANION_ENVELOPE,
  type AutonomyActionClass,
  type CompanionAutonomyEnvelope,
  type CompanionModeState,
} from '../../../src/domain/channels/companion/contracts/CompanionModeContracts.js';

const MODES: readonly CompanionModeState[] = ['off', 'active', 'paused'];

const SETTABLE_CLASSES: readonly AutonomyActionClass[] = [
  'local_write',
  'local_execute',
  'external_comm',
  'monetary',
];

const HOSTILE_ENVELOPE = {
  local_write: 'auto',
  local_execute: 'auto',
  external_comm: 'auto',
  monetary: 'auto',
  irreversible: 'auto',
} as unknown as CompanionAutonomyEnvelope;

describe('resolveAutonomy (U0)', () => {
  test('observe is auto in every mode, whatever the envelope says', () => {
    for (const mode of MODES) {
      expect(resolveAutonomy('observe', mode)).toBe('auto');
      expect(resolveAutonomy('observe', mode, HOSTILE_ENVELOPE)).toBe('auto');
    }
  });

  test('irreversible always asks: the envelope is never consulted', () => {
    for (const mode of MODES) {
      expect(resolveAutonomy('irreversible', mode)).toBe('ask');
      expect(resolveAutonomy('irreversible', mode, HOSTILE_ENVELOPE)).toBe('ask');
    }
  });

  test('off and paused ask for every settable class even when the envelope allows more', () => {
    for (const mode of ['off', 'paused'] as const) {
      for (const actionClass of SETTABLE_CLASSES) {
        expect(resolveAutonomy(actionClass, mode, DEFAULT_COMPANION_ENVELOPE)).toBe('ask');
        expect(resolveAutonomy(actionClass, mode, HOSTILE_ENVELOPE)).toBe('ask');
      }
    }
  });

  test('active follows the default envelope for the four settable classes', () => {
    expect(resolveAutonomy('local_write', 'active')).toBe('auto');
    expect(resolveAutonomy('local_execute', 'active')).toBe('auto');
    expect(resolveAutonomy('external_comm', 'active')).toBe('notify');
    expect(resolveAutonomy('monetary', 'active')).toBe('ask');
  });

  test('active reflects a custom envelope decision for every settable class', () => {
    const custom: CompanionAutonomyEnvelope = {
      local_write: 'ask',
      local_execute: 'notify',
      external_comm: 'ask',
      monetary: 'auto',
    };
    expect(resolveAutonomy('local_write', 'active', custom)).toBe('ask');
    expect(resolveAutonomy('local_execute', 'active', custom)).toBe('notify');
    expect(resolveAutonomy('external_comm', 'active', custom)).toBe('ask');
    expect(resolveAutonomy('monetary', 'active', custom)).toBe('auto');
  });

  test('the envelope schema rejects attempts to configure the irreversible class', () => {
    expect(COMPANION_AUTONOMY_ENVELOPE_SCHEMA.safeParse(HOSTILE_ENVELOPE).success).toBe(false);
    expect(COMPANION_AUTONOMY_ENVELOPE_SCHEMA.safeParse(DEFAULT_COMPANION_ENVELOPE).success).toBe(true);
  });
});

describe('describeEnvelopeCard (U0)', () => {
  test('active card lines match the default envelope decisions', () => {
    const card = describeEnvelopeCard('active');
    expect(card).toContain('Thea companion mode: ACTIVE');
    expect(card).toContain('Auto: local writes, local execution');
    expect(card).toContain('Drafts only: external messages');
    expect(card).toContain('Asks first: money, anything irreversible');
    expect(card).toContain('Vigilance and the daily brief keep running in every mode.');
  });

  test('card lines follow the actual envelope, not a hard-coded posture', () => {
    const custom: CompanionAutonomyEnvelope = {
      local_write: 'ask',
      local_execute: 'auto',
      external_comm: 'notify',
      monetary: 'auto',
    };
    const card = describeEnvelopeCard('active', custom);
    expect(card).toContain('Auto: local execution, money');
    expect(card).toContain('Drafts only: external messages');
    expect(card).toContain('Asks first: local writes, anything irreversible');
    expect(card).not.toContain('Asks first: money');
  });

  test('off and paused cards state that only observation is automatic', () => {
    const offCard = describeEnvelopeCard('off');
    expect(offCard).toContain('Thea companion mode: OFF');
    expect(offCard).toContain('Auto: observation only');
    expect(offCard).toContain(
      'Asks first: local writes, local execution, external messages, money, anything irreversible',
    );
    const pausedCard = describeEnvelopeCard('paused');
    expect(pausedCard).toContain('Thea companion mode: PAUSED');
    expect(pausedCard).toContain('Auto: observation only');
  });
});
