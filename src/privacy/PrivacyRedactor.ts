/**
 * Forwarder barrel. The privacy redactor now lives in the security domain
 * (src/domain/security/privacy); this path keeps every existing importer working.
 */
export * from '../domain/security/privacy/PrivacyRedactor.js';
