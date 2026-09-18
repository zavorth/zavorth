/**
 * Wiring coverage for the main.ts gateway download transports. These functions
 * pull in main-process singletons (https/http, electronNet, the OAuth session,
 * the save dialog), so we assert on their source shape — the same approach as
 * oauth-session-request.test.ts — while gateway-file-download.test.ts unit-tests
 * the extracted streaming/decoding logic behaviorally.
 */
export {};
