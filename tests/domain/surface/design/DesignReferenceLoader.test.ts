import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { loadDesignReference } from '../../../../src/domain/surface/design/DesignReferenceLoader.js';

describe('DesignReferenceLoader', () => {
  let workDir: string;

  beforeAll(async () => {
    workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zv-design-reference-'));
  });

  afterAll(async () => {
    await fs.rm(workDir, { recursive: true, force: true });
  });

  it('returns null when no reference is provided', async () => {
    const reference = await loadDesignReference({});
    expect(reference).toBeNull();
  });

  it('loads a PNG file reference with the expected mime type', async () => {
    const filePath = path.join(workDir, 'mock.png');
    const payload = Buffer.from('89504e470d0a1a0a', 'hex');
    await fs.writeFile(filePath, payload);

    const reference = await loadDesignReference({
      referencePath: filePath,
      referenceLabel: 'Dashboard mock',
    });

    expect(reference).not.toBeNull();
    expect(reference?.mimeType).toBe('image/png');
    expect(reference?.base64).toBe(payload.toString('base64'));
    expect(reference?.label).toBe('Dashboard mock');
  });

  it('rejects unsupported extensions with a clear error', async () => {
    const filePath = path.join(workDir, 'mock.gif');
    await fs.writeFile(filePath, Buffer.from('gif'));
    await expect(loadDesignReference({ referencePath: filePath })).rejects.toThrow(
      /Unsupported reference image extension/,
    );
  });

  it('rejects a missing reference file with a clear error', async () => {
    const missing = path.join(workDir, 'missing.png');
    await expect(loadDesignReference({ referencePath: missing })).rejects.toThrow(/Reference image not found/);
  });

  it('accepts a valid base64 reference with an explicit mime type', async () => {
    const reference = await loadDesignReference({
      referenceBase64: Buffer.from('image-bytes').toString('base64'),
      referenceMimeType: 'image/jpeg',
    });
    expect(reference?.mimeType).toBe('image/jpeg');
  });

  it('rejects base64 references without a supported mime type', async () => {
    await expect(loadDesignReference({
      referenceBase64: Buffer.from('image-bytes').toString('base64'),
      referenceMimeType: 'image/gif',
    })).rejects.toThrow(/reference_mime_type is required/);
  });

  it('rejects malformed base64 data', async () => {
    await expect(loadDesignReference({
      referenceBase64: 'not-valid-base64!!',
      referenceMimeType: 'image/png',
    })).rejects.toThrow(/not valid base64/);
  });

  it('rejects when both path and base64 are provided', async () => {
    await expect(loadDesignReference({
      referencePath: path.join(workDir, 'mock.png'),
      referenceBase64: Buffer.from('x').toString('base64'),
    })).rejects.toThrow(/not both/);
  });
});
