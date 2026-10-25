import { promises as fs } from 'node:fs';
import path from 'node:path';

import type { DesignReference } from '../../domain/ecosystem/application/contracts/DesignArtifactContract.js';

const REFERENCE_EXTENSION_MIME: Record<string, DesignReference['mimeType']> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

const REFERENCE_MAX_BYTES = 8 * 1024 * 1024;

const REFERENCE_MAX_BASE64_LENGTH = Math.ceil((REFERENCE_MAX_BYTES * 4) / 3);

export type DesignReferenceLoaderInput = {
  readonly referencePath?: string | null;
  readonly referenceBase64?: string | null;
  readonly referenceMimeType?: string | null;
  readonly referenceLabel?: string | null;
};

/** Loads an optional visual reference from explicit, validated inputs. */
export async function loadDesignReference(input: DesignReferenceLoaderInput): Promise<DesignReference | null> {
  const fromFile = input.referencePath?.trim() ? input.referencePath.trim() : null;
  const fromBase64 = input.referenceBase64?.trim() ? input.referenceBase64.trim() : null;

  if (fromFile && fromBase64) {
    throw new Error('Provide either reference_path or reference_base64, not both.');
  }
  if (fromFile) {
    return readReferenceFile(fromFile, input.referenceLabel ?? null);
  }
  if (fromBase64) {
    return normalizeReferenceBase64(fromBase64, input.referenceMimeType ?? null, input.referenceLabel ?? null);
  }
  return null;
}

async function readReferenceFile(referencePath: string, label: string | null): Promise<DesignReference> {
  const resolved = path.resolve(referencePath);
  const extension = path.extname(resolved).toLowerCase();
  const mimeType = REFERENCE_EXTENSION_MIME[extension];
  if (!mimeType) {
    throw new Error(
      `Unsupported reference image extension "${extension || '(none)'}". Use one of: .png, .jpg, .jpeg, .webp.`,
    );
  }

  let stat;
  try {
    stat = await fs.stat(resolved);
  } catch {
    throw new Error(`Reference image not found: ${resolved}`);
  }
  if (!stat.isFile()) {
    throw new Error(`Reference path is not a file: ${resolved}`);
  }
  if (stat.size > REFERENCE_MAX_BYTES) {
    throw new Error(
      `Reference image exceeds the ${REFERENCE_MAX_BYTES / (1024 * 1024)} MB limit (${stat.size} bytes): ${resolved}`,
    );
  }

  const bytes = await fs.readFile(resolved);
  return {
    mimeType,
    base64: bytes.toString('base64'),
    ...(label ? { label } : {}),
  };
}

function normalizeReferenceBase64(
  base64: string,
  mimeType: string | null,
  label: string | null,
): DesignReference {
  if (!mimeType || !isSupportedReferenceMime(mimeType)) {
    throw new Error(
      'reference_mime_type is required for base64 references and must be one of: image/png, image/jpeg, image/webp.',
    );
  }
  if (base64.length > REFERENCE_MAX_BASE64_LENGTH) {
    throw new Error(
      `Reference image exceeds the ${REFERENCE_MAX_BYTES / (1024 * 1024)} MB limit (base64 length ${base64.length}).`,
    );
  }
  if (!isWellFormedBase64(base64)) {
    throw new Error('reference_base64 is not valid base64 data.');
  }
  return {
    mimeType,
    base64,
    ...(label ? { label } : {}),
  };
}

function isSupportedReferenceMime(value: string): value is DesignReference['mimeType'] {
  return value === 'image/png' || value === 'image/jpeg' || value === 'image/webp';
}

function isWellFormedBase64(value: string): boolean {
  const normalized = value.replace(/\s/g, '');
  if (normalized.length === 0 || normalized.length % 4 !== 0) {
    return false;
  }
  return /^[A-Za-z0-9+/]+={0,2}$/.test(normalized);
}
