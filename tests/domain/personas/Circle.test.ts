import { createCircle, validateSeatList, canContinue } from '../../../src/domain/personas/Circle.js';

describe('Circle aggregate', () => {
  it('creates a circle with two seats', () => {
    const circle = createCircle({ id: 'c1', displayName: 'Morning Brief', seatPersonaIds: ['a', 'b'] });
    expect(circle.seatPersonaIds).toEqual(['a', 'b']);
    expect(circle.policy.maxRounds).toBe(3);
    expect(canContinue(circle)).toBe(true);
  });

  it('refuses a circle with one seat', () => {
    expect(() => validateSeatList(['solo'])).toThrow('at least 2 seats');
  });

  it('refuses a circle with seven seats', () => {
    expect(() => validateSeatList(['1', '2', '3', '4', '5', '6', '7'])).toThrow('at most 6 seats');
  });

  it('refuses duplicate seats', () => {
    expect(() => validateSeatList(['a', 'a'])).toThrow('Duplicate circle seat');
  });
});
