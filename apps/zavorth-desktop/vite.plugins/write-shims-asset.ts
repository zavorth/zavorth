/**
 * vite.plugins/write-shims-asset.ts
 *
 * Vite plugin que copia src/shims/renderer-shims.js para dist/assets/
 * durante o build de produção, para que o index.html possa referenciá-lo
 * como um <script> não-module injetado antes do bundle do renderer.
 */

import { Plugin } from 'vite'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const DESKTOP_ROOT = resolve(__dirname, '..')

export function writeShimsAssetPlugin(): Plugin {
  return {
    name: 'zavorth:write-shims-asset',
    enforce: 'pre',

    config(_config, { command }) {
      if (command !== 'build') return {}
      return {}
    },

    generateBundle() {
      const source = resolve(DESKTOP_ROOT, 'src/shims/renderer-shims.js')
      const contents = readFileSync(source, 'utf8')

      this.emitFile({
        type: 'asset',
        fileName: 'assets/renderer-shims.js',
        source: contents,
      })
    },
  }
}
