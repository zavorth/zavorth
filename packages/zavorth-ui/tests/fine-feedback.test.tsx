// @vitest-environment jsdom
import { act, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AnimatedIcon,
  AnimatedInt,
  DecodeText,
  FadeScroll,
  FadeText,
  GlyphSpinner,
} from '../src/primitives';
import { click, render } from './harness';

function FadeTextHarness({ initialText }: { readonly initialText: string }) {
  const [text, setText] = useState(initialText);
  return (
    <div>
      <FadeText durationMs={150} className="fade-root">{text}</FadeText>
      <button type="button" onClick={() => setText('Second Value')}>Update</button>
    </div>
  );
}

function AnimatedIntHarness({ initialValue }: { readonly initialValue: number }) {
  const [value, setValue] = useState(initialValue);
  return (
    <div>
      <AnimatedInt value={value} showDelta={true} className="animated-num" />
      <button type="button" onClick={() => setValue(100)}>Update</button>
    </div>
  );
}

describe('Fine Feedback Primitives (F0 / Lote E)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('DecodeText', () => {
    it('renders initial text and resolves over time calling onComplete', async () => {
      const onComplete = vi.fn();
      const view = await render(
        <DecodeText
          text="System Initialized"
          durationMs={200}
          onComplete={onComplete}
          className="custom-decode"
        />,
      );

      const span = view.container.querySelector('span');
      expect(span).not.toBeNull();
      expect(span?.className).toContain('custom-decode');

      act(() => {
        vi.advanceTimersByTime(250);
      });

      expect(span?.textContent).toBe('System Initialized');
      expect(onComplete).toHaveBeenCalledTimes(1);
      view.unmount();
    });

    it('preserves space characters during scramble', async () => {
      const view = await render(
        <DecodeText text="Hello World" durationMs={500} />,
      );
      const span = view.container.querySelector('span');
      expect(span?.textContent).toContain(' ');
      view.unmount();
    });
  });

  describe('FadeText', () => {
    it('renders child text initially and transitions opacity upon change', async () => {
      const view = await render(<FadeTextHarness initialText="First Value" />);

      const span = view.container.querySelector('.fade-root') as HTMLSpanElement;
      expect(span.textContent).toBe('First Value');
      expect(span.style.opacity).toBe('1');

      const updateBtn = view.container.querySelector('button') as HTMLButtonElement;
      await click(updateBtn);

      expect(span.style.opacity).toBe('0');

      act(() => {
        vi.advanceTimersByTime(160);
      });

      expect(span.textContent).toBe('Second Value');
      expect(span.style.opacity).toBe('1');
      view.unmount();
    });
  });

  describe('FadeScroll', () => {
    it('renders scrollable container with customized maxHeight and initial mask', async () => {
      const view = await render(
        <FadeScroll maxHeight="180px" className="custom-scroll">
          <div style={{ height: '400px' }}>Long content</div>
        </FadeScroll>,
      );

      const div = view.container.querySelector('.custom-scroll') as HTMLDivElement;
      expect(div).not.toBeNull();
      expect(div.style.maxHeight).toBe('180px');
      expect(div.style.overflowY).toBe('auto');
      view.unmount();
    });

    it('updates mask dynamically when scroll conditions trigger', async () => {
      const view = await render(
        <FadeScroll className="scroll-target">
          <div style={{ height: '500px' }}>Scrollable items</div>
        </FadeScroll>,
      );

      const div = view.container.querySelector('.scroll-target') as HTMLDivElement;
      Object.defineProperty(div, 'scrollTop', { value: 20, writable: true });
      Object.defineProperty(div, 'scrollHeight', { value: 500, writable: true });
      Object.defineProperty(div, 'clientHeight', { value: 200, writable: true });

      await act(async () => {
        div.dispatchEvent(new Event('scroll'));
      });

      expect(div.getAttribute('data-fade-top')).toBe('true');
      expect(div.getAttribute('data-fade-bottom')).toBe('true');
      view.unmount();
    });
  });

  describe('AnimatedInt', () => {
    it('renders initial formatted integer value and updates smoothly', async () => {
      const view = await render(<AnimatedIntHarness initialValue={42} />);

      const span = view.container.querySelector('.animated-num') as HTMLSpanElement;
      expect(span.textContent).toBe('42');

      const updateBtn = view.container.querySelector('button') as HTMLButtonElement;
      await click(updateBtn);

      act(() => {
        vi.advanceTimersByTime(500);
      });

      expect(span.textContent).toContain('100');
      view.unmount();
    });

    it('applies custom formatting function', async () => {
      const view = await render(
        <AnimatedInt value={1500} format={(n) => `$${n.toFixed(2)}`} />,
      );

      const span = view.container.querySelector('span');
      expect(span?.textContent).toBe('$1500.00');
      view.unmount();
    });
  });

  describe('GlyphSpinner', () => {
    it('cycles through braille frames at specified interval', async () => {
      const view = await render(<GlyphSpinner intervalMs={50} label="Processing" />);

      const spinner = view.container.querySelector('[role="status"]');
      expect(spinner).not.toBeNull();
      expect(spinner?.getAttribute('aria-label')).toBe('Processing');
      const firstGlyph = spinner?.textContent;

      act(() => {
        vi.advanceTimersByTime(55);
      });

      const secondGlyph = spinner?.textContent;
      expect(secondGlyph).not.toBe(firstGlyph);
      view.unmount();
    });

    it('respects custom frames array', async () => {
      const view = await render(
        <GlyphSpinner
          frames={['-', '\\', '|', '/']}
          intervalMs={100}
          label="Loading"
        />,
      );

      const spinner = view.container.querySelector('[role="status"]');
      expect(['-', '\\', '|', '/']).toContain(spinner?.textContent);
      view.unmount();
    });
  });

  describe('AnimatedIcon', () => {
    it('renders named icon with keyframe animation class', async () => {
      const view = await render(
        <AnimatedIcon
          name="chrome.refresh"
          animate="spin"
          size={20}
          label="Refreshing"
          className="icon-wrapper"
        />,
      );

      const wrapper = view.container.querySelector('.icon-wrapper');
      expect(wrapper).not.toBeNull();
      expect(wrapper?.className).toContain('zv-animate-spin');

      const svg = view.container.querySelector('svg');
      expect(svg).not.toBeNull();
      expect(svg?.getAttribute('width')).toBe('20');
      expect(svg?.getAttribute('aria-label')).toBe('Refreshing');
      view.unmount();
    });

    it('renders without animation class when animate prop is omitted', async () => {
      const view = await render(<AnimatedIcon name="chrome.check" size={16} />);
      const span = view.container.firstElementChild;
      expect(span?.className).not.toContain('zv-animate-');
      view.unmount();
    });
  });
});
