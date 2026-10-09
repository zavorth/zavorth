/**
 * Compatibility barrel. The trust-plane sanitization vocabulary moved to
 * `src/contracts/security/` so every bounded context can share it without
 * importing a concrete runtime root. This re-export keeps every existing
 * consumer working.
 */
export * from '../../../contracts/security/TrustPlaneTextContract.js';
