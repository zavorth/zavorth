import { describe, expect, it } from 'vitest';
import { parsePrismBlockTree } from '../prismBlockSchema';

describe('prismBlockSchema new rich interactive blocks', () => {
  it('parses badge, link, file-item, and image blocks cleanly', () => {
    const doc = parsePrismBlockTree({
      blocks: [
        { type: 'badge', text: 'Final', tone: 'success' },
        {
          type: 'file-item',
          title: 'Operating Systems Activity (PDF)',
          subtitle: 'Ready to submit · 4 pages',
          filePath: 'output/Atividade_Sistemas_Operacionais.pdf',
          badge: 'Final',
          openLabel: 'Open in panel',
          externalLabel: 'Open PDF',
        },
        {
          type: 'link',
          label: 'NVIDIA NIM API Reference',
          url: 'https://docs.api.nvidia.com/',
          description: 'Official developer portal',
        },
        {
          type: 'image',
          src: 'https://example.org/hero.png',
          alt: 'Flagship preview',
          title: 'Product showcase',
          sourceUrl: 'https://example.org/products/alpha',
          sourceTitle: 'Example Store',
        },
      ],
    });

    expect(doc.blocks).toHaveLength(4);
    expect(doc.blocks[0]).toEqual({ type: 'badge', text: 'Final', tone: 'success' });
    expect(doc.blocks[1]).toEqual(
      expect.objectContaining({
        type: 'file-item',
        title: 'Operating Systems Activity (PDF)',
        filePath: 'output/Atividade_Sistemas_Operacionais.pdf',
        fileName: 'Atividade_Sistemas_Operacionais.pdf',
        badge: 'Final',
      }),
    );
    expect(doc.blocks[2]).toEqual(
      expect.objectContaining({
        type: 'link',
        label: 'NVIDIA NIM API Reference',
        url: 'https://docs.api.nvidia.com/',
      }),
    );
    expect(doc.blocks[3]).toEqual(
      expect.objectContaining({
        type: 'image',
        src: 'https://example.org/hero.png',
        sourceUrl: 'https://example.org/products/alpha',
      }),
    );
  });

  it('rejects unsafe javascript: URLs in link and image sourceUrl', () => {
    const doc = parsePrismBlockTree({
      blocks: [
        { type: 'link', label: 'Bad Link', url: 'javascript:alert(1)' },
        {
          type: 'image',
          src: 'https://example.org/safe.png',
          sourceUrl: 'javascript:alert(1)',
        },
      ],
    });

    expect(doc.blocks).toHaveLength(1);
    expect(doc.blocks[0]).toEqual(
      expect.objectContaining({
        type: 'image',
        src: 'https://example.org/safe.png',
        sourceUrl: undefined,
      }),
    );
  });
});
