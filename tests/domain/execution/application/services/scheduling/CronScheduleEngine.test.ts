import {
  cronMatches,
  isValidTimeZone,
  nextCronRun,
  nextWallClockRun,
  parseCronExpression,
} from '../../../../../../src/domain/execution/application/services/scheduling/CronScheduleEngine';

describe('CronScheduleEngine', () => {
  describe('parseCronExpression', () => {
    it('parses a standard 5-field expression', () => {
      expect(parseCronExpression('0 9 * * 1-5')).toEqual({
        minuteRule: '0',
        hourRule: '9',
        dayOfMonthRule: '*',
        monthRule: '*',
        dayOfWeekRule: '1-5',
      });
    });

    it('tolerates extra whitespace, tabs and newlines', () => {
      expect(parseCronExpression('  15\t4\n*\t*\t*  ')).toEqual({
        minuteRule: '15',
        hourRule: '4',
        dayOfMonthRule: '*',
        monthRule: '*',
        dayOfWeekRule: '*',
      });
    });

    it('rejects expressions that are not exactly 5 fields', () => {
      expect(parseCronExpression('* * *')).toBeNull();
      expect(parseCronExpression('* * * * * *')).toBeNull();
      expect(parseCronExpression('')).toBeNull();
    });
  });

  describe('cronMatches', () => {
    // 2026-03-25 is a Wednesday (weekday 3).
    const wednesday = new Date('2026-03-25T09:30:00.000Z');

    it('matches minute, hour, step and weekday rules against a fixed UTC instant', () => {
      expect(cronMatches('30 9 * * *', wednesday, 'UTC')).toBe(true);
      expect(cronMatches('31 9 * * *', wednesday, 'UTC')).toBe(false);
      expect(cronMatches('*/15 9 * * *', wednesday, 'UTC')).toBe(true);
      expect(cronMatches('30 9 * * 3', wednesday, 'UTC')).toBe(true);
      expect(cronMatches('30 9 * * 1-5', wednesday, 'UTC')).toBe(true);
      expect(cronMatches('30 9 * * 0', wednesday, 'UTC')).toBe(false);
      expect(cronMatches('30 9 25 3 *', wednesday, 'UTC')).toBe(true);
      expect(cronMatches('30 9 26 3 *', wednesday, 'UTC')).toBe(false);
    });

    it('returns false for invalid expressions', () => {
      expect(cronMatches('not a cron', wednesday, 'UTC')).toBe(false);
      expect(cronMatches('', wednesday, 'UTC')).toBe(false);
    });
  });

  describe('nextCronRun', () => {
    it('finds the next matching instant strictly after the reference', () => {
      const from = new Date('2026-03-25T09:30:00.000Z');
      expect(nextCronRun('30 9 * * *', from, 'UTC')?.toISOString()).toBe('2026-03-26T09:30:00.000Z');
      expect(nextCronRun('0 10 * * *', from, 'UTC')?.toISOString()).toBe('2026-03-25T10:00:00.000Z');
    });

    it('skips to the next matching weekday', () => {
      const from = new Date('2026-03-25T10:00:00.000Z'); // Wednesday
      expect(nextCronRun('0 9 * * 1', from, 'UTC')?.toISOString()).toBe('2026-03-30T09:00:00.000Z'); // Monday
    });

    it('resolves wall-clock times in a named IANA zone', () => {
      const from = new Date('2026-03-25T12:00:00.000Z'); // exactly 09:00 in Sao Paulo (UTC-3)
      const next = nextCronRun('0 9 * * *', from, 'America/Sao_Paulo');
      expect(next?.toISOString()).toBe('2026-03-26T12:00:00.000Z');
    });

    it('returns null for invalid expressions', () => {
      expect(nextCronRun('bad', new Date('2026-03-25T00:00:00.000Z'), 'UTC')).toBeNull();
    });
  });

  describe('nextWallClockRun', () => {
    it('finds the next weekly occurrence for a weekday', () => {
      const from = new Date('2026-03-25T10:00:00.000Z'); // Wednesday
      const next = nextWallClockRun({ hour: 9, minute: 0, weekday: 1 }, from, 'UTC');
      expect(next?.toISOString()).toBe('2026-03-30T09:00:00.000Z');
    });

    it('finds the next daily occurrence when weekday is null', () => {
      const from = new Date('2026-03-25T10:00:00.000Z');
      const next = nextWallClockRun({ hour: 9, minute: 0, weekday: null }, from, 'UTC');
      expect(next?.toISOString()).toBe('2026-03-26T09:00:00.000Z');
    });
  });

  describe('isValidTimeZone', () => {
    it('accepts IANA zones and rejects junk', () => {
      expect(isValidTimeZone('UTC')).toBe(true);
      expect(isValidTimeZone('America/Sao_Paulo')).toBe(true);
      expect(isValidTimeZone('Not/AZone')).toBe(false);
      expect(isValidTimeZone('   ')).toBe(false);
      expect(isValidTimeZone('')).toBe(false);
    });
  });
});
