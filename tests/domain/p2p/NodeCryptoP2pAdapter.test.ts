import { NodeCryptoP2pAdapter } from '../../../src/domain/p2p/infrastructure/crypto/NodeCryptoP2pAdapter.js';

describe('NodeCryptoP2pAdapter', () => {
  let cryptoAdapter: NodeCryptoP2pAdapter;

  beforeEach(() => {
    cryptoAdapter = new NodeCryptoP2pAdapter();
  });

  it('generates a valid P2P local identity with dual keys and derived peer ID', () => {
    const identity = cryptoAdapter.generateIdentity('test-node');

    expect(identity.label).toBe('test-node');
    expect(identity.peerId).toMatch(/^p2p_[a-f0-9]{24}$/);
    expect(identity.signingPublicKeyHex).toBeDefined();
    expect(identity.signingPrivateKeyHex).toBeDefined();
    expect(identity.exchangePublicKeyHex).toBeDefined();
    expect(identity.exchangePrivateKeyHex).toBeDefined();
  });

  it('derives identical shared secrets for two peers via X25519 ECDH', () => {
    const alice = cryptoAdapter.generateIdentity('alice');
    const bob = cryptoAdapter.generateIdentity('bob');

    const aliceShared = cryptoAdapter.deriveSharedSecret(
      alice.exchangePrivateKeyHex,
      bob.exchangePublicKeyHex,
    );

    const bobShared = cryptoAdapter.deriveSharedSecret(
      bob.exchangePrivateKeyHex,
      alice.exchangePublicKeyHex,
    );

    expect(aliceShared.length).toBe(32);
    expect(aliceShared.equals(bobShared)).toBe(true);
  });

  it('signs and verifies data with Ed25519, rejecting tampering', () => {
    const alice = cryptoAdapter.generateIdentity('alice');
    const data = JSON.stringify({ message: 'sovereign agent instruction', amount: 100 });

    const signature = cryptoAdapter.sign(data, alice.signingPrivateKeyHex);
    const valid = cryptoAdapter.verify(data, signature, alice.signingPublicKeyHex);
    expect(valid).toBe(true);

    const tampered = JSON.stringify({ message: 'sovereign agent instruction', amount: 99999 });
    const invalid = cryptoAdapter.verify(tampered, signature, alice.signingPublicKeyHex);
    expect(invalid).toBe(false);
  });

  it('encrypts and decrypts payloads via AES-256-GCM', () => {
    const alice = cryptoAdapter.generateIdentity('alice');
    const bob = cryptoAdapter.generateIdentity('bob');
    const sharedSecret = cryptoAdapter.deriveSharedSecret(
      alice.exchangePrivateKeyHex,
      bob.exchangePublicKeyHex,
    );

    const payload = JSON.stringify({ secretInsight: 'P2P sovereign mesh protocol' });
    const encrypted = cryptoAdapter.encrypt(payload, sharedSecret);

    expect(encrypted.ciphertextHex).toBeDefined();
    expect(encrypted.ivHex.length).toBe(24); // 12 bytes = 24 hex chars
    expect(encrypted.authTagHex.length).toBe(32); // 16 bytes = 32 hex chars

    const decrypted = cryptoAdapter.decrypt(encrypted, sharedSecret);
    expect(decrypted).toBe(payload);
  });

  it('seals and verifies unencrypted and encrypted envelopes', () => {
    const alice = cryptoAdapter.generateIdentity('alice');
    const bob = cryptoAdapter.generateIdentity('bob');
    const sharedSecret = cryptoAdapter.deriveSharedSecret(
      alice.exchangePrivateKeyHex,
      bob.exchangePublicKeyHex,
    );

    // Unencrypted envelope
    const rawEnvelope = {
      version: '2026-11-07.p2p-v1' as const,
      messageId: 'msg_001',
      senderPeerId: alice.peerId,
      recipientPeerId: bob.peerId,
      kind: 'heartbeat_ping' as const,
      timestamp: new Date().toISOString(),
      nonce: 'nonce_001',
      payload: { ping: true },
    };

    const sealed = cryptoAdapter.sealEnvelope(rawEnvelope, alice.signingPrivateKeyHex);
    expect(cryptoAdapter.verifyEnvelope(sealed, alice.signingPublicKeyHex)).toBe(true);

    // Encrypted envelope
    const encrypted = cryptoAdapter.encrypt(JSON.stringify({ secret: 'mesh' }), sharedSecret);
    const rawEncrypted = {
      version: '2026-11-07.p2p-v1' as const,
      messageId: 'msg_002',
      senderPeerId: alice.peerId,
      recipientPeerId: bob.peerId,
      timestamp: new Date().toISOString(),
      nonce: 'nonce_002',
      ivHex: encrypted.ivHex,
      authTagHex: encrypted.authTagHex,
      ciphertextHex: encrypted.ciphertextHex,
    };

    const sealedEncrypted = cryptoAdapter.sealEncryptedEnvelope(
      rawEncrypted,
      alice.signingPrivateKeyHex,
    );
    expect(cryptoAdapter.verifyEncryptedEnvelope(sealedEncrypted, alice.signingPublicKeyHex)).toBe(true);
  });
});
