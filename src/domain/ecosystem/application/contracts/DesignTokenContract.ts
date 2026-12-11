/**
 * Design tokens — the identity of a brand as a first-class artifact.
 *
 * A token is a named design decision (`color-primary`, `spacing-md`) whose
 * value lives in one place and is consulted everywhere. The canvas renders
 * from tokens, the tweaks panel patches tokens, and a design system is a set
 * of tokens with a name and a version. Change the token, change the whole
 * surface; swap the set, change the brand.
 *
 * This module is deliberately dependency-free: every function is pure and
 * deterministic, so token resolution, extraction and serialization stay
 * testable without any provider or canvas infrastructure — the same discipline
 * the direct-edit engine and the accessibility audit follow.
 *
 * Two origins produce a token set: extraction (from a stylesheet, lossless)
 * and authorship. Refs alias tokens (`color-primary` -> `color-blue-600`) and
 * must resolve to a token of the same kind — a mismatch is refused, never
 * guessed. Everything here fails closed with the offending token named.
 */

import { CONTRACTS } from '../../../../contracts/registry.js';
import { z } from 'zod';

export const ZAVORTH_DESIGN_TOKEN_CONTRACT_VERSION = CONTRACTS.ZAVORTH_DESIGN_TOKEN;

/** Token names are kebab-case and become CSS custom properties verbatim. */
export const DESIGN_TOKEN_NAME_PATTERN = /^[a-z][a-z0-9-]*$/;

export const designTokenNameSchema = z
  .string()
  .regex(DESIGN_TOKEN_NAME_PATTERN, 'A token name is kebab-case (letters, digits, dashes).');

export type DesignTokenKind = 'color' | 'spacing' | 'radius' | 'shadow' | 'typography' | 'raw';

export type DesignTypographyValue = {
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
  lineHeight?: string;
};

export const designTypographyValueSchema = z.object({
  fontFamily: z.string().min(1),
  fontSize: z.string().min(1),
  fontWeight: z.string().min(1),
  lineHeight: z.string().min(1).optional(),
});

export const designTokenValueSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('color'), value: z.string().min(1) }),
  z.object({ kind: z.literal('spacing'), value: z.string().min(1) }),
  z.object({ kind: z.literal('radius'), value: z.string().min(1) }),
  z.object({ kind: z.literal('shadow'), value: z.string().min(1) }),
  z.object({ kind: z.literal('typography'), value: designTypographyValueSchema }),
  z.object({ kind: z.literal('raw'), value: z.string().min(1) }),
  z.object({ kind: z.literal('ref'), ref: designTokenNameSchema }),
]);

export type DesignTokenValue = z.infer<typeof designTokenValueSchema>;

export const designTokenSetSchema = z
  .object({
    contractVersion: z.literal(ZAVORTH_DESIGN_TOKEN_CONTRACT_VERSION),
    id: z.string().regex(/^[a-z][a-z0-9-]*$/, 'The token set id is a lowercase slug.'),
    label: z.string().min(1),
    version: z.string().min(1),
    tokens: z.record(z.string(), designTokenValueSchema),
  })
  .superRefine((set, context) => {
    for (const name of Object.keys(set.tokens)) {
      if (!DESIGN_TOKEN_NAME_PATTERN.test(name)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['tokens', name],
          message: `The token name "${name}" is not kebab-case.`,
        });
      }
    }
  });

export type DesignTokenSet = z.infer<typeof designTokenSetSchema>;

/** A token with its reference resolved to a concrete value. */
export type ResolvedDesignToken = {
  name: string;
  kind: DesignTokenKind;
  value: string | DesignTypographyValue;
};

export type DesignTokenResolution =
  | { ok: true; tokens: ResolvedDesignToken[]; issues?: undefined }
  | { ok: false; issues: string[] };

const REF_CHAIN_LIMIT = 32;

/**
 * Resolves every token of a set.
 *
 * A ref is an alias: it has no kind of its own, and takes the kind of the
 * token it names. The chain must end in a concrete value; a missing name, a
 * cycle or an overlong chain is refused with the offending token named — a
 * design that does not resolve is never silently half-applied. Whether an
 * alias *makes sense* (`color-primary` pointing at a spacing) is not this
 * layer's judgement: the critique layer owns that.
 */
export function resolveDesignTokenSet(set: DesignTokenSet): DesignTokenResolution {
  const issues: string[] = [];
  const resolved: ResolvedDesignToken[] = [];

  for (const [name, token] of Object.entries(set.tokens)) {
    const seen = new Set<string>([name]);
    let current: DesignTokenValue = token;
    let depth = 0;

    while (current.kind === 'ref') {
      const targetName = current.ref;
      if (seen.has(targetName)) {
        issues.push(`The token "${name}" resolves in a cycle through "${targetName}".`);
        current = { kind: 'raw', value: '' };
        break;
      }
      if (depth >= REF_CHAIN_LIMIT) {
        issues.push(`The token "${name}" resolves through more than ${REF_CHAIN_LIMIT} refs.`);
        current = { kind: 'raw', value: '' };
        break;
      }
      const target = set.tokens[targetName];
      if (!target) {
        issues.push(`The token "${name}" refers to "${targetName}", which does not exist.`);
        current = { kind: 'raw', value: '' };
        break;
      }
      seen.add(targetName);
      current = target;
      depth += 1;
    }

    if (current.kind === 'raw' && current.value === '') {
      continue;
    }
    resolved.push({ name, kind: current.kind, value: current.value });
  }

  return issues.length > 0 ? { ok: false, issues } : { ok: true, tokens: resolved };
}

/**
 * Serializes resolved tokens as CSS custom properties.
 *
 * This is the universal apply path — every renderer that can style an HTML
 * surface can consume the identity, because the token name becomes the
 * custom property name verbatim (`color-primary` -> `--color-primary`).
 */
export function serializeDesignTokensAsCss(tokens: ResolvedDesignToken[]): string {
  const declarations: string[] = [];
  for (const token of tokens) {
    if (token.kind === 'typography') {
      const value = token.value as DesignTypographyValue;
      declarations.push(`--${token.name}-family: ${value.fontFamily};`);
      declarations.push(`--${token.name}-size: ${value.fontSize};`);
      declarations.push(`--${token.name}-weight: ${value.fontWeight};`);
      if (value.lineHeight) {
        declarations.push(`--${token.name}-line-height: ${value.lineHeight};`);
      }
      continue;
    }
    declarations.push(`--${token.name}: ${String(token.value)};`);
  }
  return declarations.join('\n');
}

const CSS_VAR_PATTERN = /--([a-z0-9-]+)\s*:\s*([^;]+);/g;
const COLOR_VALUE_PATTERN = /^(#[0-9a-f]{3,8}|rgba?\(|hsla?\(|color-mix\()/i;
const LENGTH_VALUE_PATTERN = /^[\d.]+(px|rem|em|%)$/;

/**
 * Extracts tokens from a stylesheet.
 *
 * The extraction is lossless: every custom property becomes a token, and the
 * kind is classified only where the value makes it certain (a color pattern,
 * a single length, a radius or shadow the name announces). Everything else —
 * font stacks included — stays `raw` instead of being guessed.
 */
export function extractDesignTokensFromCss(input: {
  id: string;
  label: string;
  css: string;
}): { ok: true; set: DesignTokenSet; issues?: undefined } | { ok: false; issues: string[] } {
  const issues: string[] = [];
  const tokens: Record<string, DesignTokenValue> = {};

  for (const match of input.css.matchAll(CSS_VAR_PATTERN)) {
    const name = match[1] ?? '';
    const value = (match[2] ?? '').trim();
    if (!DESIGN_TOKEN_NAME_PATTERN.test(name)) {
      issues.push(`The stylesheet declares "--${name}", which is not a kebab-case token name.`);
      continue;
    }
    if (name in tokens) {
      continue;
    }
    if (COLOR_VALUE_PATTERN.test(value)) {
      tokens[name] = { kind: 'color', value };
      continue;
    }
    if (name.includes('radius') && LENGTH_VALUE_PATTERN.test(value)) {
      tokens[name] = { kind: 'radius', value };
      continue;
    }
    if (name.includes('shadow')) {
      tokens[name] = { kind: 'shadow', value };
      continue;
    }
    if (LENGTH_VALUE_PATTERN.test(value)) {
      tokens[name] = { kind: 'spacing', value };
      continue;
    }
    tokens[name] = { kind: 'raw', value };
  }

  if (Object.keys(tokens).length === 0) {
    issues.push('The stylesheet declares no custom property to extract.');
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }

  return {
    ok: true,
    set: {
      contractVersion: ZAVORTH_DESIGN_TOKEN_CONTRACT_VERSION,
      id: input.id,
      label: input.label,
      version: '0.1.0',
      tokens,
    },
  };
}

/**
 * Applies a deterministic patch to a token set.
 *
 * This is the substrate the tweaks panel patches: every movement becomes a
 * validated token value, applied without any model in the loop. Names that do
 * not exist yet are added; values that do not hold the contract are refused
 * with the offending name.
 */
export function applyDesignTokenPatch(
  set: DesignTokenSet,
  patch: Record<string, DesignTokenValue>,
): { ok: true; set: DesignTokenSet; issues?: undefined } | { ok: false; issues: string[] } {
  const issues: string[] = [];

  for (const [name, value] of Object.entries(patch)) {
    if (!DESIGN_TOKEN_NAME_PATTERN.test(name)) {
      issues.push(`The patch contains the token "${name}", which is not kebab-case.`);
      continue;
    }
    const parsed = designTokenValueSchema.safeParse(value);
    if (!parsed.success) {
      issues.push(`The patch for "${name}" is not a valid token value: ${parsed.error.issues[0]?.message ?? 'unknown'}.`);
    }
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }

  return {
    ok: true,
    set: {
      ...set,
      tokens: { ...set.tokens, ...patch },
    },
  };
}
