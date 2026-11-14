// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from './harness';
import {
  AVATAR_PALETTE,
  AVATAR_SHAPE_IDS,
  AvatarForge,
  ProceduralAvatar,
  buildAvatarSvg,
  isCoordinatorName,
  proposeAvatarName,
  resolveAvatarShape,
  synthesizeAvatarDna,
} from '../src/features/bots';

describe('Agent identity synthesis', () => {
  it('derives the same identity from the same name', () => {
    const first = synthesizeAvatarDna('Atlas');
    const second = synthesizeAvatarDna('Atlas');

    expect(first.fingerprint).toBe(second.fingerprint);
    expect(first.shape).toBe(second.shape);
    expect(first.color).toBe(second.color);
  });

  it('derives different identities from different names', () => {
    const first = synthesizeAvatarDna('Atlas');
    const second = synthesizeAvatarDna('Pulse');

    expect(first.fingerprint).not.toBe(second.fingerprint);
  });

  it('honours an explicit color and silhouette', () => {
    const dna = synthesizeAvatarDna('Atlas', { color: '#123456', shape: 'star' });

    expect(dna.color).toBe('#123456');
    expect(dna.shape).toBe('star');
  });

  it('recognizes a coordinator by name', () => {
    expect(isCoordinatorName('Coordenador Chefe')).toBe(true);
    expect(isCoordinatorName('Pulse')).toBe(false);
    expect(synthesizeAvatarDna('Coordenador Chefe').coordinator).toBe(true);
  });

  it('keeps a stable vocabulary of silhouettes and colors', () => {
    expect(AVATAR_SHAPE_IDS.length).toBe(9);
    expect(AVATAR_PALETTE.length).toBe(10);
  });

  it('falls back when a stored silhouette is unknown', () => {
    expect(resolveAvatarShape('star')).toBe('star');
    expect(resolveAvatarShape('diamond')).toBeUndefined();
    expect(resolveAvatarShape(undefined)).toBeUndefined();
  });

  it('proposes a name for a new agent', () => {
    const name = proposeAvatarName(0);
    expect(name.length).toBeGreaterThan(2);
    // Same nonce = same name (deterministic)
    expect(proposeAvatarName(0)).toBe(name);
    // Different nonce = different name
    expect(proposeAvatarName(1)).not.toBe(name);
  });

  it('serializes an identity into a standalone SVG', () => {
    const svg = buildAvatarSvg(synthesizeAvatarDna('Atlas'));

    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('</svg>');
    expect(svg).toContain('<path');
  });
});

describe('ChannelClusterAvatar', () => {
  it('renders an authentic triangular cluster of procedural avatars for groups', async () => {
    const { ChannelClusterAvatar } = await import('../src/features/bots/ChannelClusterAvatar');
    const members = [
      { id: 'atlas', name: 'Atlas', shape: 'star', color: '#f36c21' },
      { id: 'pulse', name: 'Pulse', shape: 'cloud', color: '#7b61ff' },
      { id: 'scout', name: 'Scout', shape: 'hexagon', color: '#007aff' },
    ];
    const view = await render(<ChannelClusterAvatar members={members} size={36} />);
    const cluster = view.container.querySelector('[data-testid="channel-cluster-avatar"]');

    expect(cluster).toBeTruthy();
    expect(cluster?.querySelectorAll('.zv-avatar').length).toBe(3);
    view.unmount();
  });
});

describe('ProceduralAvatar', () => {
  it('renders an SVG face carrying the identity fingerprint', async () => {
    const view = await render(<ProceduralAvatar name="Atlas" size={48} />);
    const avatar = view.container.querySelector('.zv-avatar');

    expect(avatar).toBeTruthy();
    expect(avatar?.getAttribute('data-agent-fingerprint')).toBe(
      synthesizeAvatarDna('Atlas').fingerprint,
    );
    expect(avatar?.querySelector('svg')).toBeTruthy();
    view.unmount();
  });
});

describe('AvatarForge', () => {
  it('renders the identity controls', async () => {
    const view = await render(
      <AvatarForge
        name="Atlas"
        color="#f36c21"
        shape="star"
        onNameChange={() => {}}
        onColorChange={() => {}}
        onShapeChange={() => {}}
      />,
    );

    expect(view.container.querySelector('.zv-avatar')).toBeTruthy();
    expect(view.container.querySelectorAll('button').length).toBeGreaterThan(10);
    view.unmount();
  });
});
