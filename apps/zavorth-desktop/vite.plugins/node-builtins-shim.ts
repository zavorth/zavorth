/**
 * vite.plugins/node-builtins-shim.ts
 *
 * Vite/Rolldown plugin que substitui built-ins do Node.js (`node:path`,
 * `node:fs`) por shims puros de JavaScript no build do renderer do Electron,
 * ANTES que o Rolldown os trate como built-ins e os substitua por `{}`.
 *
 * Por que existe:
 *  - O renderer roda sandboxado (`contextIsolation: true`, `sandbox: true`,
 *    `nodeIntegration: false`), então built-ins do Node não existem nele.
 *  - O Rolldown trata `node:path` / `node:fs` como built-ins do Node e os
 *    substitui por `{}` em tempo de build. Isso quebra dependências (ex.: Zod,
 *    logger) que chamam `path.join`, `fs.existsSync` sem guarda de ambiente,
 *    causando `TypeError: R.default.join is not a function` e
 *    `ReferenceError: process is not defined` no renderer.
 *  - Um `globalThis.require` injetado via HTML não ajuda, porque o Rolldown
 *    já resolveu o import em tempo de build.
 *
 * Como funciona:
 *  - O hook `resolveId` (enforce: 'pre') intercepta imports de `node:path`
 *    e `node:fs` ANTES que o Rolldown os trate como built-ins, retornando o
 *    caminho do shim puro de JS.
 *  - O hook `load` retorna o conteúdo do shim quando o Rolldown pedir o
 *    arquivo.
 *
 * Os shims são intencionalmente superficiais: implementam apenas as operações
 * de string/estrutura que o código realmente usa. Qualquer operação real de
 * sistema de arquivos ou processo continua indo pelo IPC via
 * `zavorthDesktop` (preload).
 */

import { Plugin } from 'vite'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const DESKTOP_ROOT = resolve(__dirname, '..')

const BUILTIN_SHIMS: Record<string, string> = {
  'node:path': resolve(DESKTOP_ROOT, 'src/shims/node-path.js'),
  'path': resolve(DESKTOP_ROOT, 'src/shims/node-path.js'),
  'node:fs': resolve(DESKTOP_ROOT, 'src/shims/node-fs.js'),
  'fs': resolve(DESKTOP_ROOT, 'src/shims/node-fs.js'),
}

export function nodeBuiltinsShimPlugin(): Plugin {
  return {
    name: 'zavorth:node-builtins-shim',
    enforce: 'pre',

    config(_config, { command }) {
      if (command !== 'build') return {}
      return {}
    },

    // Intercepta a resolução de built-ins do Node antes que o Rolldown
    // os trate como built-ins e os substitua por {}.
    resolveId(source, importer, options) {
      if (source in BUILTIN_SHIMS) {
        const shimPath = BUILTIN_SHIMS[source]
        if (existsSync(shimPath)) {
          return {
            id: shimPath,
            resolvedBy: 'zavorth:node-builtins-shim',
          }
        }
      }
      return null
    },

    // Retorna o conteúdo do shim quando o Rolldown pedir o arquivo.
    load(id) {
      for (const shimPath of Object.values(BUILTIN_SHIMS)) {
        if (id === shimPath) {
          return readFileSync(id, 'utf8')
        }
      }
      return null
    },
  }
}
