import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'

export interface ProcessSupervisorOptions {
  readonly root: string
  readonly port?: number
  readonly host?: string
  readonly profile?: string
  readonly env?: Record<string, string>
  readonly cwd?: string
  readonly socketPath?: string
  readonly onOutput?: (chunk: string, isError: boolean) => void
  readonly onExit?: (code: number | null, signal: NodeJS.Signals | null) => void
}

export interface ProcessSupervisorStatus {
  readonly running: boolean
  readonly pid?: number
  readonly port?: number
  readonly socketPath?: string
  readonly exitCode?: number | null
}

export class ZavorthProcessSupervisor {
  private child: ChildProcess | null = null
  private assignedPort: number | null = null
  private controlSocketPath: string | null = null
  private exitCode: number | null = null

  public constructor(private readonly options: ProcessSupervisorOptions) {}

  public async start(): Promise<ProcessSupervisorStatus> {
    if (this.child && !this.child.killed && this.child.exitCode === null) {
      return this.getStatus()
    }

    const { command, args, env, cwd } = this.resolveLaunchConfiguration()

    return new Promise((resolve, reject) => {
      let started = false

      try {
        const child = spawn(command, args, {
          cwd,
          env: {
            ...process.env,
            ...env
          },
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true
        })

        this.child = child

        child.stdout?.setEncoding('utf8').on('data', (chunk: string) => {
          this.parsePortAnnouncement(chunk)
          this.options.onOutput?.(chunk, false)

          if (!started && (this.assignedPort || chunk.includes('listening') || chunk.includes('ready') || chunk.includes('started'))) {
            started = true
            resolve(this.getStatus())
          }
        })

        child.stderr?.setEncoding('utf8').on('data', (chunk: string) => {
          this.options.onOutput?.(chunk, true)
        })

        child.once('error', (err: Error) => {
          if (!started) {
            started = true
            reject(err)
          }
        })

        child.once('exit', (code, signal) => {
          this.exitCode = code
          this.child = null
          this.options.onExit?.(code, signal)

          if (!started) {
            started = true
            reject(new Error(`Zavorth process exited prematurely with code ${code} (${signal})`))
          }
        })

        setTimeout(() => {
          if (!started) {
            started = true
            resolve(this.getStatus())
          }
        }, 1500)
      } catch (err) {
        reject(err)
      }
    })
  }

  public async stop(timeoutMs = 5000): Promise<void> {
    const child = this.child
    if (!child || child.killed || child.exitCode !== null) {
      return
    }

    return new Promise<void>((resolve) => {
      let resolved = false
      const finish = () => {
        if (!resolved) {
          resolved = true
          this.child = null
          resolve()
        }
      }

      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL')
        } catch {
          // Process already gone
        }
        finish()
      }, timeoutMs)

      child.once('exit', () => {
        clearTimeout(timer)
        finish()
      })

      try {
        child.kill('SIGTERM')
      } catch {
        clearTimeout(timer)
        finish()
      }
    })
  }

  public getStatus(): ProcessSupervisorStatus {
    const isAlive = Boolean(this.child && !this.child.killed && this.child.exitCode === null)
    return {
      running: isAlive,
      pid: this.child?.pid,
      port: this.assignedPort ?? this.options.port,
      socketPath: this.controlSocketPath ?? this.options.socketPath,
      exitCode: this.exitCode
    }
  }

  public async probeControlSocket(): Promise<boolean> {
    const socketPath = this.controlSocketPath || this.options.socketPath
    if (!socketPath) {
      return false
    }

    return new Promise<boolean>((resolve) => {
      const client = net.createConnection({ path: socketPath }, () => {
        client.end()
        resolve(true)
      })

      client.setTimeout(1500, () => {
        client.destroy()
        resolve(false)
      })

      client.once('error', () => {
        client.destroy()
        resolve(false)
      })
    })
  }

  private resolveLaunchConfiguration(): {
    command: string
    args: string[]
    env: Record<string, string>
    cwd: string
  } {
    const root = this.options.root
    const cwd = this.options.cwd || root
    const distEntry = path.join(root, 'dist', 'index.js')
    const srcEntry = path.join(root, 'src', 'index.ts')
    const binEntry = path.join(root, 'bin', 'zavorth.js')

    const nodeExecutable = process.execPath.toLowerCase().endsWith('node.exe') || process.execPath.toLowerCase().endsWith('node')
      ? process.execPath
      : (process.env.NODE_BINARY || 'node')

    const args: string[] = []
    let entryScript: string

    if (fs.existsSync(distEntry)) {
      entryScript = distEntry
    } else if (fs.existsSync(srcEntry)) {
      entryScript = srcEntry
      args.unshift('--loader', 'tsx')
    } else if (fs.existsSync(binEntry)) {
      entryScript = binEntry
    } else {
      entryScript = distEntry
    }

    args.push(entryScript)

    if (this.options.profile) {
      args.push('--profile', this.options.profile)
    }

    const host = this.options.host || '127.0.0.1'
    const port = this.options.port !== undefined ? String(this.options.port) : '0'
    args.push('--host', host, '--port', port)

    const homeDir = process.env.ZAVORTH_HOME || path.join(process.env.USERPROFILE || process.env.HOME || '.', '.zavorth')
    const socketPath = this.options.socketPath || (process.platform === 'win32'
      ? `\\\\.\\pipe\\zavorth-control-${process.pid}`
      : path.join(homeDir, 'zavorth-control.sock'))

    this.controlSocketPath = socketPath

    const env: Record<string, string> = {
      ZAVORTH_HOME: homeDir,
      ZAVORTH_WEB_PORT: port,
      ZAVORTH_WEB_HOST: host,
      ZAVORTH_CONTROL_SOCKET: socketPath,
      NODE_ENV: process.env.NODE_ENV || 'production',
      ...this.options.env
    }

    return {
      command: nodeExecutable,
      args,
      env,
      cwd
    }
  }

  private parsePortAnnouncement(output: string): void {
    const match = output.match(/(?:listening|port|server on)[:\s]+(?:http:\/\/)?(?:[a-zA-Z0-9.-]+:)?(\d+)/i)
    if (match && match[1]) {
      const port = Number.parseInt(match[1], 10)
      if (Number.isFinite(port) && port > 0) {
        this.assignedPort = port
      }
    }
  }
}
