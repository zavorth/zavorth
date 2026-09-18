/**
 * HUD windowing profile — one object for every operation that used to
 * special-case OS / Ozone / compositor.
 *
 * The Ozone backend (not the login session) is the normalizer: Electron 20+
 * prefers a native Wayland surface on a Wayland session, so `setBounds`
 * position is a no-op there and ignore-mouse restore works. X11 is the
 * inverse. macOS and Windows keep the click-through + renderer-drag design.
 *
 * Capabilities are derived once. Callers ask the profile, they do not
 * re-derive "linux && click-through".
 */
function requestedOzonePlatform(env, argv) {
    let explicit = null;
    let hint = null;
    for (const arg of argv) {
        const match = /^--ozone-platform(-hint)?=(.+)$/.exec(arg);
        if (!match) {
            continue;
        }
        if (match[1]) {
            hint = match[2].toLowerCase();
        }
        else {
            explicit = match[2].toLowerCase();
        }
    }
    return explicit ?? hint ?? env.ELECTRON_OZONE_PLATFORM_HINT?.toLowerCase() ?? null;
}
function sessionIsWayland(env) {
    return env.XDG_SESSION_TYPE === 'wayland' || (Boolean(env.WAYLAND_DISPLAY) && !env.DISPLAY);
}
/**
 * The Ozone platform Electron will actually use on Linux.
 *
 * Unset / `auto` follows the session. An explicit `--ozone-platform=x11`
 * (or `desktop.ozone_platform_hint: x11`) is the COSMIC always-on-top escape
 * hatch and lands on the solid / renderer-drag path.
 */
export function linuxOzoneBackend(env, argv) {
    const requested = requestedOzonePlatform(env, argv);
    if (requested === 'x11') {
        return 'x11';
    }
    if (requested === 'wayland') {
        return 'wayland';
    }
    return sessionIsWayland(env) ? 'wayland' : 'x11';
}
function desktopWindowing(backend) {
    return {
        backend,
        ignoreMouse: true,
        input: 'click-through',
        move: 'renderer',
        clientPlacement: true,
        controlDrag: false,
        workspaceTransfer: false,
        cursorFeed: false
    };
}
export function resolveHudWindowing(platform, env, argv) {
    if (platform === 'darwin') {
        return desktopWindowing('cocoa');
    }
    if (platform === 'win32') {
        return desktopWindowing('win32');
    }
    const backend = linuxOzoneBackend(env, argv);
    const wayland = backend === 'wayland';
    return {
        backend,
        ignoreMouse: wayland,
        input: wayland ? 'click-through' : 'solid',
        move: wayland ? 'native-drag' : 'renderer',
        clientPlacement: !wayland,
        controlDrag: !wayland,
        workspaceTransfer: !wayland,
        cursorFeed: wayland
    };
}
export function hudWindowingView(windowing) {
    return {
        clientPlacement: windowing.clientPlacement,
        controlDrag: windowing.controlDrag,
        nativeDrag: windowing.move === 'native-drag',
        solid: windowing.input === 'solid',
        workspaceTransfer: windowing.workspaceTransfer
    };
}
