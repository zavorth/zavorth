import React from 'react';
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { render } from '@testing-library/react';
import { MascotSprite } from './MascotSprite';

describe('MascotSprite', () => {
  beforeAll(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      scale: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      createLinearGradient: vi.fn().mockReturnValue({
        addColorStop: vi.fn(),
      }),
      createRadialGradient: vi.fn().mockReturnValue({
        addColorStop: vi.fn(),
      }),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      arc: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
    });
  });
  it('renders a canvas element with the requested size', () => {
    const { container } = render(<MascotSprite state="idle" size={120} />);
    const canvas = container.querySelector('canvas');
    expect(canvas).toBeDefined();
    expect(canvas?.getAttribute('width')).toBe('120');
    expect(canvas?.getAttribute('height')).toBe('120');
  });

  it('handles state changes cleanly without crashing', () => {
    const { rerender } = render(<MascotSprite state="idle" />);
    rerender(<MascotSprite state="thinking" />);
    rerender(<MascotSprite state="working" />);
    rerender(<MascotSprite state="celebrating" />);
    rerender(<MascotSprite state="sleeping" />);
  });

  it('supports skins and reducedMotion flag', () => {
    const { container } = render(
      <MascotSprite state="idle" skin="cyberpunk" reducedMotion={true} size={96} />
    );
    const canvas = container.querySelector('canvas');
    expect(canvas).toBeDefined();
    expect(canvas?.getAttribute('width')).toBe('96');
  });
});
