/**
 * Artifact composite node identity (PLANO-N Phase 2).
 *
 * Derivation module extracted from `ArtifactTreeContract` so that the contract
 * stays environment-neutral. The contract is consumed by browser surfaces —
 * `CanvasCrdtContract` imports `ArtifactTreeSchema` from it, and the canvas
 * collab client reaches that contract — so a module importing a Node builtin
 * cannot be part of the contract itself: webpack refuses to bundle `node:`
 * schemes for the browser and fails the build with `UnhandledSchemeError`.
 *
 * Deterministic composite nodeId:
 * n_{sanitizedPath}_{relativeIndex}_{sha256(`${sanitizedPath}:${relativeIndex}:${originSeed}`).slice(0, 6)}
 */

import crypto from 'node:crypto';

export function computeCompositeNodeId(
  hierarchicalPath: string,
  relativeIndex: number,
  originSeed = 'default_seed',
): string {
  const sanitizedPath = (hierarchicalPath || 'root')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 32);

  const hash = crypto
    .createHash('sha256')
    .update(`${sanitizedPath}:${relativeIndex}:${originSeed}`)
    .digest('hex')
    .slice(0, 6);

  return `n_${sanitizedPath}_${relativeIndex}_${hash}`;
}