import type { P2pEncryptedEnvelope, P2pEnvelope } from './P2pEnvelope.js';
import type { P2pLocalIdentity } from './P2pPeer.js';

export interface P2pEncryptedResult {
  readonly ciphertextHex: string;
  readonly ivHex: string;
  readonly authTagHex: string;
}

export interface IP2pCryptoProvider {
  generateIdentity(label?: string): P2pLocalIdentity;
  derivePeerId(signingPublicKeyHex: string): string;
  deriveSharedSecret(localExchangePrivateKeyHex: string, remoteExchangePublicKeyHex: string): Buffer;
  sign(data: string | Buffer, signingPrivateKeyHex: string): string;
  verify(data: string | Buffer, signatureHex: string, signingPublicKeyHex: string): boolean;
  encrypt(payloadJson: string, sharedSecret: Buffer): P2pEncryptedResult;
  decrypt(encrypted: P2pEncryptedResult, sharedSecret: Buffer): string;
  sealEnvelope<TPayload>(
    envelopeWithoutSig: Omit<P2pEnvelope<TPayload>, 'signatureHex'>,
    signingPrivateKeyHex: string,
  ): P2pEnvelope<TPayload>;
  verifyEnvelope<TPayload>(envelope: P2pEnvelope<TPayload>, signingPublicKeyHex: string): boolean;
  sealEncryptedEnvelope(
    encryptedWithoutSig: Omit<P2pEncryptedEnvelope, 'signatureHex'>,
    signingPrivateKeyHex: string,
  ): P2pEncryptedEnvelope;
  verifyEncryptedEnvelope(envelope: P2pEncryptedEnvelope, signingPublicKeyHex: string): boolean;
}
