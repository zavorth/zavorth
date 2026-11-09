import net from 'node:net'
import type { EnumeratedWindow } from './window-below'

const SOCKET_COMMAND_TIMEOUT_MS = 1000

export interface RawHyprlandClientDescriptor {
  readonly address?: string
  readonly at?: [number, number]
  readonly class?: string
  readonly pid?: number
  readonly size?: [number, number]
  readonly title?: string
  readonly workspace?: { id?: number }
  readonly focusHistoryID?: number
}

export class HyprlandCompositorGateway {
  public static resolveSocketPath(environment: NodeJS.ProcessEnv, userIdentifier: number): string | null {
    const signatureKey = environment.HYPRLAND_INSTANCE_SIGNATURE
    if (!signatureKey) {
      return null
    }

    const runtimeDirectory = environment.XDG_RUNTIME_DIR
      ? `${environment.XDG_RUNTIME_DIR}/hypr`
      : `/run/user/${userIdentifier}/hypr`

    return `${runtimeDirectory}/${signatureKey}/.socket.sock`
  }

  public static parseClients(rawJsonPayload: string, callerProcessId: number): EnumeratedWindow[] {
    let deserialized: unknown
    try {
      deserialized = JSON.parse(rawJsonPayload)
    } catch {
      return []
    }

    if (!Array.isArray(deserialized)) {
      return []
    }

    const clientRecords = deserialized as RawHyprlandClientDescriptor[]
    const currentInstance = clientRecords.find(entry => entry.pid === callerProcessId)
    const activeWorkspaceId = currentInstance?.workspace?.id

    const scopedClients = activeWorkspaceId === undefined
      ? clientRecords
      : clientRecords.filter(entry => entry.workspace?.id === activeWorkspaceId)

    return scopedClients
      .filter(entry => {
        const hasPositiveWidth = (entry.size?.[0] ?? 0) > 0
        const hasPositiveHeight = (entry.size?.[1] ?? 0) > 0
        return entry.pid !== callerProcessId && hasPositiveWidth && hasPositiveHeight
      })
      .sort((a, b) => {
        const orderA = a.focusHistoryID ?? Number.MAX_SAFE_INTEGER
        const orderB = b.focusHistoryID ?? Number.MAX_SAFE_INTEGER
        return orderA - orderB
      })
      .map(entry => ({
        app: entry.class ?? '',
        bounds: {
          x: entry.at?.[0] ?? 0,
          y: entry.at?.[1] ?? 0,
          width: entry.size?.[0] ?? 0,
          height: entry.size?.[1] ?? 0
        },
        id: Number.parseInt(entry.address ?? '', 16) || 0,
        pid: entry.pid ?? 0,
        title: entry.title ?? ''
      }))
  }

  public static executeSocketCommand(socketFilePath: string, commandString: string): Promise<string | null> {
    return new Promise(resolve => {
      let responsePayload = ''
      let isCompleted = false

      const socketChannel = net.createConnection(socketFilePath)

      const completeWithResult = (result: string | null): void => {
        if (isCompleted) return
        isCompleted = true
        socketChannel.destroy()
        resolve(result)
      }

      socketChannel.setTimeout(SOCKET_COMMAND_TIMEOUT_MS, () => completeWithResult(null))
      socketChannel.on('error', () => completeWithResult(null))
      socketChannel.on('connect', () => socketChannel.write(commandString))
      socketChannel.on('data', chunk => {
        responsePayload += chunk.toString('utf8')
      })
      socketChannel.on('end', () => completeWithResult(responsePayload))
    })
  }

  public static async queryWindows(
    callerProcessId: number,
    environment: NodeJS.ProcessEnv = process.env,
    userIdentifier: number = process.getuid?.() ?? 0
  ): Promise<EnumeratedWindow[] | null> {
    const socketAddress = this.resolveSocketPath(environment, userIdentifier)
    if (!socketAddress) {
      return null
    }

    const rawResponse = await this.executeSocketCommand(socketAddress, 'j/clients')
    if (!rawResponse) {
      return null
    }

    const formattedWindows = this.parseClients(rawResponse, callerProcessId)
    return formattedWindows.length > 0 ? formattedWindows : null
  }
}

export function hyprlandSocketPath(env: NodeJS.ProcessEnv, uid: number): null | string {
  return HyprlandCompositorGateway.resolveSocketPath(env, uid)
}

export function parseHyprlandClients(payload: string, selfPid: number): EnumeratedWindow[] {
  return HyprlandCompositorGateway.parseClients(payload, selfPid)
}

export function hyprlandRequest(socketPath: string, command: string): Promise<null | string> {
  return HyprlandCompositorGateway.executeSocketCommand(socketPath, command)
}

export async function readHyprlandWindows(
  selfPid: number,
  env: NodeJS.ProcessEnv = process.env,
  uid: number = process.getuid?.() ?? 0
): Promise<EnumeratedWindow[] | null> {
  return HyprlandCompositorGateway.queryWindows(selfPid, env, uid)
}
