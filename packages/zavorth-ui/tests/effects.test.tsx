// @vitest-environment jsdom
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import {
  FlipText,
  SoftReveal,
  StatusBars,
  TextReel,
  fillStatusDays,
  formatDuration,
  getDayStatus,
  getDayUptime,
  parseIsoDate,
  summarizeDays,
  toIsoDate,
} from '../src/effects';
import { click, render } from './harness';

describe('status bars model', () => {
  it('fills every day in the range and keeps the provided entries', () => {
    const days = fillStatusDays('2026-09-20', '2026-09-22', [
      { date: '2026-09-21', downtime: 30 },
    ]);
    expect(days.map((day) => day.date)).toEqual(['2026-09-20', '2026-09-21', '2026-09-22']);
    expect(getDayStatus(days[0]!)).toBe('up');
    expect(getDayStatus(days[1]!)).toBe('down');
  });

  it('derives uptime from downtime minutes and respects an explicit value', () => {
    expect(getDayUptime({ date: '2026-09-21', downtime: 144 })).toBeCloseTo(90);
    expect(getDayUptime({ date: '2026-09-21', downtime: 144, uptime: 42 })).toBe(42);
  });

  it('summarizes measured days only', () => {
    const summary = summarizeDays([
      { date: '', status: 'none' },
      { date: '2026-09-20' },
      { date: '2026-09-21', downtime: 1440 },
    ]);
    expect(summary.uptime).toBeCloseTo(50);
    expect(summary.current).toBe('down');
  });

  it('formats durations shortly', () => {
    expect(formatDuration(45)).toBe('45m');
    expect(formatDuration(120)).toBe('2h');
    expect(formatDuration(80)).toBe('1h 20m');
  });

  it('round-trips ISO dates', () => {
    expect(toIsoDate(parseIsoDate('2026-12-07'))).toBe('2026-12-07');
  });
});

describe('effects render', () => {
  it('renders one accessible copy of every reel item', async () => {
    const view = await render(<TextReel items={['Build', 'Ship']} prefix="Zavorth" />);
    const visibleCopies = view.container.querySelectorAll('.zv-text-reel__copy:not([aria-hidden="true"])');
    expect(visibleCopies).toHaveLength(1);
    expect(visibleCopies[0]?.textContent).toContain('Build');
    view.unmount();
  });

  it('renders one bar per day and the label', async () => {
    const days = fillStatusDays('2026-12-01', '2026-12-07', [
      { date: '2026-12-02', downtime: 42 },
    ]);
    const view = await render(<StatusBars days={days} label="Gateway" maxDays={7} />);
    expect(view.container.querySelectorAll('.zv-status-bars__day')).toHaveLength(7);
    expect(view.container.textContent).toContain('Gateway');
    view.unmount();
  });

  it('keeps the full text available to assistive technology', async () => {
    const view = await render(<FlipText text="Zavorth" />);
    expect(view.container.querySelector('.zv-flip-text__sr')?.textContent).toBe('Zavorth');
    expect(view.container.querySelectorAll('.zv-flip-text__glyph')).toHaveLength(7);
    view.unmount();
  });

  it('cross-fades the leaving line into the arriving one', async () => {
    function Toggle() {
      const [text, setText] = useState('Opening Zavorth...');
      return (
        <>
          <button type="button" onClick={() => setText('Waking up your agents...')}>
            next
          </button>
          <SoftReveal text={text} durationMs={50} />
        </>
      );
    }

    const view = await render(<Toggle />);
    expect(view.container.textContent).toContain('Opening Zavorth...');

    await click(view.container.querySelector('button')!);

    expect(view.container.textContent).toContain('Waking up your agents...');
    const leaving = view.container.querySelector('.zv-soft-reveal__line--leaving');
    expect(leaving?.textContent).toBe('Opening Zavorth...');
    expect(leaving?.getAttribute('aria-hidden')).toBe('true');
    view.unmount();
  });
});
