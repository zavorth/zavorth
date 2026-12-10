'use strict';

/**
 * `simple-icons` is a build-time dependency of the `@zavorth/ui` package and is
 * not linked into the root Jest workspace. The grouped suite only consumes the
 * icon shape (`title`, `hex`, `path`), so this stub keeps every named import
 * resolvable without duplicating the 3k-icon barrel.
 */
const ICON_PATH =
  'M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm0 4.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15z';

const cache = new Map();

function createIcon(name) {
  const slug = name.replace(/^si/, '').toLowerCase();
  return {
    title: slug,
    slug,
    hex: '334155',
    path: ICON_PATH,
    svg: `<svg role="img" viewBox="0 0 24 24"><path d="${ICON_PATH}"/></svg>`,
    source: 'https://example.com',
  };
}

module.exports = new Proxy(
  { __esModule: true },
  {
    get(target, property) {
      if (typeof property !== 'string' || property === 'then' || property === '__esModule') {
        return target[property];
      }
      if (!cache.has(property)) {
        cache.set(property, createIcon(property));
      }
      return cache.get(property);
    },
    has(target, property) {
      return typeof property === 'string' && property !== 'then';
    },
  },
);
