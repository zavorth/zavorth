/**
 * Motion contract — the universal vocabulary for how generated interfaces
 * enter the screen.
 *
 * Motion is data, not code: a caller names a token, the contract resolves the
 * concrete animation policy, and any renderer may honor it (or ignore it on
 * surfaces that do not animate). The engine never ships an animation library,
 * so the web renderer, a future native renderer, and the text degradation can
 * each implement the same intent their own way.
 *
 * Two hard rules:
 *  1. Channels that cannot animate never receive an animation intent.
 *  2. A user who prefers reduced motion never receives an animation intent.
 */

import { z } from 'zod';

export const MOTION_TOKEN_NAMES = [
  'none',
  'reveal',
  'reveal-stagger',
  'grow',
  'fade-up',
  'slide-in',
  'pulse',
] as const;

export type MotionTokenName = (typeof MOTION_TOKEN_NAMES)[number];

export type MotionEasing = 'entrance' | 'standard' | 'exit';

export interface MotionTokenPolicyShape {
  readonly description: string;
  readonly durationMs: number;
  readonly easing: MotionEasing;
  /** Present only on tokens that sequence multiple children. */
  readonly staggerMs?: number;
}

/** The house vocabulary: short, purposeful, explainable in plain language. */
export const MOTION_TOKEN_POLICY: Readonly<Record<MotionTokenName, MotionTokenPolicyShape>> =
  Object.freeze({
    none: {
      description: 'No motion. The content is simply present.',
      durationMs: 0,
      easing: 'standard',
    },
    reveal: {
      description: 'The surface fades and lifts into place once.',
      durationMs: 220,
      easing: 'entrance',
    },
    'reveal-stagger': {
      description: 'Children arrive one after another, in order (tables, lists, status rows).',
      durationMs: 180,
      easing: 'entrance',
      staggerMs: 40,
    },
    grow: {
      description: 'A metric or bar grows from zero to its value.',
      durationMs: 320,
      easing: 'entrance',
    },
    'fade-up': {
      description: 'A card rises and fades in as it mounts.',
      durationMs: 200,
      easing: 'entrance',
    },
    'slide-in': {
      description: 'A panel slides in from its edge.',
      durationMs: 260,
      easing: 'entrance',
    },
    pulse: {
      description: 'A single attention beat for fresh or changed content.',
      durationMs: 240,
      easing: 'standard',
    },
  });

/** Channel targets whose renderers can animate. Mirrors the interactive-surface predicate. */
export const MOTION_CAPABLE_CHANNEL_TARGETS: readonly string[] = ['web', 'desktop'];

/**
 * Capability answer from the central surface system. The contract never knows
 * or asks for channel names: capability is resolved by the affordance
 * registry and handed in here.
 */
export type MotionCapability = {
  readonly animatedEntrance: boolean;
};

export const motionTokenSchema = z.enum(MOTION_TOKEN_NAMES);

export type MotionIntentInput = {
  /** Requested token. Unknown or absent means no motion. */
  readonly token?: string | null;
  /** Central capability answer: can the surface animate an entrance? */
  readonly capability?: MotionCapability | null;
  /** Free-text surface label, used only inside the reason message. */
  readonly channel?: string | null;
  /** Set when the operator prefers reduced motion (renderers report this). */
  readonly reducedMotion?: boolean;
};

export type MotionDecision = {
  readonly animate: boolean;
  readonly token: MotionTokenName;
  readonly durationMs: number;
  readonly easing: MotionEasing;
  readonly staggerMs?: number;
  readonly reason: string;
};

/**
 * Resolves a motion intent into a concrete, renderable decision.
 * Never throws: an unknown token degrades to no motion with a reason.
 * The decision branches on the central capability answer, never on a name.
 */
export function resolveMotionIntent(input: MotionIntentInput): MotionDecision {
  const requested = String(input.token ?? '').trim();
  const policy = (MOTION_TOKEN_POLICY as Record<string, MotionTokenPolicyShape | undefined>)[
    requested
  ];
  const channelLabel = String(input.channel ?? '').trim();

  if (!requested || !policy) {
    return {
      animate: false,
      token: 'none',
      durationMs: 0,
      easing: 'standard',
      reason: requested
        ? `Unknown motion token "${requested}"; no motion applied.`
        : 'No motion requested.',
    };
  }

  if (policy.durationMs === 0) {
    return {
      animate: false,
      token: 'none',
      durationMs: 0,
      easing: 'standard',
      reason: 'Motion explicitly disabled.',
    };
  }

  if (input.reducedMotion === true) {
    return {
      animate: false,
      token: 'none',
      durationMs: 0,
      easing: 'standard',
      reason: 'The operator prefers reduced motion.',
    };
  }

  const animatedEntrance = input.capability?.animatedEntrance ?? false;
  if (!animatedEntrance) {
    return {
      animate: false,
      token: 'none',
      durationMs: 0,
      easing: 'standard',
      reason: channelLabel
        ? `Surface "${channelLabel}" does not declare the animated entrance affordance; content is presented statically.`
        : 'The surface capability is unknown, so content is presented statically.',
    };
  }

  return {
    animate: true,
    token: requested as MotionTokenName,
    durationMs: policy.durationMs,
    easing: policy.easing,
    staggerMs: policy.staggerMs,
    reason: `${policy.description} Policy: ${policy.durationMs}ms.`,
  };
}

/** Motion vocabulary advertised to the model in prompts and template menus. */
export function describeMotionVocabulary(): string {
  return MOTION_TOKEN_NAMES.filter((token) => token !== 'none')
    .map((token) => {
      const policy = MOTION_TOKEN_POLICY[token];
      const stagger = policy.staggerMs ? ` (stagger ${policy.staggerMs}ms)` : '';
      return `${token}${stagger}: ${policy.description}`;
    })
    .join('; ');
}
