import http from 'node:http';
import { CanvasPreviewServer } from '../../../src/domain/surface/application/CanvasPreviewServer.js';
import { CanvasEgressGuardService } from '../../../src/domain/surface/application/CanvasEgressGuardService.js';
import type { CanvasSessionSnapshot } from '../../../src/contracts/runtime/ExecutionEngineContract.js';

describe('Chaos & Stress Suite — ArtifactAirGappedSandbox (PLANO-N Phase 2)', () => {
  let previewServer: CanvasPreviewServer;

  beforeEach(() => {
    previewServer = new CanvasPreviewServer(new CanvasEgressGuardService());
  });

  afterEach(async () => {
    await previewServer.stop();
  });

  it('serves local vendor assets under /static/vendor/*.esm.js with zero CDN leaks', async () => {
    const session: CanvasSessionSnapshot = {
      sessionId: 'sess_air_gapped_0',
      engineId: 'lite',
      sandboxRunId: null,
      activeAttemptId: 'att_ag_0',
      attempts: [
        {
          id: 'att_ag_0',
          round: 1,
          status: 'ready',
          summary: 'Air-gapped ArtifactTree Preview',
          sandboxWorkspace: null,
          files: [
            {
              path: 'tree.json',
              content: JSON.stringify({
                artifactId: 'art_air_gapped_doc',
                kind: 'artifact.doc',
                schemaVersion: 'artifact-tree/v1',
                aesthetic: {
                  theme: 'editorial-dense',
                  mood: 'technical',
                  density: 'compact',
                  palette: {
                    tokens: {
                      id: 'tok_light',
                      name: 'Light Tokens',
                      color: { primary: '#111827', background: '#ffffff' },
                      spacing: { unit: '4px' },
                      typography: { fontSans: 'Inter, sans-serif' },
                      radius: { sm: '4px' },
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
                },
                revision: {
                  round: 1,
                  activeAttemptId: 'att_ag_0',
                },
                nodes: [
                  {
                    nodeId: 'n_ag_h1_0',
                    type: 'heading',
                    props: { level: 1 },
                    content: 'Offline Air-Gapped Safe Document',
                    evidence: {
                      lastEditedBy: 'agent:designer',
                      rev: 1,
                      timestamp: 1700000000000,
                    },
                  },
                ],
              }),
              mimeType: 'application/json',
            },
          ],
          diffs: [],
          logs: [],
          previewUrl: null,
          createdAt: new Date().toISOString(),
          metadata: {},
        },
      ],
      files: [],
      diffs: [],
      logs: [],
      previewUrl: null,
      egressEvents: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const attemptUrl = await previewServer.registerSession(session);
    expect(attemptUrl).toBeTruthy();

    // 1. Fetch preview HTML and verify CSP + importmap + zero CDN leaks
    const htmlResponse = await new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>(
      (resolve, reject) => {
        http.get(attemptUrl!, (res) => {
          let data = '';
          res.on('data', (chunk) => (data += chunk));
          res.on('end', () => resolve({ status: res.statusCode || 0, headers: res.headers, body: data }));
          res.on('error', reject);
        });
      },
    );

    expect(htmlResponse.status).toBe(200);

    // Verify CSP contains strict local-first directives
    const csp = htmlResponse.headers['content-security-policy'] as string;
    expect(csp).toBeTruthy();
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("connect-src 'self' ws://127.0.0.1:* ws://localhost:*");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain('https:');

    // Verify local importmap is injected
    expect(htmlResponse.body).toContain('<script type="importmap">');
    expect(htmlResponse.body).toContain('"/static/vendor/tiptap-core.esm.js"');
    expect(htmlResponse.body).toContain('"/static/vendor/prosemirror-model.esm.js"');

    // Verify zero references to external CDNs
    expect(htmlResponse.body).not.toMatch(/https?:\/\/cdn\./i);
    expect(htmlResponse.body).not.toMatch(/https?:\/\/unpkg\.com/i);
    expect(htmlResponse.body).not.toMatch(/https?:\/\/cdnjs\./i);

    // Verify deterministic ArtifactTree render
    expect(htmlResponse.body).toContain('data-zv-artifact-id="art_air_gapped_doc"');
    expect(htmlResponse.body).toContain('data-zv-node-id="n_ag_h1_0"');
    expect(htmlResponse.body).toContain('Offline Air-Gapped Safe Document');

    // 2. Fetch local vendor asset from /static/vendor/tiptap-core.esm.js
    const parsedUrl = new URL(attemptUrl!);
    const vendorUrl = `${parsedUrl.origin}/static/vendor/tiptap-core.esm.js`;

    const vendorResponse = await new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>(
      (resolve, reject) => {
        http.get(vendorUrl, (res) => {
          let data = '';
          res.on('data', (chunk) => (data += chunk));
          res.on('end', () => resolve({ status: res.statusCode || 0, headers: res.headers, body: data }));
          res.on('error', reject);
        });
      },
    );

    expect(vendorResponse.status).toBe(200);
    expect(vendorResponse.headers['content-type']).toContain('text/javascript');
    expect(vendorResponse.body).toContain('/* Zavorth Air-Gapped Local Vendor');
    expect(vendorResponse.body).toContain('local-air-gapped');
  });
});
