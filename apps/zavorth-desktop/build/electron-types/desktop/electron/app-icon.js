import fs from 'node:fs';
import path from 'node:path';
import { nativeImage } from 'electron';
/** Eager-decoding default probe: the file must decode to a non-empty image. */
export function decodingFileProbe(filePath) {
    try {
        if (!fs.statSync(filePath).isFile()) {
            return false;
        }
    }
    catch {
        return false;
    }
    try {
        return !nativeImage.createFromPath(filePath).isEmpty();
    }
    catch {
        return false;
    }
}
/**
 * Pick the first app-icon candidate that exists AND decodes; `undefined` when
 * none do (callers already treat a missing icon as optional — `if (icon)`).
 *
 * Pure over `(candidates, probe)` so the precedence ladder is unit-testable
 * without a running Electron app; the shipped probe injects the real decoder.
 */
export function resolveAppIcon(candidates, probe = decodingFileProbe) {
    for (const candidate of candidates) {
        if (probe(candidate)) {
            return candidate;
        }
    }
    return undefined;
}
/**
 * Build the platform-aware candidate ladder shared by every window factory.
 * Kept next to the resolver so precedence has one home; `appRoot` is injected
 * (packaged `APP_ROOT` vs dev tree) and `unpackedPathFor` maps into
 * `app.asar.unpacked` for builds that leave assets outside the archive.
 */
export function appIconCandidates(opts) {
    const { isWindows, appRoot, resourcesPath, unpackedPathFor } = opts;
    return [
        ...(isWindows ? [path.join(resourcesPath ?? '', 'icon.ico'), path.join(appRoot, 'assets', 'icon.ico')] : []),
        path.join(appRoot, 'public', 'apple-touch-icon.png'),
        path.join(appRoot, 'dist', 'apple-touch-icon.png'),
        path.join(unpackedPathFor(appRoot), 'dist', 'apple-touch-icon.png')
    ];
}
