import fs from 'node:fs';
import path from 'node:path';

/**
 * Vite resolves `?raw` imports at build time; Jest resolves them as literal
 * paths, so the grouped suite maps the swarm overlay stylesheet here and
 * exports the real content the iframe script embeds.
 */
const cssPath = path.resolve(
  __dirname,
  '../../packages/zavorth-ui/src/motion/swarm/infrastructure/swarm-overlay.css',
);

export default fs.readFileSync(cssPath, 'utf8');
