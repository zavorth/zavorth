import * as crypto from 'node:crypto';
import type {
  IP2pCryptoProvider,
  P2pEncryptedResult,
} from '../../domain/IP2pCryptoProvider.js';
import type {
  P2pEncryptedEnvelope,
  P2pEnvelope,
} from '../../domain/P2pEnvelope.js';
import type { P2pLocalIdentity } from '../../domain/P2pPeer.js';

export class NodeCryptoP2pAdapter implements IP2pCryptoProvider {
  public generateIdentity(label: string = 'zavorth-peer'): P2pLocalIdentity {
    const signingPair = crypto.generateKeyPairSync('ed25519');
    const exchangePair = crypto.generateKeyPairSync('x25519');

    const signingPublicKeyHex = signingPair.publicKey
      .export({ type: 'spki', format: 'der' })
      .toString('hex');
    const signingPrivateKeyHex = signingPair.privateKey
      .export({ type: 'pkcs8', format: 'der' })
      .toString('hex');

    const exchangePublicKeyHex = exchangePair.publicKey
      .export({ type: 'spki', format: 'der' })
      .toString('hex');
    const exchangePrivateKeyHex = exchangePair.privateKey
      .export({ type: 'pkcs8', format: 'der' })
      .toString('hex');

    const peerId = this.derivePeerId(signingPublicKeyHex);

    return {
      peerId,
      label,
      signingPublicKeyHex,
      signingPrivateKeyHex,
      exchangePublicKeyHex,
      exchangePrivateKeyHex,
      createdAt: new Date().toISOString(),
    };
  }

  public derivePeerId(signingPublicKeyHex: string): string {
    const hash = crypto
      .createHash('sha256')
      .update(Buffer.from(signingPublicKeyHex, 'hex'))
      .digest('hex');
    return `p2p_${hash.slice(0, 24)}`;
  }

  public deriveSharedSecret(
    localExchangePrivateKeyHex: string,
    remoteExchangePublicKeyHex: string,
  ): Buffer {
    const localPrivKey = crypto.createPrivateKey({
      key: Buffer.from(localExchangePrivateKeyHex, 'hex'),
      format: 'der',
      type: 'pkcs8',
    });
    const remotePubKey = crypto.createPublicKey({
      key: Buffer.from(remoteExchangePublicKeyHex, 'hex'),
      format: 'der',
      type: 'spki',
    });

    const rawSecret = crypto.diffieHellman({
      publicKey: remotePubKey,
      privateKey: localPrivKey,
    });

    return crypto.createHash('sha256').update(rawSecret).digest();
  }

  public sign(data: string | Buffer, signingPrivateKeyHex: string): string {
    const privateKey = crypto.createPrivateKey({
      key: Buffer.from(signingPrivateKeyHex, 'hex'),
      format: 'der',
      type: 'pkcs8',
    });
    const buffer = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
    const signature = crypto.sign(null, buffer, privateKey);
    return signature.toString('hex');
  }

  public verify(
    data: string | Buffer,
    signatureHex: string,
    signingPublicKeyHex: string,
  ): boolean {
    try {
      const publicKey = crypto.createPublicKey({
        key: Buffer.from(signingPublicKeyHex, 'hex'),
        format: 'der',
        type: 'spki',
      });
      const buffer = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
      const signature = Buffer.from(signatureHex, 'hex');
      return crypto.verify(null, buffer, publicKey, signature);
    } catch {
      return false;
    }
  }

  public encrypt(payloadJson: string, sharedSecret: Buffer): P2pEncryptedResult {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', sharedSecret, iv);
    const ciphertext = Buffer.concat([
      cipher.update(Buffer.from(payloadJson, 'utf8')),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();

    return {
      ciphertextHex: ciphertext.toString('hex'),
      ivHex: iv.toString('hex'),
      authTagHex: authTag.toString('hex'),
    };
  }

  public decrypt(encrypted: P2pEncryptedResult, sharedSecret: Buffer): string {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      sharedSecret,
      Buffer.from(encrypted.ivHex, 'hex'),
    );
    decipher.setAuthTag(Buffer.from(encrypted.authTagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encrypted.ciphertextHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  public sealEnvelope<TPayload>(
    envelopeWithoutSig: Omit<P2pEnvelope<TPayload>, 'signatureHex'>,
    signingPrivateKeyHex: string,
  ): P2pEnvelope<TPayload> {
    const serialized = this.serializeCanonicalEnvelope(envelopeWithoutSig);
    const signatureHex = this.sign(serialized, signingPrivateKeyHex);
    return {
      ...envelopeWithoutSig,
      signatureHex,
    };
  }

  public verifyEnvelope<TPayload>(
    envelope: P2pEnvelope<TPayload>,
    signingPublicKeyHex: string,
  ): boolean {
    const { signatureHex, ...rest } = envelope;
    const serialized = this.serializeCanonicalEnvelope(rest);
    return this.verify(serialized, signatureHex, signingPublicKeyHex);
  }

  public sealEncryptedEnvelope(
    encryptedWithoutSig: Omit<P2pEncryptedEnvelope, 'signatureHex'>,
    signingPrivateKeyHex: string,
  ): P2pEncryptedEnvelope {
    const serialized = this.serializeCanonicalEncryptedEnvelope(encryptedWithoutSig);
    const signatureHex = this.sign(serialized, signingPrivateKeyHex);
    return {
      ...encryptedWithoutSig,
      signatureHex,
    };
  }

  public verifyEncryptedEnvelope(
    envelope: P2pEncryptedEnvelope,
    signingPublicKeyHex: string,
  ): boolean {
    const { signatureHex, ...rest } = envelope;
    const serialized = this.serializeCanonicalEncryptedEnvelope(rest);
    return this.verify(serialized, signatureHex, signingPublicKeyHex);
  }

  private serializeCanonicalEnvelope(value: unknown): string {
    return JSON.stringify(value, Object.keys(value as Record<string, unknown>).sort());
  }

  private serializeCanonicalEncryptedEnvelope(value: unknown): string {
    return JSON.stringify(value, Object.keys(value as Record<string, unknown>).sort());
  }
}
