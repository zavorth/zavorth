/**
 * CommonJS stand-in for `@iconify-icons/*`.
 *
 * Those packages are ESM-only (`"type": "module"`), and Jest's CommonJS runtime
 * cannot execute them. The suites that reach a connection card assert its
 * structure and copy, not the third-party glyph payloads, so a minimal valid
 * IconifyIcon is enough to render the component.
 */
const glyph = {
  body: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
  width: 24,
  height: 24,
};

module.exports = glyph;
