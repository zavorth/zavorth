/**
 * vite.plugins/inject-globals-shim.ts
 *
 * Vite plugin que injeta um <script> não-module no <head> do index.html
 * apontando para o arquivo de shims do renderer (renderer-shims.js),
 * garantindo que globalThis.process, globalThis.Buffer e
 * globalThis.require existam antes de qualquer módulo ES ser avaliado.
 *
 * O arquivo renderer-shims.js é copiado para dist/ pelo plugin de build
 * (write-shims-asset.ts) e referenciado aqui via caminho relativo.
 */

import { Plugin } from 'vite'

export function injectGlobalsShimPlugin(): Plugin {
  return {
    name: 'zavorth:inject-globals-shim',
    enforce: 'pre',

    config(_config, { command }) {
      if (command !== 'build') return {}
      return {}
    },

    transformIndexHtml(html) {
      const shimSrc = './assets/renderer-shims.js'
      const marker = '<script type="module"'
      const idx = html.indexOf(marker)
      if (idx !== -1) {
        return html.slice(0, idx) +
          '<script src="' + shimSrc + '"></script>\n    ' +
          html.slice(idx)
      }
      return html
    },
  }
}
