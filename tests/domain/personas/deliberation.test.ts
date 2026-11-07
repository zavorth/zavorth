import { addressedSeats, circleNeedsHuman, escalatesToHuman, isRoundSettled, parseMentions } from '../../../src/domain/personas/Deliberation.js';
import { createCircle } from '../../../src/domain/personas/Circle.js';

describe('Deliberation address parsing', () => {
  it('parses @handles case-insensitively and dedupes', () => {
    expect(parseMentions('hey @Executor and @executor again @researcher')).toEqual(['executor', 'researcher']);
  });

  it('routes @handle to seats, @everyone and bare text to all seats', () => {
    const circle = createCircle({ id: 'council', displayName: 'Council', seatPersonaIds: ['executor', 'researcher'] });
    expect(addressedSeats(circle, '@executor what do you think?')).toEqual(['executor']);
    expect(addressedSeats(circle, '@everyone vote?')).toEqual(['executor', 'researcher']);
    expect(addressedSeats(circle, 'open floor')).toEqual(['executor', 'researcher']);
  });

  it('detects @human escalation and settle only when every addressed seat passes', () => {
    expect(escalatesToHuman('I need @human here')).toBe(true);
    expect(escalatesToHuman('pass')).toBe(false);
    const circle = createCircle({ id: 'council', displayName: 'Council', seatPersonaIds: ['executor', 'researcher'] });
    const withTurns = {
      ...circle,
      turns: [
        { id: 't1', authorPersonaId: 'executor', body: 'pass', at: '2026-01-01T00:00:00.000Z', isPass: true, round: 1 },
        { id: 't2', authorPersonaId: 'researcher', body: 'pass', at: '2026-01-01T00:00:00.000Z', isPass: true, round: 1 },
      ],
    };
    expect(isRoundSettled(withTurns, 1, ['executor', 'researcher'])).toBe(true);
    expect(isRoundSettled(circle, 1, ['executor'])).toBe(false);
  });

  it('flags circles that escalated to a human in recent turns', () => {
    const circle = createCircle({ id: 'council', displayName: 'Council', seatPersonaIds: ['executor', 'researcher'] });
    const blocked = {
      ...circle,
      turns: [
        { id: 't1', authorPersonaId: 'executor', body: 'I am blocked, asking @human', at: '2026-01-01T00:00:00.000Z', isPass: false, round: 1 },
      ],
    };
    expect(circleNeedsHuman(blocked)).toBe(true);
    expect(circleNeedsHuman(circle)).toBe(false);
  });
});
