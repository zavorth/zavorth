/**
 * DesignExportUploadTool — the connected hand to Slides and Canva.
 *
 * The export chain renders locally; this tool is the plug the operator
 * connects when they want the deck delivered straight into a cloud
 * service. Connection is a deliberate user act: the token lives in the
 * connectors file (data/runtime/design-export-connectors.json) and every
 * upload requires explicit approval — cloud stays optional, local-first
 * intact. Not connected is not an error to hide: the tool answers with
 * exactly where to get a token and where to paste it.
 */

import * as fs from 'fs';
import * as path from 'path';
import { BaseTool } from './BaseTool.js';
import {
  createDefaultDesignExportRendererRegistry,
} from '../application/services/design-export/DefaultDesignExportRendererRegistry.js';
import type { DesignExportArtifact } from '../application/contracts/DesignExportContract.js';
import {
  buildConnectionCardPayload,
  findDesignConnection,
  formatConnectionCardBlock,
} from '../application/contracts/DesignConnectionCatalog.js';

export const DESIGN_EXPORT_UPLOAD_SERVICES = ['google-slides', 'canva'] as const;
export type DesignExportUploadService = (typeof DESIGN_EXPORT_UPLOAD_SERVICES)[number];

interface GoogleSlidesConnector {
  accessToken: string;
}

interface CanvaConnector {
  accessToken: string;
}

export interface DesignExportConnectorsFile {
  googleSlides?: GoogleSlidesConnector;
  canva?: CanvaConnector;
}

export interface DesignExportUploadToolOptions {
  /** Where the operator's connection tokens live. */
  connectorsPath?: string;
  /** Injectable fetch for tests. */
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

export class DesignExportUploadTool extends BaseTool {
  public readonly name = 'design_export_upload';
  public readonly description =
    'Renders the studio item as a branded deck through the export chain and uploads it to a connected service (google-slides or canva). Reports the exact connect steps when the service is not connected yet.';

  public readonly parameters = {
    type: 'object' as const,
    properties: {
      service: { type: 'string', enum: [...DESIGN_EXPORT_UPLOAD_SERVICES], description: 'Target service: google-slides or canva.' },
      title: { type: 'string', description: 'The studio item title; becomes the deck and cloud document name.' },
      markdown_text: { type: 'string', description: 'Optional markdown content of the item to render into the deck.' },
      snapshot_data_url: { type: 'string', description: 'Optional PNG data URL capture of the canvas surface, embedded as the deck visual.' },
      public_url: { type: 'string', description: 'Canva only: a public URL of the deck to import (Canva imports from a hosted URL, not raw bytes).' },
    },
    required: ['service', 'title'],
  };

  private readonly connectorsPath: string;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => Date;

  public constructor(options: DesignExportUploadToolOptions = {}) {
    super();
    this.connectorsPath =
      options.connectorsPath ?? path.join(process.cwd(), 'data', 'runtime', 'design-export-connectors.json');
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? (() => new Date());
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const service = text(args.service);
    const title = text(args.title);
    if (!DESIGN_EXPORT_UPLOAD_SERVICES.includes(service as DesignExportUploadService)) {
      return `The service "${service}" is not one of: ${DESIGN_EXPORT_UPLOAD_SERVICES.join(', ')}.`;
    }
    if (!title) {
      return 'The upload needs a title for the studio item.';
    }

    const connectors = this.readConnectors();
    if (service === 'google-slides' && !connectors.googleSlides?.accessToken) {
      return this.googleSlidesConnectMessage();
    }
    if (service === 'canva' && !connectors.canva?.accessToken) {
      return this.canvaConnectMessage();
    }

    const registry = createDefaultDesignExportRendererRegistry();
    const deckResolution = registry.resolve('pptx');
    if (!deckResolution.ok) {
      return `The export chain cannot render the deck: ${deckResolution.issues.join(' ')}`;
    }

    let deck: DesignExportArtifact;
    try {
      deck = await deckResolution.renderer.render({
        format: 'pptx',
        title,
        markdownText: text(args.markdown_text) || undefined,
        snapshotDataUrl: text(args.snapshot_data_url) || undefined,
      });
    } catch (cause) {
      return `The deck could not be rendered: ${cause instanceof Error ? cause.message : String(cause)}`;
    }

    if (service === 'google-slides') {
      return this.uploadToGoogleSlides(deck, connectors.googleSlides!.accessToken);
    }
    return this.importToCanva(title, text(args.public_url), connectors.canva!.accessToken);
  }

  private readConnectors(): DesignExportConnectorsFile {
    try {
      const raw = fs.readFileSync(this.connectorsPath, 'utf-8');
      return JSON.parse(raw) as DesignExportConnectorsFile;
    } catch {
      return {};
    }
  }

  private async uploadToGoogleSlides(deck: DesignExportArtifact, accessToken: string): Promise<string> {
    const boundary = `zavorth-${this.now().getTime()}`;
    const metadata = JSON.stringify({ name: `${deck.fileName.replace(/\.pptx$/, '')}`, mimeType: 'application/vnd.google-apps.presentation' });
    const body = [
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      metadata,
      `--${boundary}`,
      'Content-Type: application/vnd.openxmlformats-officedocument.presentationml.presentation',
      '',
      '',
    ].join('\r\n');
    const bodyBytes = Buffer.concat([
      Buffer.from(body, 'utf-8'),
      deck.bytes,
      Buffer.from(`\r\n--${boundary}--`, 'utf-8'),
    ]);

    const response = await this.fetchImpl(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink&supportsAllDrives=true',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: new Uint8Array(bodyBytes),
      },
    );
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      return `Google Slides refused the upload (HTTP ${response.status}). ${detail.slice(0, 240)} Check the token in data/runtime/design-export-connectors.json if it mentions authorization.`;
    }
    const result = (await response.json()) as { id?: string; webViewLink?: string };
    if (!result.id) {
      return 'Google Drive accepted the upload but did not return a document id; open Drive to find the converted deck.';
    }
    return `Uploaded to Google Slides: ${result.webViewLink ?? `https://docs.google.com/presentation/d/${result.id}/edit`}`;
  }

  private async importToCanva(title: string, publicUrl: string, accessToken: string): Promise<string> {
    if (!publicUrl) {
      return [
        `Canva imports a deck from a public URL, not from raw bytes.`,
        `Publish or share the studio item (its share link works), then call this tool again with public_url.`,
        `Everything until that step stays local: the deck is rendered and ready in the export chain.`,
      ].join(' ');
    }
    const response = await this.fetchImpl('https://api.canva.com/rest/v1/imports', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ asset: { url: publicUrl } }),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      return `Canva refused the import (HTTP ${response.status}). ${detail.slice(0, 240)} Check the token in data/runtime/design-export-connectors.json if it mentions authorization.`;
    }
    const result = (await response.json()) as { job?: { id?: string; status?: string } };
    if (!result.job?.id) {
      return `Canva accepted the import request for "${title}" but did not return a job id; check your Canva designs in a moment.`;
    }
    return `Canva import started for "${title}" (job ${result.job.id}, status ${result.job.status ?? 'created'}). The deck appears in your Canva designs when the job completes.`;
  }

  private googleSlidesConnectMessage(): string {
    const definition = findDesignConnection('google-slides');
    if (!definition) {
      return 'Google Slides is not available as a connection.';
    }
    const card = formatConnectionCardBlock(buildConnectionCardPayload(definition, false));
    return [
      'Google Slides is not connected yet - one connect and every export lands there as a Slides presentation.',
      'Present the Google Slides connection card: the operator clicks Connect, pastes the token the card asks for, and it goes straight to the runtime - never into this conversation.',
      `Where the token comes from: ${definition.tokenHint}`,
      'Until then, every other format keeps exporting locally exactly as before.',
      '',
      card,
    ].join('\n');
  }

  private canvaConnectMessage(): string {
    const definition = findDesignConnection('canva');
    if (!definition) {
      return 'Canva is not available as a connection.';
    }
    const card = formatConnectionCardBlock(buildConnectionCardPayload(definition, false));
    return [
      'Canva is not connected yet - one connect and the deck imports into Canva from the item share link.',
      'Present the Canva connection card: the operator clicks Connect, pastes the token the card asks for, and it goes straight to the runtime - never into this conversation.',
      `Where the token comes from: ${definition.tokenHint}`,
      'Until then, every other format keeps exporting locally exactly as before.',
      '',
      card,
    ].join('\n');
  }
}
