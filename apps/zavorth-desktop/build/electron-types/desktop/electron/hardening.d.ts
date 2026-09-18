import fs from 'node:fs';
import { clampDataUrlReadMaxMb, DATA_URL_READ_DEFAULT_MAX_MB, DATA_URL_READ_MAX_MAX_MB, DATA_URL_READ_MIN_MAX_MB } from '../../shared/src/data-url-read-max';
declare const DEFAULT_FETCH_TIMEOUT_MS = 30000;
declare const ATTACHMENT_UPLOAD_DEFAULT_MAX_BYTES: number;
declare const TEXT_PREVIEW_SOURCE_MAX_BYTES: number;
declare function dataUrlReadMaxBytesFromMb(maxMb: any): number;
declare const SECRET_FILE_MODE = 384;
declare const SAFE_STORAGE_ENCODING = "safeStorage";
interface SecretFileFs {
    chmodSync: typeof fs.chmodSync;
    lstatSync: typeof fs.lstatSync;
    renameSync: typeof fs.renameSync;
    rmSync: typeof fs.rmSync;
    writeFileSync: typeof fs.writeFileSync;
}
interface SecretFileOptions {
    encoding?: BufferEncoding;
    fs?: SecretFileFs;
    platform?: string;
}
/**
 * Tighten an existing credential file to owner-only (0600), returning whether
 * the file now has that mode.
 *
 * Exists because `fs.writeFileSync(path, data, { mode })` only applies `mode`
 * when it CREATES the file — rewriting an existing path silently keeps the old
 * bits. So a file already on disk at 0644 (every connection.json written
 * before this change, since that write passed no mode at all) needs an explicit
 * chmod; a fresh `mode:` alone would never tighten it.
 *
 * Guards match `readInstallationId` in desktop-installation.ts, which does the
 * same job for the sibling userData credential file: only ever chmod a regular
 * file we own, never a symlink and never another user's file. Without them a
 * symlink planted at the path would send the chmod to whatever it resolves to.
 *
 * POSIX only. Windows has no meaningful chmod (Node maps it to the read-only
 * bit), and userData there is already ACL'd to the user profile, so we report
 * success without touching the file rather than flipping it read-only and
 * breaking the next write.
 *
 * Never throws: a chmod can legitimately fail (read-only mount, file owned by
 * another user), and failing to tighten a file is not a reason to lose the
 * user's configured gateway.
 */
declare function tightenSecretFileMode(filePath: any, options?: SecretFileOptions): boolean;
/**
 * Atomically write a credential file, owner-only wherever the OS expresses
 * permissions as mode bits.
 *
 * On POSIX the file is owner-only from the moment it exists. On Windows this
 * only gets the atomic rename: `tightenSecretFileMode` no-ops there (Node maps
 * chmod to the read-only bit), so the file inherits the userData directory's
 * ACL rather than an explicit owner-only one. Tightening Windows ACLs is being
 * handled once, for the Python `_secure_file`, in PR #77527 — the desktop
 * should follow that rather than start a second ACL story here.
 *
 * The temp-then-rename dance is what makes the mode subtle: `renameSync` keeps
 * the TEMP file's permissions, so writing the temp at the default umask (0644)
 * hands those bits to the target — and a crashed earlier write can leave a
 * stale temp file whose existing loose bits `mode:` will not correct. Hence the
 * unlink of any stale temp (which also drops a planted symlink, so the write
 * cannot be redirected), the create-time `mode`, and the chmod before the
 * rename.
 */
declare function writeSecretFileAtomic(targetPath: any, data: any, options?: SecretFileOptions): void;
declare function resolveTimeoutMs(timeoutMs: any, fallbackMs?: number): number;
declare function encryptDesktopSecret(value: any, safeStorageApi: any, options?: {
    allowPlainText?: boolean;
}): {
    encoding: string;
    value: any;
};
declare function enableBasicPasswordStoreEncryption({ platform, passwordStoreSwitch, safeStorageApi }?: any): boolean;
declare function resolvePersistedRemoteToken({ incomingToken, persistToken, existingToken, allowPlainText, encryptSecret }?: any): any;
declare function sensitiveFileBlockReason(filePath: any): string;
declare function rejectUnsafePathSyntax(filePath: any, purpose?: string): string;
declare function resolveRequestedPathForIpc(filePath: any, options?: {
    purpose?: string;
    baseDir?: fs.PathOrFileDescriptor;
}): string;
declare function resolveDirectoryForIpc(dirPath: any, options?: {
    purpose?: string;
    baseDir?: fs.PathOrFileDescriptor;
    fs?: {
        promises: {
            stat: typeof fs.promises.stat;
        };
    };
}): Promise<{
    realPath: any;
    resolvedPath: string;
    stat: fs.Stats;
}>;
declare function resolveReadableFileForIpc(filePath: any, options?: {
    purpose?: string;
    baseDir?: fs.PathOrFileDescriptor;
    fs?: typeof fs;
    blockSensitive?: boolean;
    maxBytes?: number;
}): Promise<{
    realPath: any;
    resolvedPath: string;
    stat: fs.Stats;
}>;
declare function readFileDataUrlForIpc(filePath: any, options: {
    purpose?: string;
    baseDir?: fs.PathOrFileDescriptor;
    fs?: typeof fs;
    blockSensitive?: boolean;
    maxBytes?: number;
    mimeType: string;
}): Promise<string>;
export { ATTACHMENT_UPLOAD_DEFAULT_MAX_BYTES, clampDataUrlReadMaxMb, DATA_URL_READ_DEFAULT_MAX_MB, DATA_URL_READ_MAX_MAX_MB, DATA_URL_READ_MIN_MAX_MB, dataUrlReadMaxBytesFromMb, DEFAULT_FETCH_TIMEOUT_MS, enableBasicPasswordStoreEncryption, encryptDesktopSecret, readFileDataUrlForIpc, rejectUnsafePathSyntax, resolveDirectoryForIpc, resolvePersistedRemoteToken, resolveReadableFileForIpc, resolveRequestedPathForIpc, resolveTimeoutMs, SAFE_STORAGE_ENCODING, SECRET_FILE_MODE, sensitiveFileBlockReason, TEXT_PREVIEW_SOURCE_MAX_BYTES, tightenSecretFileMode, writeSecretFileAtomic };
