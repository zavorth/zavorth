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
    config(_config: any, { command }: any) {
      if (command !== 'build') return {}
      return {}
    },
    resolveId(source: string, importer: string | undefined, options: any) {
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
    load(id: string) {
      for (const shimPath of Object.values(BUILTIN_SHIMS)) {
        if (id === shimPath) {
          return readFileSync(id, 'utf8')
        }
      }
      return null
    },
  }
}
