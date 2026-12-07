import type { SwarmTaskCategory } from './SwarmMotionTypes';

/** Semantically classifies an HTML element tag into a swarm agent role category. */
export function classifyElementRole(tagName: string): SwarmTaskCategory {
  const tag = tagName.trim().toUpperCase();
  if (['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'SPAN', 'BLOCKQUOTE', 'ARTICLE'].includes(tag)) {
    return 'copy';
  }
  if (['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'FORM', 'LABEL', 'A'].includes(tag)) {
    return 'ui';
  }
  if (['SVG', 'IMG', 'CANVAS', 'VIDEO', 'FIGURE', 'TABLE'].includes(tag)) {
    return 'visual';
  }
  if (['PRE', 'CODE'].includes(tag)) {
    return 'code';
  }
  return 'layout';
}
