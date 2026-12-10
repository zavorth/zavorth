'use strict';

/**
 * ts-jest emits CommonJS but leaves `import.meta` untouched, which is a parse
 * error in a CommonJS script. Jest then retries the file as ESM, where the
 * emitted `exports` assignment is undefined. Rewrite `import.meta` to a small
 * CJS-safe object so Vite-authored modules can run in the grouped Jest suite.
 *
 * Only applied to files that actually contain `import.meta`, and the object
 * exposes the fields the app reads (`env`, `url`, `filename`, `dirname`).
 */
const { TsJestTransformer } = require('ts-jest');

const CACHE_VERSION = 'zavorth-import-meta-cjs-v1';

const PRELUDE = [
  'const __zavorthImportMeta = {',
  '  env: typeof process !== "undefined" ? process.env : {},',
  '  url: typeof __filename !== "undefined" ? require("node:url").pathToFileURL(__filename).href : "",',
  '  filename: typeof __filename !== "undefined" ? __filename : "",',
  '  dirname: typeof __dirname !== "undefined" ? __dirname : "",',
  '};',
].join('\n');

function rewrite(result) {
  if (!result || typeof result === 'string' || !result.code.includes('import.meta')) {
    return result;
  }
  return {
    ...result,
    code: `${PRELUDE}\n${result.code.replace(/\bimport\.meta\b/g, '__zavorthImportMeta')}`,
  };
}

module.exports = {
  createTransformer(options) {
    const transformer = new TsJestTransformer(options);
    return {
    process(sourceText, sourcePath, transformOptions) {
      return rewrite(transformer.process(sourceText, sourcePath, transformOptions));
    },
    async processAsync(sourceText, sourcePath, transformOptions) {
      return rewrite(await transformer.processAsync(sourceText, sourcePath, transformOptions));
    },
    getCacheKey(sourceText, sourcePath, transformOptions) {
      return `${transformer.getCacheKey(sourceText, sourcePath, transformOptions)}:${CACHE_VERSION}`;
    },
    async getCacheKeyAsync(sourceText, sourcePath, transformOptions) {
      return `${await transformer.getCacheKeyAsync(
        sourceText,
        sourcePath,
        transformOptions,
      )}:${CACHE_VERSION}`;
    },
    };
  },
};
