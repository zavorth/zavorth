const ZAVORTH_NATIVE_PLUGIN_PACKAGES = new Set([
  "@zavorth/acpx",
  "@zavorth/cloudflare",
  "@zavorth/diffs",
  "@zavorth/feishu",
]);

/**
 * @param {string} packageName
 * @returns {"" | "code-plugin"}
 */
export function resolveZavorthZavorthHubPackageFamily(packageName) {
  return ZAVORTH_NATIVE_PLUGIN_PACKAGES.has(packageName) ? "code-plugin" : "";
}
