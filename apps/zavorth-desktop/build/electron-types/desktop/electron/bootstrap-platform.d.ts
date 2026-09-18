declare function isWslEnvironment(env?: NodeJS.ProcessEnv, platform?: NodeJS.Platform, kernelRelease?: any): boolean;
declare function isWindowsBinaryPathInWsl(filePath: any, options?: {
    isWsl?: boolean;
    env?: NodeJS.ProcessEnv;
    platform?: NodeJS.Platform;
}): boolean;
declare function bundledRuntimeImportCheck(platform?: NodeJS.Platform): "import fastapi, uvicorn, winpty" | "import fastapi, uvicorn, ptyprocess";
/**
 * Decide whether the app is being shown over a remote/forwarded display, where
 * Chromium's GPU compositor produces an unstable, flickering surface (it can't
 * present accelerated layers cleanly over the wire). Native local Windows/macOS
 * sessions composite locally and never hit this, so we only fall back to
 * software rendering when a remote display is detected.
 *
 * Returns a short reason string when GPU acceleration should be disabled, or
 * null to keep it enabled. `HERMES_DESKTOP_DISABLE_GPU` overrides detection
 * both ways (1/true/yes/on → always disable, 0/false/no/off → never disable).
 *
 * Pure + dependency-free so it can be unit-tested and called before app ready.
 */
declare function detectRemoteDisplay(options?: {
    env?: NodeJS.ProcessEnv;
    platform?: NodeJS.Platform;
}): string;
/**
 * Resolve the Chromium `--password-store` switch for Linux safeStorage.
 *
 * Without the switch Chromium often fails to pick a keychain backend when the
 * app is launched outside a full desktop session, safeStorage reports
 * encryption as unavailable, and hardening.ts refuses to persist remote
 * gateway tokens. The `hermes desktop` launcher detects the session keychain
 * (or reads `desktop.password_store` from config.yaml) and bridges the value
 * in via HERMES_DESKTOP_PASSWORD_STORE.
 *
 * Returns `{ store, warning }`: `store` is the validated backend to apply (or
 * null to leave Chromium's default), `warning` is a message to log for
 * unrecognized values. Pure + dependency-free so it can be unit-tested and
 * called before app ready.
 */
declare function resolveLinuxPasswordStore(options?: {
    env?: NodeJS.ProcessEnv;
    platform?: NodeJS.Platform;
}): {
    store: any;
    warning: string;
} | {
    store: string;
    warning: any;
};
export { bundledRuntimeImportCheck, detectRemoteDisplay, isWindowsBinaryPathInWsl, isWslEnvironment, resolveLinuxPasswordStore };
