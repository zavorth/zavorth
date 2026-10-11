import { z } from 'zod';

export type AgentSpecialtyKind = 'ui' | 'doc';

export const AgentClassificationTargetSchema = z.object({
  nodeId: z.string().optional(),
  tag: z.string().optional(),
  role: z.string().optional(),
  intent: z.string().optional(),
  proposedMutation: z.string().optional(),
  declaredSpecialty: z.enum(['ui', 'doc']).optional(),
});
export type AgentClassificationTarget = z.infer<typeof AgentClassificationTargetSchema>;

const DOC_INTENT_KEYWORDS = [
  'copy',
  'text',
  'doc',
  'document',
  'writing',
  'redigir',
  'conteúdo',
  'heading',
  'title',
  'título',
  'paragraph',
  'parágrafo',
  'desc',
  'description',
  'article',
  'label',
  'typography',
  'tipografia',
] as const;

const UI_INTENT_KEYWORDS = [
  'ui',
  'component',
  'layout',
  'button',
  'botão',
  'card',
  'grid',
  'frame',
  'desenhar',
  'draw',
  'vector',
  'vetor',
  'box',
  'nav',
  'header',
  'footer',
  'style',
  'contrast',
  'spacing',
  'radius',
] as const;

const DOC_HTML_TAGS = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'article',
  'span',
  'blockquote',
  'li',
  'textarea',
  'strong',
  'em',
]);

const UI_HTML_TAGS = new Set([
  'button',
  'nav',
  'header',
  'footer',
  'section',
  'div',
  'svg',
  'form',
  'input',
  'select',
  'aside',
  'main',
]);

/**
 * AgentSpecialtyClassifierService
 *
 * Core domain classifier in Surface Domain:
 * Intelligently discriminates between:
 * - UI Agent: visual layout, spatial component creation, SVG laser path drawing, CSS mutations.
 * - Doc Agent: textual content, token-by-token streaming with blur-in caret, copy & doc mutations.
 *
 * Conforms to strict Clean Code (Zero any, SOLID, English-First, Schema-Validated).
 */
export class AgentSpecialtyClassifierService {
  public classify(target: AgentClassificationTarget): AgentSpecialtyKind {
    const validated = AgentClassificationTargetSchema.parse(target);

    // 1. Explicit declaration has highest priority
    if (validated.declaredSpecialty) {
      return validated.declaredSpecialty;
    }

    // 2. Role-based classification
    if (validated.role) {
      const lowerRole = validated.role.toLowerCase();
      if (lowerRole.includes('doc') || lowerRole.includes('copy') || lowerRole.includes('writer')) {
        return 'doc';
      }
      if (lowerRole.includes('ui') || lowerRole.includes('layout') || lowerRole.includes('design') || lowerRole.includes('frontend')) {
        return 'ui';
      }
    }

    // 3. Semantic intent classification
    if (validated.intent) {
      const lowerIntent = validated.intent.toLowerCase();
      for (const keyword of DOC_INTENT_KEYWORDS) {
        if (lowerIntent.includes(keyword)) {
          return 'doc';
        }
      }
      for (const keyword of UI_INTENT_KEYWORDS) {
        if (lowerIntent.includes(keyword)) {
          return 'ui';
        }
      }
    }

    // 4. HTML tag semantic classification
    if (validated.tag) {
      const lowerTag = validated.tag.toLowerCase();
      if (DOC_HTML_TAGS.has(lowerTag)) {
        return 'doc';
      }
      if (UI_HTML_TAGS.has(lowerTag)) {
        return 'ui';
      }
    }

    // 5. Node identifier heuristics
    if (validated.nodeId) {
      const lowerId = validated.nodeId.toLowerCase();
      if (
        lowerId.includes('title') ||
        lowerId.includes('heading') ||
        lowerId.includes('desc') ||
        lowerId.includes('text') ||
        lowerId.includes('doc') ||
        lowerId.includes('paragraph')
      ) {
        return 'doc';
      }
      if (
        lowerId.includes('btn') ||
        lowerId.includes('button') ||
        lowerId.includes('tag') ||
        lowerId.includes('card') ||
        lowerId.includes('nav') ||
        lowerId.includes('component')
      ) {
        return 'ui';
      }
    }

    // Default to UI for spatial visual canvas operations
    return 'ui';
  }
}
