import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import process from "node:process"
import { cmd } from "@/cli/cmd/cmd"

export interface SandboxMetadata {
  id: string
  createdAt: string
  workspacePath: string
  active: boolean
}

export class SandboxService {
  private readonly rootDir: string
  private readonly storageFile: string
  private readonly sandboxesDir: string

  constructor(workspaceRoot?: string) {
    this.rootDir = workspaceRoot ? path.resolve(workspaceRoot) : process.cwd()
    const zavorthStateDir = path.join(this.rootDir, ".zavorth")
    this.sandboxesDir = path.join(zavorthStateDir, "sandboxes")
    this.storageFile = path.join(zavorthStateDir, "sandboxes.json")
  }

  private ensureStorage(): void {
    if (!fs.existsSync(this.sandboxesDir)) {
      fs.mkdirSync(this.sandboxesDir, { recursive: true })
    }
    if (!fs.existsSync(this.storageFile)) {
      fs.writeFileSync(this.storageFile, JSON.stringify([]), "utf8")
    }
  }

  private readAll(): SandboxMetadata[] {
    this.ensureStorage()
    try {
      const content = fs.readFileSync(this.storageFile, "utf8")
      return JSON.parse(content) as SandboxMetadata[]
    } catch {
      return []
    }
  }

  private writeAll(items: readonly SandboxMetadata[]): void {
    this.ensureStorage()
    fs.writeFileSync(this.storageFile, JSON.stringify(items, null, 2), "utf8")
  }

  public async create(): Promise<{ id: string; path: string }> {
    this.ensureStorage()
    const id = `sbx-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`
    const workspacePath = path.join(this.sandboxesDir, id, "workspace")
    fs.mkdirSync(workspacePath, { recursive: true })

    const record: SandboxMetadata = {
      id,
      createdAt: new Date().toISOString(),
      workspacePath,
      active: true,
    }

    const current = this.readAll()
    this.writeAll([...current, record])
    return { id, path: workspacePath }
  }

  public async destroy(id: string): Promise<boolean> {
    this.ensureStorage()
    const targetDir = path.join(this.sandboxesDir, id)
    if (fs.existsSync(targetDir)) {
      fs.rmSync(targetDir, { recursive: true, force: true })
    }

    const current = this.readAll()
    const updated = current.filter((item) => item.id !== id)
    this.writeAll(updated)
    return true
  }

  public async diff(id: string): Promise<{ id: string; files: readonly string[] }> {
    this.ensureStorage()
    const workspacePath = path.join(this.sandboxesDir, id, "workspace")
    if (!fs.existsSync(workspacePath)) {
      return { id, files: [] }
    }

    const files: string[] = []
    const traverse = (currentDir: string): void => {
      const entries = fs.readdirSync(currentDir, { withFileTypes: true })
      for (const entry of entries) {
        const fullPath = path.join(currentDir, entry.name)
        if (entry.isDirectory()) {
          traverse(fullPath)
        } else if (entry.isFile()) {
          files.push(path.relative(workspacePath, fullPath))
        }
      }
    }

    traverse(workspacePath)
    return { id, files }
  }

  public async status(): Promise<{
    activeCount: number
    windowsAclSupported: boolean
  }> {
    const all = this.readAll()
    return {
      activeCount: all.filter((s) => s.active).length,
      windowsAclSupported: process.platform === "win32",
    }
  }

  public async doctor(): Promise<{ platform: string; isWindows: boolean }> {
    return {
      platform: process.platform,
      isWindows: process.platform === "win32",
    }
  }
}

export const SandboxCommand = cmd({
  command: "sandbox <subcommand>",
  describe: "Sandbox controls",
  builder: (yargs) =>
    yargs
      .command(
        "create",
        "Create sandbox",
        () => {},
        async () => {
          const service = new SandboxService()
          const sandbox = await service.create()
          console.log(`Sandbox created: ${sandbox.id}`)
        }
      )
      .command(
        "destroy <id>",
        "Destroy sandbox",
        (subYargs) => subYargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new SandboxService()
          await service.destroy(argv.id)
          console.log(`Sandbox ${argv.id} destroyed`)
        }
      )
      .command(
        "diff <id>",
        "Sandbox diff",
        (subYargs) => subYargs.positional("id", { type: "string", demandOption: true }),
        async (argv) => {
          const service = new SandboxService()
          const diff = await service.diff(argv.id)
          console.log(JSON.stringify(diff, null, 2))
        }
      )
      .command(
        "status",
        "Sandbox status",
        () => {},
        async () => {
          const service = new SandboxService()
          const status = await service.status()
          console.log(JSON.stringify(status, null, 2))
        }
      )
      .command(
        "doctor",
        "Sandbox doctor",
        () => {},
        async () => {
          const service = new SandboxService()
          const report = await service.doctor()
          console.log(JSON.stringify(report, null, 2))
        }
      )
      .demandCommand(1, "Subcommand required"),
  handler: () => {},
})
