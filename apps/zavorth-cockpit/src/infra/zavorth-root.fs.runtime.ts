// Zavorth root resolution imports fs through this facade so tests can replace
// filesystem behavior without mocking node:fs globally.
export { default as zavorthRootFsSync } from "node:fs"; // Sanctioned domain alias.
export { default as zavorthRootFs } from "node:fs/promises"; // Sanctioned domain alias.
