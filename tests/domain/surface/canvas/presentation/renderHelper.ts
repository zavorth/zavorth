/**
 * renderHelper — typed wrapper for react-dom/server renderToStaticMarkup.
 * The pnpm structure does not resolve @types/react-dom/server submodule
 * declarations; this wrapper centralises the require + type assertion so
 * test files stay type-clean.
 */

import type { ReactElement } from 'react';

/* eslint-disable-next-line @typescript-eslint/no-require-imports */
const rdm = require('react-dom/server') as {
  renderToStaticMarkup(node: ReactElement): string;
};

export function renderStatic(node: ReactElement): string {
  return rdm.renderToStaticMarkup(node);
}
