import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { gitRootForIpc, GitRepositoryResolver, findGitRoot } from './git-root'

function createSandboxDirectory(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-git-isolation-'))
}

describe('Git Repository Discovery & Boundary Resolver', () => {
  it('rejects invalid inputs, empty tokens, and non-canonical device paths', async () => {
    expect(await gitRootForIpc('')).toBeNull()
    expect(await gitRootForIpc('   ')).toBeNull()
    expect(await gitRootForIpc(null as unknown as string)).toBeNull()
    expect(await gitRootForIpc('\\\\?\\C:\\device')).toBeNull()
    expect(await gitRootForIpc('file:///%E0%A4%A')).toBeNull()
  })

  it('traverses directory hierarchies to locate closest .git repository boundary', async () => {
    const sandboxRoot = createSandboxDirectory()

    try {
      const gitDirectory = path.join(sandboxRoot, '.git')
      const nestedModuleDir = path.join(sandboxRoot, 'packages', 'core', 'src')
      const targetSourceFile = path.join(nestedModuleDir, 'entry.ts')

      fs.mkdirSync(gitDirectory, { recursive: true })
      fs.mkdirSync(nestedModuleDir, { recursive: true })
      fs.writeFileSync(targetSourceFile, 'export const active = true;\n', 'utf8')

      expect(await gitRootForIpc(sandboxRoot)).toBe(sandboxRoot)
      expect(await gitRootForIpc(nestedModuleDir)).toBe(sandboxRoot)
      expect(await gitRootForIpc(targetSourceFile)).toBe(sandboxRoot)
      expect(await gitRootForIpc(pathToFileURL(targetSourceFile).toString())).toBe(sandboxRoot)
      expect(await gitRootForIpc(path.join(nestedModuleDir, 'uncreated-file.ts'))).toBe(sandboxRoot)

      expect(findGitRoot(nestedModuleDir)).toBe(sandboxRoot)
      expect(GitRepositoryResolver.locateGitRoot(nestedModuleDir)).toBe(sandboxRoot)
    } finally {
      fs.rmSync(sandboxRoot, { recursive: true, force: true })
    }
  })
})
