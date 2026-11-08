export type ZavorthStateLeaseIdentity = { scope: string; key: string; owner: string };
export type ZavorthStateLeaseAcquisition =
  | { kind: "acquired"; expiresAt: number }
  | { kind: "held"; holder: { owner: string; epoch: number; expiresAt: number | null } };
