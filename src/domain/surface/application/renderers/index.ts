/**
 * Universal Artifact Renderers Barrel (PLANO-N Phase 2).
 * Exposes pure deterministic renderers for all ArtifactTree kinds.
 *
 * M9 Rule: Located strictly in domain surface application renderers.
 * Strictly typed (Zero any), English-First, and Linear-grade resilience.
 */

import type { ArtifactTree } from '../contracts/artifact/ArtifactTreeContract.js';
import { renderDocArtifact, type RenderedArtifactOutput } from './DocArtifactRenderer.js';
import { renderDeckArtifact } from './DeckArtifactRenderer.js';

export { renderDocArtifact, type RenderedArtifactOutput } from './DocArtifactRenderer.js';
export { renderDeckArtifact } from './DeckArtifactRenderer.js';

/**
 * Universal dispatch function that routes an ArtifactTree to its dedicated renderer.
 */
export function renderArtifactTree(tree: ArtifactTree): RenderedArtifactOutput {
  switch (tree.kind) {
    case 'artifact.deck':
      return renderDeckArtifact(tree);

    case 'artifact.doc':
      return renderDocArtifact(tree);

    case 'artifact.design':
    case 'artifact.code':
    default:
      return renderDocArtifact(tree);
  }
}
