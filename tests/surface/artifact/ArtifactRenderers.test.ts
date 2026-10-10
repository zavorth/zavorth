import {
  type ArtifactTree,
  type ArtifactNode,
} from '../../../src/domain/surface/application/contracts/artifact/ArtifactTreeContract.js';
import {
  renderDocArtifact,
  renderDeckArtifact,
  renderArtifactTree,
} from '../../../src/domain/surface/application/renderers/index.js';

describe('Artifact Renderers Unit Suite (PLANO-N Phase 2)', () => {
  const sampleAesthetic = {
    theme: 'editorial-dense',
    mood: 'technical',
    density: 'compact',
    palette: {
      tokens: {
        id: 'tok_light',
        name: 'Light Tokens',
        color: { primary: '#111827', background: '#f8fafc' },
        spacing: { unit: '4px', sm: '8px', md: '16px' },
        typography: { fontSans: 'Inter, sans-serif' },
        radius: { sm: '4px', md: '8px' },
        shadow: { sm: '0 1px 2px rgba(0,0,0,0.05)' },
      },
    },
    typography: {
      scale: 'fluid',
      ratio: 1.25,
      fit: 'auto',
      scaleFloorPx: 11,
    },
    layout: {
      arrangement: 'flow',
      aspectRatios: ['16:9'],
    },
  };

  it('renders all document node types to semantic HTML with fluid typography CSS', () => {
    const docTree: ArtifactTree = {
      artifactId: 'art_doc_comprehensive',
      kind: 'artifact.doc',
      schemaVersion: 'artifact-tree/v1',
      aesthetic: sampleAesthetic,
      revision: { round: 1, activeAttemptId: 'att_render_0' },
      nodes: [
        {
          nodeId: 'n_sec_1',
          type: 'section',
          props: {},
          children: [
            {
              nodeId: 'n_h1_1',
              type: 'heading',
              props: { level: 1 },
              content: 'Main Title',
              marks: ['bold'],
            },
            {
              nodeId: 'n_p_1',
              type: 'paragraph',
              props: {},
              content: 'Introductory paragraph with ',
              marks: ['italic'],
            },
            {
              nodeId: 'n_list_1',
              type: 'list',
              props: { kind: 'ordered' },
              children: [
                {
                  nodeId: 'n_li_1',
                  type: 'paragraph',
                  props: {},
                  content: 'First numbered item',
                },
              ],
            },
            {
              nodeId: 'n_code_1',
              type: 'code',
              props: { language: 'typescript' },
              content: 'const x = 42;',
            },
            {
              nodeId: 'n_table_1',
              type: 'table',
              props: {},
              children: [
                {
                  nodeId: 'n_tr_1',
                  type: 'paragraph',
                  props: {},
                  content: 'Row 1',
                },
              ],
            },
            {
              nodeId: 'n_note_1',
              type: 'note',
              props: {},
              content: 'Critical invariant callout note',
            },
            {
              nodeId: 'n_img_1',
              type: 'image',
              props: { src: '/static/test.png', alt: 'Diagram' },
            },
            {
              nodeId: 'n_embed_1',
              type: 'embed',
              props: { src: 'https://example.com/frame' },
            },
          ],
        },
      ],
    };

    const rendered = renderDocArtifact(docTree);

    expect(rendered.html).toContain('data-zv-artifact-id="art_doc_comprehensive"');
    expect(rendered.html).toContain('data-zv-node-id="n_h1_1"');
    expect(rendered.html).toContain('<strong>Main Title</strong>');
    expect(rendered.html).toContain('<ol data-zv-node-id="n_list_1"');
    expect(rendered.html).toContain('<pre data-zv-node-id="n_code_1"');
    expect(rendered.html).toContain('const x = 42;');
    expect(rendered.html).toContain('<table data-zv-node-id="n_table_1"');
    expect(rendered.html).toContain('<blockquote data-zv-node-id="n_note_1"');
    expect(rendered.html).toContain('<figure data-zv-node-id="n_img_1"');
    expect(rendered.html).toContain('<iframe src="https://example.com/frame"');

    // CSS checks
    expect(rendered.css).toContain('--zv-color-primary: #111827;');
    expect(rendered.css).toContain('--zv-color-background: #f8fafc;');
    expect(rendered.css).toContain('--zv-scale-floor-px: 11px;');
    expect(rendered.css).toContain('clamp(');
  });

  it('renders graceful UnsupportedNodeTypeBlock fallback for unknown node types', () => {
    const unknownTree: ArtifactTree = {
      artifactId: 'art_unknown_node',
      kind: 'artifact.doc',
      schemaVersion: 'artifact-tree/v1',
      aesthetic: sampleAesthetic,
      revision: { round: 1, activeAttemptId: 'att_render_0' },
      nodes: [
        {
          nodeId: 'n_unknown_999',
          type: 'unsupported',
          props: { legacyTag: 'blink' },
          content: 'Mystery payload from future protocol',
        },
      ],
    };

    const rendered = renderDocArtifact(unknownTree);

    expect(rendered.html).toContain('data-zv-unsupported="true"');
    expect(rendered.html).toContain('Unsupported Node Type: <code>unsupported</code>');
    expect(rendered.html).toContain('n_unknown_999');
  });

  it('routes to deck renderer via universal renderArtifactTree dispatcher', () => {
    const deckTree: ArtifactTree = {
      artifactId: 'art_deck_routed',
      kind: 'artifact.deck',
      schemaVersion: 'artifact-tree/v1',
      aesthetic: sampleAesthetic,
      revision: { round: 1, activeAttemptId: 'att_render_0' },
      nodes: [
        {
          nodeId: 'n_slide_route_0',
          type: 'slide',
          props: {},
          content: 'Routed Slide Test',
        },
      ],
    };

    const rendered = renderArtifactTree(deckTree);
    expect(rendered.html).toContain('class="zv-deck-container"');
    expect(rendered.html).toContain('data-zv-aspect="16:9"');
    expect(rendered.html).toContain('data-zv-node-id="n_slide_route_0"');
  });
});
