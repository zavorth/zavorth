import fs from 'node:fs';
import path from 'node:path';

/**
 * Structured provenance reader.
 *
 * SECURITY INVARIANT:
 * Detection of signature files or declared integrity is strictly static artifact discovery.
 * It DOES NOT constitute cryptographic proof or validation. Real cryptographic verification
 * is exclusively performed by SignatureVerifierPort implementations.
 */
export type PackageProvenance = {
  readonly publisher: string | null;
  readonly name: string | null;
  readonly version: string | null;
  readonly hasSignatureArtifacts: boolean;
  readonly hasSignatureFile: boolean; // Backwards compatible alias
  readonly signatureFile: string | null;
  readonly declaredChecksum: string | null;
};

const SIGNATURE_FILE_CANDIDATES = [
  'SIGNATURE',
  'plugin.sig',
  'signature.json',
  '.zavorth-signature.json',
] as const;

export class PackageProvenanceReader {
  public static readProvenance(packageDir: string): PackageProvenance {
    const signatureInfo = this.detectSignatureArtifacts(packageDir);
    const fromPackageJson = this.readFromPackageJson(packageDir, signatureInfo);
    if (fromPackageJson.publisher) return fromPackageJson;

    const fromPluginJson = this.readFromPluginJson(packageDir, signatureInfo);
    if (fromPluginJson.publisher) return fromPluginJson;

    const fromSkillMd = this.readFromSkillMd(packageDir, signatureInfo);
    if (fromSkillMd.publisher) return fromSkillMd;

    return {
      publisher: null,
      name: null,
      version: null,
      ...signatureInfo,
    };
  }

  private static detectSignatureArtifacts(dir: string): {
    hasSignatureArtifacts: boolean;
    hasSignatureFile: boolean;
    signatureFile: string | null;
    declaredChecksum: string | null;
  } {
    for (const filename of SIGNATURE_FILE_CANDIDATES) {
      const filePath = path.join(dir, filename);
      if (fs.existsSync(filePath)) {
        return {
          hasSignatureArtifacts: true,
          hasSignatureFile: true,
          signatureFile: filename,
          declaredChecksum: this.readChecksumFromSidecar(filePath),
        };
      }
    }
    return {
      hasSignatureArtifacts: false,
      hasSignatureFile: false,
      signatureFile: null,
      declaredChecksum: null,
    };
  }

  private static readChecksumFromSidecar(filePath: string): string | null {
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      const shaMatch = content.match(/sha256=([a-f0-9]{64})/i);
      return shaMatch ? shaMatch[1].toLowerCase() : null;
    } catch {
      return null;
    }
  }

  private static readFromPackageJson(
    dir: string,
    sigInfo: { hasSignatureArtifacts: boolean; hasSignatureFile: boolean; signatureFile: string | null; declaredChecksum: string | null }
  ): PackageProvenance {
    const pkgPath = path.join(dir, 'package.json');
    if (!fs.existsSync(pkgPath)) {
      return { publisher: null, name: null, version: null, ...sigInfo };
    }

    try {
      const content = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      const publisher = content.publisher || (typeof content.author === 'string' ? content.author : content.author?.name);
      const integrity = content.integrity?.checksum || content.checksum || sigInfo.declaredChecksum;
      const hasArtifact = sigInfo.hasSignatureArtifacts || Boolean(content.integrity || content.signatures);

      return {
        publisher: publisher ? String(publisher).trim() : null,
        name: content.name ? String(content.name).trim() : null,
        version: content.version ? String(content.version).trim() : null,
        hasSignatureArtifacts: hasArtifact,
        hasSignatureFile: hasArtifact,
        signatureFile: sigInfo.signatureFile || (content.signatures ? 'package.json#signatures' : null),
        declaredChecksum: integrity ? String(integrity).trim() : null,
      };
    } catch {
      return { publisher: null, name: null, version: null, ...sigInfo };
    }
  }

  private static readFromPluginJson(
    dir: string,
    sigInfo: { hasSignatureArtifacts: boolean; hasSignatureFile: boolean; signatureFile: string | null; declaredChecksum: string | null }
  ): PackageProvenance {
    const pluginPath = path.join(dir, 'plugin.json');
    if (!fs.existsSync(pluginPath)) {
      return { publisher: null, name: null, version: null, ...sigInfo };
    }

    try {
      const content = JSON.parse(fs.readFileSync(pluginPath, 'utf8'));
      const publisher = content.publisher || content.author;
      const integrity = content.integrity?.checksum || content.checksum || sigInfo.declaredChecksum;
      const hasArtifact = sigInfo.hasSignatureArtifacts || Boolean(content.integrity || content.signature);

      return {
        publisher: publisher ? String(publisher).trim() : null,
        name: content.name || content.id ? String(content.name || content.id).trim() : null,
        version: content.version ? String(content.version).trim() : null,
        hasSignatureArtifacts: hasArtifact,
        hasSignatureFile: hasArtifact,
        signatureFile: sigInfo.signatureFile || (content.signature ? 'plugin.json#signature' : null),
        declaredChecksum: integrity ? String(integrity).trim() : null,
      };
    } catch {
      return { publisher: null, name: null, version: null, ...sigInfo };
    }
  }

  private static readFromSkillMd(
    dir: string,
    sigInfo: { hasSignatureArtifacts: boolean; hasSignatureFile: boolean; signatureFile: string | null; declaredChecksum: string | null }
  ): PackageProvenance {
    const skillPath = path.join(dir, 'SKILL.md');
    if (!fs.existsSync(skillPath)) {
      return { publisher: null, name: null, version: null, ...sigInfo };
    }

    try {
      const text = fs.readFileSync(skillPath, 'utf8');
      const frontmatterMatch = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      if (!frontmatterMatch) {
        return { publisher: null, name: null, version: null, ...sigInfo };
      }

      const lines = frontmatterMatch[1].split(/\r?\n/);
      let publisher: string | null = null;
      let name: string | null = null;

      for (const line of lines) {
        const colonIdx = line.indexOf(':');
        if (colonIdx === -1) continue;
        const key = line.slice(0, colonIdx).trim().toLowerCase();
        const val = line.slice(colonIdx + 1).trim();

        if (key === 'publisher' || key === 'author') publisher = val;
        if (key === 'name') name = val;
      }

      return {
        publisher,
        name,
        version: null,
        ...sigInfo,
      };
    } catch {
      return { publisher: null, name: null, version: null, ...sigInfo };
    }
  }
}
