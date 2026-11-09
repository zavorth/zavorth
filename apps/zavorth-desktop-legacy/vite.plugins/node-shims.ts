/**
 * vite.plugins/node-shims.ts
 *
 * Vite/Rolldown plugin que substitui built-ins do Node.js (`node:path`,
 * `node:fs`, etc.) por shims puros de JavaScript ao buildar o **renderer** do
 * Electron.
 *
 * Por que existe:
 *  - O renderer roda sandboxado (`contextIsolation: true`,
 *    `sandbox: true`, `nodeIntegration: false`), então built-ins do Node não
 *    existem nele.
 *  - O Rolldown não respeita `resolve.alias` para módulos com prefixo
 *    `node:` — ele trata built-ins do Node de forma especial e os substitui
 *    por `{}`, quebrando qualquer dependência (ex.: Zod, logger) que chame
 *    `path.join`, `fs.existsSync`, etc. sem guarda de ambiente.
 *  - Shimar globalmente via `window` não basta, porque o código-fonte faz
 *    `import path from 'node:path'`, que o Rolldown transforma em chamadas de
 *    `__importDefault(require('node:path'))` — e `require` não existe no
 *    renderer.
 *
 * Como funciona:
 *  - Intercepta a resolução de IDs `node:path` e `node:fs` e redireciona para
 *    arquivos shim locais (puro JS, sem dependências do Node).
 *  - Apenas no build de produção (`command === 'build'`). Em `serve`/`dev` o
 *    Vite dev server já lida com isso de forma diferente.
 *
 * Os shims são intencionalmente superficiais: implementam apenas as operações
 * de string/estrutura que o código realmente usa. Qualquer operação real de
 * sistema de arquivos ou processo continua indo pelo IPC via `zavorthDesktop`
 * (preload), que é a porta da frente correta do renderer.
 */

import { Plugin } from 'vite'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = import.meta.dirname ?? resolve(fileURLToPath(import.meta.url), '..')
const DESKTOP_ROOT = resolve(__dirname, '..')

// Built-ins do Node que o renderer não tem e que aparecem no grafo de
// dependências. Cada um aponta para um shim puro de JS.
const NODE_BUILTIN_SHIMS: Record<string, string> = {
  'node:path': join(DESKTOP_ROOT, 'src/shims/node-path.ts'),
  'node:fs': join(DESKTOP_ROOT, 'src/shims/node-fs.ts'),
}

export function nodeShimsPlugin(): Plugin {
  return {
    name: 'zavorth:node-shims',
    enforce: 'pre',

    config(_config, { command }) {
      // Apenas no build de produção. Em dev (`vite serve`) o Vite já
      // resolve built-ins do Node via seu próprio mecanismo de otimização de
      // dependências, e aplicar este plugin lá poderia desviar o comportamento
      // esperado do dev server.
      if (command !== 'build') return {}

      return {
        resolve: {
          alias: Object.fromEntries(
            Object.entries(NODE_BUILTIN_SHIMS).map(([builtin, shimPath]) => [
              builtin,
              shimPath,
            ])
          ),
        },
      }
    },

    // Garante que o shim seja resolvido mesmo que o Rolldown ignore o alias
    // para built-ins `node:`. Intercepta o ID de resolução e força o caminho
    // do arquivo shim.
    resolveId(source, importer, options) {
      if (source in NODE_BUILTIN_SHIMS) {
        const shimPath = NODE_BUILTIN_SHIMS[source]
        if (existsSync(shimPath)) {
          return {
            id: shimPath,
            resolvedBy: 'zavorth:node-shims',
          }
        }
      }
      return null
    },

    // Carrega o conteúdo do shim quando o Rolldown pedir.
    load(id) {
      for (const shimPath of Object.values(NODE_BUILTIN_SHIMS)) {
        if (id === shimPath) {
          return readFileSync(id, 'utf8')
        }
      }
      return null
    },
  }
}
