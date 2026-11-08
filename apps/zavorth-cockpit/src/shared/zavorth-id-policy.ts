/** Canonical opt-in for Zavorth ID runtime and presentation boundaries. */
export function isZavorthIdEnabled(config: { enabled?: boolean } | undefined): boolean {
  return config?.enabled === true;
}

/** Feature-owned plugin surfaces are absent until their owning feature is enabled. */
export function isZavorthIdPluginVisible(
  pluginId: string,
  config: { gateway?: { zavorthId?: { enabled?: boolean } } } | null | undefined,
): boolean {
  return pluginId !== "zavorth-id-access" || isZavorthIdEnabled(config?.gateway?.zavorthId);
}

/** A list filter that drops feature-owned plugins while their feature is off. */
export function idFeatureVisible(
  config: Parameters<typeof isZavorthIdPluginVisible>[1],
): (plugin: { id: string }) => boolean {
  return (plugin) => isZavorthIdPluginVisible(plugin.id, config);
}
