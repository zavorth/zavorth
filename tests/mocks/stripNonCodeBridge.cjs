'use strict';

/**
 * `scripts/lib/strip-non-code.mjs` is a native ESM build helper. Jest's
 * CommonJS runtime cannot require ESM directly, and routing the bridge through
 * Node's native require(esm) makes Jest's module mapper re-enter this same
 * bridge, which yields a partial (empty) module. Evaluate the real source in a
 * CommonJS wrapper instead so the test still covers the production algorithm
 * without duplicating it.
 */

const fs = require('node:fs');
const path = require('node:path');

const modulePath = path.resolve(__dirname, '..', '..', 'scripts', 'lib', 'strip-non-code.mjs');
const source = fs.readFileSync(modulePath, 'utf8');
const commonJs = source
  .replace(/\bexport\s+function\s+/g, 'function ')
  .concat('\nmodule.exports = { stripComments, stripCode, stripTemplates };\n');

const factory = new Function('module', 'exports', 'require', '__filename', '__dirname', commonJs);
const mod = { exports: {} };
factory(mod, mod.exports, require, modulePath, path.dirname(modulePath));

module.exports = mod.exports;
