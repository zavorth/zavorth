import type {
  SignatureVerificationOptions,
  SignatureVerificationResult,
  SignatureVerifierPort,
} from '../../../../contracts/capability/source/SourceTransportContract.js';
import { PluginSignatureService } from '../../application/PluginSignatureService.js';

export class PluginSignatureVerifierAdapter implements SignatureVerifierPort {
  public readonly id = 'plugin-signature-verifier';
  private readonly signatureService: PluginSignatureService;

  constructor(signatureService?: PluginSignatureService) {
    this.signatureService = signatureService || new PluginSignatureService();
  }

  public async verify(
    packageDir: string,
    options: SignatureVerificationOptions = {}
  ): Promise<SignatureVerificationResult> {
    const result = this.signatureService.verifyPackage(packageDir, {
      requireSignature: options.requireSignature,
      publicKeyPem: options.publicKeyPem,
      hmacSecret: options.hmacSecret,
    });

    let mappedStatus: 'verified' | 'unsigned' | 'mismatch' | 'invalid_key' | 'error' = 'unsigned';
    if (result.ok) {
      mappedStatus = 'verified';
    } else if (result.status === 'checksum_mismatch' || result.status === 'ed25519_mismatch') {
      mappedStatus = 'mismatch';
    } else if (result.status === 'ed25519_invalid') {
      mappedStatus = 'invalid_key';
    } else if (result.status === 'signature_required' || result.status === 'unsigned') {
      mappedStatus = 'unsigned';
    } else {
      mappedStatus = 'error';
    }

    return {
      ok: result.ok,
      status: mappedStatus,
      checksum: result.packageChecksum,
      findings: result.findings,
    };
  }
}
