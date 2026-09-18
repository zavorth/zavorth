/**
 * native-token-store.ts
 *
 * The encrypted-at-rest persistence seam for RFC 8252 native OAuth tokens:
 * NativeTokenSet → JSON → safeStorage blob → store file, and back again on the
 * next launch.
 *
 * Kept standalone (no `import 'electron'`) so the whole restart path unit-tests
 * with the `electron` vitest project — the same pattern as native-oauth.ts.
 * main.ts owns the electron-coupled halves and injects them: the safeStorage
 * encrypt/decrypt pair and the userData store-file read/write.
 *
 * The parser direction is the load-bearing detail. What lands on disk is the
 * *normalized* camelCase NativeTokenSet, so the reload boundary is
 * parseStoredTokenSet(). Gateway `/auth/native/token` responses are snake_case
 * and stay with parseTokenResponse(); crossing the two made the decrypted set
 * throw on every launch, which surfaced as "signed out after restart" (#73271).
 */
import { type NativeTokenSet } from './native-oauth';
/** One encrypted blob as written per gateway base URL. */
export interface StoredTokenSecret {
    encoding?: string;
    value?: string;
}
/**
 * The narrow set of side effects main.ts owns. Everything here is injected so
 * the store/load round trip can be exercised without an Electron runtime, and
 * so production keeps using safeStorage unchanged.
 */
export interface NativeTokenStoreIo {
    /**
     * Encrypt one plaintext blob. main.ts passes the strict safeStorage helper,
     * which THROWS when the OS keychain is unavailable — that must stay loud.
     * A `null` return is treated as the same authoritative failure: the caller
     * throws rather than persisting an empty entry over good tokens.
     */
    encrypt: (plaintext: string) => StoredTokenSecret | null;
    /** Decrypt a stored payload; returns '' when it cannot be read. */
    decrypt: (secret: any) => string;
    /** Raw store-file text. Throws when the file is absent — treated as empty. */
    readStoreText: () => string;
    /** Persist the store-file text (main.ts writes mode 0600 under userData). */
    writeStoreText: (text: string) => void;
    rememberLog?: (message: string) => void;
}
/**
 * Write (or, with `tokens === null`, drop) one gateway's token set, merging
 * into whatever other gateways are already stored.
 */
export declare function persistNativeTokenSet(baseUrl: string, tokens: NativeTokenSet | null, io: NativeTokenStoreIo): void;
/**
 * Reconstruct a gateway's token set from the stored encrypted payload. Returns
 * null when nothing is stored, when the blob cannot be decrypted, or when it
 * does not parse — never a partially-populated set.
 */
export declare function loadNativeTokenSet(baseUrl: string, io: NativeTokenStoreIo): NativeTokenSet | null;
