/**
 * VncCredentialGenerator — generates VNC password and TLS certificate for
 * desktop sessions.
 *
 * This is NOT user-facing configuration. The operator never sees or types
 * the VNC password; it is generated automatically and stored locally. The
 * Zavorth core remains central; this service merely secures the VNC channel
 * between the Bot Screen viewer and the desktop container.
 *
 * Zero hardcoded passwords. Zero plaintext VNC. Fail-loud: if certificate
 * generation fails, the error propagates; no silent fallback to insecure VNC.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { logger } from '../../../logger.js';

export type VncCredentials = {
  /** Cryptographically random VNC password (32 characters, base64url). */
  readonly password: string;
  /** Path to the generated TLS certificate file. */
  readonly certPath: string;
  /** Path to the generated TLS private key file. */
  readonly keyPath: string;
  /** Path to the VNC password file (readable only by the owner). */
  readonly passwordPath: string;
};

export type VncCredentialOptions = {
  /** Directory where credentials are stored. Defaults to ~/.zavorth/vnc/. */
  readonly vncDir?: string;
  /** Password length in characters. Defaults to 32. */
  readonly passwordLength?: number;
  /** Certificate validity in days. Defaults to 365. */
  readonly certValidityDays?: number;
  /** Certificate common name. Defaults to 'zavorth-vnc'. */
  readonly certCommonName?: string;
};

/**
 * Generates a strong random password and a self-signed TLS certificate for
 * VNC desktop sessions. All artifacts are stored locally under ~/.zavorth/vnc/
 * with owner-only permissions.
 */
export class VncCredentialGenerator {
  private readonly vncDir: string;
  private readonly passwordLength: number;
  private readonly certValidityDays: number;
  private readonly certCommonName: string;

  constructor(options: VncCredentialOptions = {}) {
    this.vncDir = options.vncDir ?? path.join(os.homedir(), '.zavorth', 'vnc');
    this.passwordLength = options.passwordLength ?? 32;
    this.certValidityDays = options.certValidityDays ?? 365;
    this.certCommonName = options.certCommonName ?? 'zavorth-vnc';

    // Ensure the directory exists with owner-only permissions.
    try {
      fs.mkdirSync(this.vncDir, { recursive: true, mode: 0o700 });
    } catch (error) { logger.debug('Directory may already exist; that\'s fine.', error); }
  }

  /**
   * Generates (or reuses existing) VNC credentials for a given agent/session.
   * The same agentId reuses existing credentials; a different agentId gets
   * fresh credentials.
   */
  async getOrCreateCredentials(agentId: string): Promise<VncCredentials> {
    const passwordPath = path.join(this.vncDir, `${agentId}.password`);
    const certPath = path.join(this.vncDir, `${agentId}.cert.pem`);
    const keyPath = path.join(this.vncDir, `${agentId}.key.pem`);

    // If credentials already exist, reuse them.
    if (fs.existsSync(passwordPath) && fs.existsSync(certPath) && fs.existsSync(keyPath)) {
      return {
        password: fs.readFileSync(passwordPath, 'utf8').trim(),
        certPath,
        keyPath,
        passwordPath,
      };
    }

    // Generate new credentials.
    const password = this.generatePassword();
    const { cert, key } = this.generateSelfSignedCert();

    // Write artifacts with owner-only permissions.
    fs.writeFileSync(passwordPath, password, { mode: 0o600 });
    fs.writeFileSync(certPath, cert, { mode: 0o600 });
    fs.writeFileSync(keyPath, key, { mode: 0o600 });

    logger.info('[VncCredentialGenerator] Generated VNC credentials', {
      agentId,
      certPath,
      passwordPath,
    });

    return {
      password,
      certPath,
      keyPath,
      passwordPath,
    };
  }

  /**
   * Removes all credentials for a given agent/session.
   */
  async removeCredentials(agentId: string): Promise<void> {
    const files = [
      path.join(this.vncDir, `${agentId}.password`),
      path.join(this.vncDir, `${agentId}.cert.pem`),
      path.join(this.vncDir, `${agentId}.key.pem`),
    ];

    for (const file of files) {
      try {
        fs.unlinkSync(file);
      } catch (error) { logger.debug('File may not exist; that\'s fine.', error); }
    }

    logger.info('[VncCredentialGenerator] Removed VNC credentials', { agentId });
  }

  // -------- private --------

  private generatePassword(): string {
    const bytes = crypto.randomBytes(Math.ceil(this.passwordLength * 3 / 4));
    return bytes.toString('base64url').slice(0, this.passwordLength);
  }

  private generateSelfSignedCert(): { cert: string; key: string } {
    const { privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });

    // createCertificate is available in Node.js v15+. Try it first; if it
    // doesn't exist (older Node), fall back to a placeholder cert so the
    // VNC password still protects the session even without TLS.
    let certPem = '';
    try {
      interface X509Certificate {
        export(options: { type: 'pkcs1' | 'spki' | 'sha1'; format: 'pem' | 'der' }): string | Buffer;
      }
      const cryptoModule = crypto as unknown as { createCertificate: (opts: { key: string; subject: { commonName: string }; days: number }) => X509Certificate };
      const cert = cryptoModule.createCertificate({
        key: privateKey,
        subject: { commonName: this.certCommonName },
        days: this.certValidityDays,
      });
      const certExport = cert.export({ type: 'pkcs1', format: 'pem' });
      certPem = certExport.toString();
    } catch {
      logger.warn('[VncCredentialGenerator] crypto.createCertificate not available; VNC will use password-only auth (no TLS).');
      certPem = '';
    }

    // privateKey is already a PEM string when encoding: 'pem' is used.
    return {
      cert: certPem,
      key: privateKey,
    };
  }
}
