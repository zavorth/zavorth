import {
  type ArtifactTree,
  type ArtifactNode,
} from '../../../src/domain/surface/application/contracts/artifact/ArtifactTreeContract.js';
import { renderDeckArtifact } from '../../../src/domain/surface/application/renderers/DeckArtifactRenderer.js';

describe('Chaos & Stress Suite — ArtifactTypographyTorture (PLANO-N Phase 2)', () => {
  it('stabilizes 15,000-character wall of text at 11px scale floor with data-zv-clipped="true" in < 50ms', () => {
    // Generate a massive 15,000-character wall of text
    const wallOfText = 'A'.repeat(15_000);

    const slideNode: ArtifactNode = {
      nodeId: 'n_slide_torture_0',
      type: 'slide',
      props: {},
      content: 'Massive Typography Stress Slide',
      children: [
        {
          nodeId: 'n_slide_heading_0',
          type: 'heading',
          props: { level: 1 },
          content: 'Wall of Text Torture Test',
        },
        {
          nodeId: 'n_slide_para_torture',
          type: 'paragraph',
          props: {},
          content: wallOfText,
        },
      ],
    };

    const deckTree: ArtifactTree = {
      artifactId: 'art_deck_torture',
      kind: 'artifact.deck',
      schemaVersion: 'artifact-tree/v1',
      aesthetic: {
        theme: 'editorial-dense',
        mood: 'technical',
        density: 'compact',
        palette: {
          tokens: {
            id: 'tok_deck',
            name: 'Deck Palette',
            color: { primary: '#0f172a', background: '#ffffff' },
            spacing: { unit: '4px' },
            typography: { fontSans: 'Inter, sans-serif' },
            radius: { sm: '12px' },
            shadow: { sm: '0 4px 12px rgba(0,0,0,0.06)' },
          },
        },
        typography: {
          scale: 'fluid',
          ratio: 1.25,
          fit: 'auto',
          scaleFloorPx: 11, // Rigid scale floor
        },
        layout: {
          arrangement: 'slides',
          aspectRatios: ['16:9'],
        },
      },
      revision: {
        round: 1,
        activeAttemptId: 'att_deck_0',
      },
      nodes: [slideNode],
    };

    const startTime = performance.now();
    const rendered = renderDeckArtifact(deckTree);
    const durationMs = performance.now() - startTime;

    // Requirement: completes in < 50ms
    expect(durationMs).toBeLessThan(50);

    // Requirement: slide marked with data-zv-clipped="true"
    expect(rendered.html).toContain('data-zv-clipped="true"');

    // Requirement: clipped badge visible
    expect(rendered.html).toContain('data-zv-clipped-badge="true"');
    expect(rendered.html).toContain('11px scale floor reached');

    // Requirement: font-size clamped at 11px rigid floor
    expect(rendered.html).toContain('--zv-slide-font-size: 11px;');

    // Verify slide node ID is preserved
    expect(rendered.html).toContain('data-zv-node-id="n_slide_torture_0"');
  });

  it('renders standard concise slide without clipping flag or badge', () => {
    const normalSlide: ArtifactNode = {
      nodeId: 'n_slide_normal_0',
      type: 'slide',
      props: {},
      content: 'Concise executive summary of quarterly performance.',
      children: [
        {
          nodeId: 'n_slide_h1_normal',
          type: 'heading',
          props: { level: 1 },
          content: 'Executive Summary',
        },
        {
          nodeId: 'n_slide_p_normal',
          type: 'paragraph',
          props: {},
          content: 'Revenue increased by 24% year-over-year with 99.98% uptime across all edge locations.',
        },
      ],
    };

    const normalDeckTree: ArtifactTree = {
      artifactId: 'art_deck_normal',
      kind: 'artifact.deck',
      schemaVersion: 'artifact-tree/v1',
      aesthetic: {
        theme: 'editorial-dense',
        mood: 'technical',
        density: 'compact',
        palette: {
          tokens: {
            id: 'tok_deck',
            name: 'Deck Palette',
            color: { primary: '#0f172a', background: '#ffffff' },
            spacing: { unit: '4px' },
            typography: { fontSans: 'Inter, sans-serif' },
            radius: { sm: '12px' },
            shadow: { sm: '0 4px 12px rgba(0,0,0,0.06)' },
          },
        },
        typography: {
          scale: 'fluid',
          ratio: 1.25,
          fit: 'auto',
          scaleFloorPx: 11,
        },
        layout: {
          arrangement: 'slides',
          aspectRatios: ['16:9'],
        },
      },
      revision: {
        round: 1,
        activeAttemptId: 'att_deck_0',
      },
      nodes: [normalSlide],
    };

    const rendered = renderDeckArtifact(normalDeckTree);

    // Normal slide should NOT be clipped
    expect(rendered.html).not.toContain('data-zv-clipped="true"');
    expect(rendered.html).not.toContain('data-zv-clipped-badge="true"');
    expect(rendered.html).toContain('Executive Summary');
  });
});
