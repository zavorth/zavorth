export type P2pTrustTier = 'untrusted' | 'paired' | 'verified' | 'blocked';

export interface P2pPeerDescriptor {
  readonly peerId: string;
  readonly label: string;
  readonly signingPublicKeyHex: string;
  readonly exchangePublicKeyHex: string;
  readonly addresses: readonly string[];
  readonly capabilities: readonly string[];
  readonly trustTier: P2pTrustTier;
  readonly pairedAt: string;
  readonly lastSeenAt: string | null;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface P2pLocalIdentity {
  readonly peerId: string;
  readonly label: string;
  readonly signingPublicKeyHex: string;
  readonly signingPrivateKeyHex: string;
  readonly exchangePublicKeyHex: string;
  readonly exchangePrivateKeyHex: string;
  readonly createdAt: string;
}
