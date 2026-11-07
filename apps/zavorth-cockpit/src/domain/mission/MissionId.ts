export type MissionId = string & { readonly __brand: unique symbol };

export function createMissionId(raw?: string): MissionId {
  if (raw && raw.trim().length > 0) {
    return raw.trim() as MissionId;
  }
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 9);
  return `msn_${timestamp}_${random}` as MissionId;
}
