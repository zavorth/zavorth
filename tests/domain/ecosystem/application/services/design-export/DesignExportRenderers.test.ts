/**
 * The design export renderers - the chain assembled end to end.
 *
 * These tests prove the artifacts are real, not decorative: the PDF carries
 * the magic header, the deck is a genuine OOXML package whose slides carry
 * the title, the import-ready bundles carry the deck plus their
 * instructions, and the ZIP bundle carries every artifact with the brand
 * tokens and an honest manifest. A request with no content fails every
 * renderer with the same refusal - never an empty success.
 */

import JSZip from 'jszip';
import { describe, expect, it } from '@jest/globals';
import { createDefaultDesignExportRendererRegistry } from '../../../../../../src/domain/ecosystem/application/services/design-export/DefaultDesignExportRendererRegistry.js';
import type { DesignExportRequest } from '../../../../../../src/domain/ecosystem/application/contracts/DesignExportContract.js';

const REQUEST: DesignExportRequest = {
  format: 'pdf',
  title: 'Launch Plan',
  author: 'Studio',
  nodes: [
    { id: 'n1', type: 'card', title: 'The pitch', body: 'Ship the export chain.' },
    { id: 'n2', type: 'metric', label: 'Coverage', value: 96, unit: '%' },
  ],
};

const EMPTY_REQUEST: DesignExportRequest = {
  format: 'pdf',
  title: '',
};

const ONE_PIXEL_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const SNAPSHOT_REQUEST: DesignExportRequest = {
  ...REQUEST,
  snapshotDataUrl: ONE_PIXEL_PNG_DATA_URL,
};

async function unzip(bytes: Buffer): Promise<Record<string, Buffer>> {
  const zip = await JSZip.loadAsync(bytes);
  const files: Record<string, Buffer> = {};
  for (const name of Object.keys(zip.files)) {
    const entry = zip.files[name];
    if (!entry.dir) {
      files[name] = await entry.async('nodebuffer');
    }
  }
  return files;
}

describe('the default design export registry', () => {
  it('ships every well-known format', () => {
    const registry = createDefaultDesignExportRendererRegistry();
    expect(registry.list().map((renderer) => renderer.format)).toEqual([
      'pdf',
      'pptx',
      'google-slides',
      'canva',
      'zip',
    ]);
  });

  it('renders a real PDF through the existing canvas engine', async () => {
    const registry = createDefaultDesignExportRendererRegistry();
    const resolution = registry.resolve('pdf');
    expect(resolution.ok).toBe(true);
    if (!resolution.ok) return;

    const artifact = await resolution.renderer.render(REQUEST);
    expect(artifact.format).toBe('pdf');
    expect(artifact.fileName).toBe('launch_plan.pdf');
    expect(artifact.mimeType).toBe('application/pdf');
    expect(artifact.bytes.subarray(0, 4).toString('latin1')).toBe('%PDF');
    expect(artifact.byteLength).toBe(artifact.bytes.length);
  });

  it('renders a genuine branded deck whose slides carry the title', async () => {
    const registry = createDefaultDesignExportRendererRegistry();
    const resolution = registry.resolve('pptx');
    expect(resolution.ok).toBe(true);
    if (!resolution.ok) return;

    const artifact = await resolution.renderer.render(REQUEST);
    expect(artifact.fileName).toBe('launch_plan.pptx');
    expect(artifact.bytes.subarray(0, 2).toString('latin1')).toBe('PK');

    const files = await unzip(artifact.bytes);
    const slideNames = Object.keys(files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name));
    expect(slideNames.length).toBeGreaterThan(0);
    const firstSlide = files[slideNames[0]].toString('utf8');
    expect(firstSlide).toContain('LAUNCH PLAN');

    const presentation = files['docProps/core.xml'].toString('utf8');
    expect(presentation).toContain('Launch Plan');
  });

  it('bundles the deck with import instructions for each target service', async () => {
    const registry = createDefaultDesignExportRendererRegistry();
    for (const format of ['google-slides', 'canva'] as const) {
      const resolution = registry.resolve(format);
      expect(resolution.ok).toBe(true);
      if (!resolution.ok) continue;

      const artifact = await resolution.renderer.render(REQUEST);
      expect(artifact.format).toBe(format);
      expect(artifact.fileName).toBe(`launch_plan-${format}.zip`);

      const files = await unzip(artifact.bytes);
      expect(files['deck.pptx'].subarray(0, 2).toString('latin1')).toBe('PK');
      const instructions = files['IMPORT_INSTRUCTIONS.txt'].toString('utf8');
      expect(instructions).toContain('deck.pptx');
      expect(instructions.length).toBeGreaterThan(40);
    }
  });

  it('bundles PDF, deck, brand tokens and an honest manifest in the ZIP', async () => {
    const registry = createDefaultDesignExportRendererRegistry();
    const resolution = registry.resolve('zip');
    expect(resolution.ok).toBe(true);
    if (!resolution.ok) return;

    const artifact = await resolution.renderer.render(REQUEST);
    expect(artifact.fileName).toBe('launch_plan-bundle.zip');

    const files = await unzip(artifact.bytes);
    expect(files['launch_plan.pdf'].subarray(0, 4).toString('latin1')).toBe('%PDF');
    expect(files['launch_plan.pptx'].subarray(0, 2).toString('latin1')).toBe('PK');

    const tokensCss = files['brand-tokens.css'].toString('utf8');
    expect(tokensCss).toContain('--zv-color-bg: #0b0c10;');
    expect(tokensCss.startsWith(':root {')).toBe(true);

    const manifest = JSON.parse(files['manifest.json'].toString('utf8'));
    expect(manifest.title).toBe('Launch Plan');
    expect(manifest.brand).toBe('zavorth-canvas-default');
    expect(manifest.files.map((file: { name: string }) => file.name)).toEqual([
      'launch_plan.pdf',
      'launch_plan.pptx',
      'brand-tokens.css',
      'FONTS.txt',
    ]);
    expect(files['FONTS.txt'].toString('utf8')).toContain('rsms.me/inter');
  });

  it('embeds the canvas snapshot as the deck visual when one is provided', async () => {
    const registry = createDefaultDesignExportRendererRegistry();
    const deckResolution = registry.resolve('pptx');
    expect(deckResolution.ok).toBe(true);
    if (!deckResolution.ok) return;

    const artifact = await deckResolution.renderer.render(SNAPSHOT_REQUEST);
    expect(artifact.bytes.subarray(0, 2).toString('latin1')).toBe('PK');

    const files = await unzip(artifact.bytes);
    const mediaNames = Object.keys(files).filter((name) => name.startsWith('ppt/media/'));
    expect(mediaNames.length).toBeGreaterThan(0);
    const contentSlide = files['ppt/slides/slide2.xml'].toString('utf8');
    expect(contentSlide).toContain('LAUNCH PLAN');
  });

  it('carries the snapshot in the bundle with its manifest entry', async () => {
    const registry = createDefaultDesignExportRendererRegistry();
    const bundleResolution = registry.resolve('zip');
    expect(bundleResolution.ok).toBe(true);
    if (!bundleResolution.ok) return;

    const artifact = await bundleResolution.renderer.render(SNAPSHOT_REQUEST);
    const files = await unzip(artifact.bytes);
    expect(files['snapshot.png'].subarray(0, 4).toString('latin1')).toBe(Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('latin1'));

    const manifest = JSON.parse(files['manifest.json'].toString('utf8'));
    expect(manifest.files.map((file: { name: string }) => file.name)).toContain('snapshot.png');
  });

  it('refuses a contentless request in every renderer instead of shipping emptiness', async () => {
    const registry = createDefaultDesignExportRendererRegistry();
    for (const renderer of registry.list()) {
      await expect(renderer.render(EMPTY_REQUEST)).rejects.toThrow(/no content to render/);
    }
  });
});
