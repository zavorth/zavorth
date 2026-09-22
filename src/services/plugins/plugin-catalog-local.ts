import path from 'node:path';

/**
 * Resolves the on-disk path for a catalog-sourced plugin ("catalog:<name>").
 * Synthetic paths stay inside the project's plugins directory so installs
 * never escape the workspace boundary.
 */
export function resolveCatalogLocalRoot(projectRoot?: string): string {
  return path.join(path.resolve(projectRoot || process.cwd()), 'plugins');
}
