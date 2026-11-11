// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from './harness';
import {
  AgentOrb,
  BotFace,
  BotAvatar,
  ORB_PALETTES,
  getOrbPaletteBySeed,
  BOT_AVATAR_PALETTE,
} from '../src/features/bots';

describe('AgentOrb & Mesh Palettes', () => {
  it('hashes seeds into one of the 8 curated palettes', () => {
    const palette1 = getOrbPaletteBySeed('sentinel');
    const palette2 = getOrbPaletteBySeed('orchestrator');
    expect(palette1).toBeDefined();
    expect(palette2).toBeDefined();
    expect(ORB_PALETTES.length).toBe(8);
  });

  it('renders AgentOrb with proper attributes and state', async () => {
    const view = await render(
      <AgentOrb size={64} state="thinking" seed="sentinel" title="Sentinel Orb" />
    );
    const orb = view.container.querySelector('[data-testid="agent-orb"]');
    expect(orb).toBeTruthy();
    expect(orb?.getAttribute('data-state')).toBe('thinking');
    expect(orb?.getAttribute('title')).toBe('Sentinel Orb');
    view.unmount();
  });
});

describe('BotFace Procedural Glyphs', () => {
  it('renders procedural SVG with 17 color swatches and shapes', async () => {
    expect(BOT_AVATAR_PALETTE.length).toBe(17);

    const view = await render(
      <BotFace size={48} name="guardian" shape="squircle" color="#ef4444" expression="smile" />
    );
    const face = view.container.querySelector('[data-testid="bot-face"]');
    expect(face).toBeTruthy();
    const svg = face?.querySelector('svg');
    expect(svg).toBeTruthy();
    view.unmount();
  });
});

describe('BotAvatar Universal Wrapper', () => {
  it('renders Grok-style Orb when look is orb', async () => {
    const view = await render(
      <BotAvatar look="orb" name="sentinel" size={40} />
    );
    expect(view.container.querySelector('[data-testid="agent-orb"]')).toBeTruthy();
    view.unmount();
  });

  it('renders BotFace when look is face', async () => {
    const view = await render(
      <BotAvatar look="face" name="sentinel" size={40} shape="circle" color="#3b82f6" />
    );
    expect(view.container.querySelector('[data-testid="bot-face"]')).toBeTruthy();
    view.unmount();
  });

  it('renders preset fallback icon when requested', async () => {
    const view = await render(
      <BotAvatar look="icon" avatar="shield" size={40} />
    );
    expect(view.container.querySelector('[data-testid="bot-avatar-icon"]')).toBeTruthy();
    view.unmount();
  });
});
