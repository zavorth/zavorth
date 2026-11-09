export type HudOzoneBackend = 'wayland' | 'x11'
export type HudWindowingBackend = 'cocoa' | 'win32' | HudOzoneBackend
export type HudInput = 'click-through' | 'solid'
export type HudMove = 'native-drag' | 'renderer'

export interface HudWindowing {
  readonly backend: HudWindowingBackend
  readonly ignoreMouse: boolean
  readonly input: HudInput
  readonly move: HudMove
  readonly clientPlacement: boolean
  readonly controlDrag: boolean
  readonly workspaceTransfer: boolean
  readonly cursorFeed: boolean
}

export interface HudWindowingView {
  readonly clientPlacement: boolean
  readonly controlDrag: boolean
  readonly nativeDrag: boolean
  readonly solid: boolean
  readonly workspaceTransfer: boolean
}

export class HudPlatformProfileResolver {
  public static extractOzonePlatformFromArgs(
    environment: NodeJS.ProcessEnv,
    argumentsList: readonly string[]
  ): string | null {
    let explicitFlag: string | null = null
    let hintFlag: string | null = null

    for (const argument of argumentsList) {
      const match = /^--ozone-platform(-hint)?=(.+)$/.exec(argument)
      if (!match) continue

      if (match[1]) {
        hintFlag = match[2]!.toLowerCase()
      } else {
        explicitFlag = match[2]!.toLowerCase()
      }
    }

    return explicitFlag ?? hintFlag ?? environment.ELECTRON_OZONE_PLATFORM_HINT?.toLowerCase() ?? null
  }

  public static isWaylandDisplaySession(environment: NodeJS.ProcessEnv): boolean {
    return environment.XDG_SESSION_TYPE === 'wayland' || (Boolean(environment.WAYLAND_DISPLAY) && !environment.DISPLAY)
  }

  public static detectLinuxOzoneBackend(
    environment: NodeJS.ProcessEnv,
    argumentsList: readonly string[]
  ): HudOzoneBackend {
    const requested = this.extractOzonePlatformFromArgs(environment, argumentsList)

    if (requested === 'x11') return 'x11'
    if (requested === 'wayland') return 'wayland'

    return this.isWaylandDisplaySession(environment) ? 'wayland' : 'x11'
  }

  public static resolveProfile(
    platformName: string,
    environment: NodeJS.ProcessEnv,
    argumentsList: readonly string[]
  ): HudWindowing {
    if (platformName === 'darwin' || platformName === 'win32') {
      const backendTag = platformName === 'darwin' ? 'cocoa' : 'win32'
      return {
        backend: backendTag,
        ignoreMouse: true,
        input: 'click-through',
        move: 'renderer',
        clientPlacement: true,
        controlDrag: false,
        workspaceTransfer: false,
        cursorFeed: false
      }
    }

    const ozoneBackend = this.detectLinuxOzoneBackend(environment, argumentsList)
    const isWayland = ozoneBackend === 'wayland'

    return {
      backend: ozoneBackend,
      ignoreMouse: isWayland,
      input: isWayland ? 'click-through' : 'solid',
      move: isWayland ? 'native-drag' : 'renderer',
      clientPlacement: !isWayland,
      controlDrag: !isWayland,
      workspaceTransfer: !isWayland,
      cursorFeed: isWayland
    }
  }

  public static projectViewSlice(profile: HudWindowing): HudWindowingView {
    return {
      clientPlacement: profile.clientPlacement,
      controlDrag: profile.controlDrag,
      nativeDrag: profile.move === 'native-drag',
      solid: profile.input === 'solid',
      workspaceTransfer: profile.workspaceTransfer
    }
  }
}

export function linuxOzoneBackend(env: NodeJS.ProcessEnv, argv: readonly string[]): HudOzoneBackend {
  return HudPlatformProfileResolver.detectLinuxOzoneBackend(env, argv)
}

export function resolveHudWindowing(
  platform: string,
  env: NodeJS.ProcessEnv,
  argv: readonly string[]
): HudWindowing {
  return HudPlatformProfileResolver.resolveProfile(platform, env, argv)
}

export function hudWindowingView(windowing: HudWindowing): HudWindowingView {
  return HudPlatformProfileResolver.projectViewSlice(windowing)
}
