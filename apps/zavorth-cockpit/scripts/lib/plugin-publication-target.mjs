/** The source manifest owns publication eligibility, including bundled-only deferral. */
export function isPluginPublicationEnabled(packageJson, target) {
  return (
    packageJson.zavorth?.build?.bundledDist !== true &&
    (target === "npm"
      ? packageJson.zavorth?.release?.publishToNpm === true
      : packageJson.zavorth?.release?.publishToZavorthHub === true)
  );
}
