export function getProviderCockpitMetadata(metadata: unknown) {
  const record = metadata && typeof metadata === 'object' ? metadata as Record<string, unknown> : {};
  return {
    providerCockpit: record.providerCockpit,
  };
}
