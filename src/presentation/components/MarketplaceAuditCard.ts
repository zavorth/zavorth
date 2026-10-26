import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  scanSkillForSecurity,
  verifySkillPackageSignature,
  type SecurityScanResult,
  type SkillSignatureVerifyResult,
} from '../../domain/ecosystem/skills/marketplace/SkillMarketplaceSecurity.js';
import type { SurfaceBlock } from '../../domain/surface/application/surface-response/SurfaceResponseContract.js';

export type AuthorTrustGroup = 'verified' | 'community' | 'untrusted';

export interface MarketplaceAuditCardData {
  skillId: string;
  version: string;
  author: string;
  authorGroup: AuthorTrustGroup;
  contentSha256: string;
  securityScan: SecurityScanResult;
  signatureVerification: SkillSignatureVerifyResult;
  installAllowed: boolean;
  requiresForceGate: boolean;
  forceFlagProvided: boolean;
}

export function computeDirectorySha256(dir: string): string {
  const hash = crypto.createHash('sha256');
  if (!fs.existsSync(dir)) {
    return '0'.repeat(64);
  }
  const files: string[] = [];
  function walk(current: string): void {
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        files.push(full);
      }
    }
  }
  walk(dir);
  files.sort();
  for (const file of files) {
    const rel = path.relative(dir, file).replace(/\\/g, '/');
    hash.update(rel);
    hash.update(fs.readFileSync(file));
  }
  return hash.digest('hex');
}

export function buildMarketplaceAuditCard(input: {
  skillDir: string;
  skillId: string;
  version: string;
  author?: string;
  authorGroup?: AuthorTrustGroup;
  force?: boolean;
}): {
  data: MarketplaceAuditCardData;
  surfaceBlock: SurfaceBlock;
  renderTerminalLines(): string[];
} {
  const skillDir = input.skillDir;
  const skillId = input.skillId;
  const version = input.version;
  const author = input.author || 'Anonymous';
  const authorGroup = input.authorGroup || 'community';
  const force = Boolean(input.force);

  const securityScan = scanSkillForSecurity(skillDir);
  const signatureVerification = verifySkillPackageSignature(skillDir);
  const contentSha256 = computeDirectorySha256(skillDir);

  const isBlocked = securityScan.riskLevel === 'blocked';
  const requiresForceGate = securityScan.riskLevel === 'high' || authorGroup === 'untrusted';

  let installAllowed = false;
  if (!isBlocked) {
    if (requiresForceGate) {
      installAllowed = force;
    } else {
      installAllowed = true;
    }
  }

  const data: MarketplaceAuditCardData = {
    skillId,
    version,
    author,
    authorGroup,
    contentSha256,
    securityScan,
    signatureVerification,
    installAllowed,
    requiresForceGate,
    forceFlagProvided: force,
  };

  const badge = isBlocked
    ? 'BLOCKED'
    : securityScan.riskLevel === 'high'
      ? 'HIGH RISK'
      : securityScan.riskLevel === 'medium'
        ? 'MEDIUM RISK'
        : 'VERIFIED';

  const bodyLines = [
    `Skill: ${skillId} @ ${version}`,
    `Author: ${author} [${authorGroup.toUpperCase()}]`,
    `SHA-256: ${contentSha256.slice(0, 16)}...`,
    `Signature: ${signatureVerification.ok ? `VALID (${signatureVerification.mode})` : 'UNSIGNED'}`,
    `Issues: ${securityScan.issues.length}`,
    `Install status: ${isBlocked ? 'PROHIBITED' : installAllowed ? 'PERMITTED' : 'GATE_LOCKED (--force required)'}`,
  ];

  const surfaceBlock: SurfaceBlock = {
    kind: 'text',
    title: `Marketplace Security Audit: ${skillId} [${badge}]`,
    text: bodyLines.join('\n'),
    tone: isBlocked ? 'danger' : requiresForceGate ? 'warning' : 'success',
  };

  const renderTerminalLines = (): string[] => {
    return [
      `┌─ Marketplace Audit: ${skillId}@${version} [${badge}]`,
      `│ Author:     ${author} (${authorGroup})`,
      `│ SHA256 Pin: ${contentSha256}`,
      `│ Signature:  ${signatureVerification.mode} (valid: ${signatureVerification.ok})`,
      `│ Risk Level: ${securityScan.riskLevel.toUpperCase()}`,
      `│ Gate:       ${requiresForceGate ? 'Requires --force' : 'Standard'}`,
      `│ Action:     ${installAllowed ? 'INSTALL ALLOWED' : 'INSTALL BLOCKED'}`,
      `└────────────────────────────────────────────────────────────`,
    ];
  };

  return { data, surfaceBlock, renderTerminalLines };
}
