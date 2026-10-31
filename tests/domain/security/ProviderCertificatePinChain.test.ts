import {
  ProviderCertificatePinRegistry,
  type PeerCertificateLike,
} from '../../../src/domain/security/ProviderCertificatePinRegistry.js';

describe('ProviderCertificatePinRegistry certificate chain', () => {
  it('accepts a pin registered for the issuer of the presented leaf', () => {
    const registry = new ProviderCertificatePinRegistry();
    const issuer: PeerCertificateLike = { pubkey: Buffer.from('trusted-intermediate-public-key') };
    const leaf: PeerCertificateLike = {
      pubkey: Buffer.from('rotating-leaf-public-key'),
      issuerCertificate: issuer,
    };

    const issuerPin = registry.computeSpkiFingerprint(issuer);
    expect(issuerPin).not.toBeNull();
    registry.registerPin('generativelanguage.googleapis.com', issuerPin!.base64);

    expect(registry.verifyServerIdentity('generativelanguage.googleapis.com', leaf)).toBeUndefined();
  });

  it('still fails closed when neither the leaf nor any issuer matches', () => {
    const registry = new ProviderCertificatePinRegistry();
    const leaf: PeerCertificateLike = {
      pubkey: Buffer.from('rogue-leaf-public-key'),
      issuerCertificate: { pubkey: Buffer.from('rogue-intermediate-public-key') },
    };

    const error = registry.verifyServerIdentity('api.openai.com', leaf);

    expect(error).toBeDefined();
    expect(error?.message).toContain('[TLS Pinning Violation]');
  });
});
