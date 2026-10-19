import type {
  DocumentExtractionArtifact,
  DocumentExtractionReceipt,
} from '../contracts/SourceMemoryDocumentTerminalPackContract.js';
import { PdfExtractionAdapter } from '../adapters/documents/PdfExtractionAdapter.js';
import { ReadabilityExtractionAdapter } from '../adapters/documents/ReadabilityExtractionAdapter.js';
import { UniversalDocumentExtractionAdapter } from '../adapters/documents/UniversalDocumentExtractionAdapter.js';
import type {
  UniversalExtractionRequest,
  UniversalExtractionResult,
} from '../contracts/UniversalDocumentExtractorContract.js';

type Runtime = {
  now?: () => Date;
  pdfAdapter?: PdfExtractionAdapter;
  readabilityAdapter?: ReadabilityExtractionAdapter;
  universalAdapter?: UniversalDocumentExtractionAdapter;
};

export class SourceDocumentExtractionService {
  private readonly pdfAdapter: PdfExtractionAdapter;
  private readonly readabilityAdapter: ReadabilityExtractionAdapter;
  private readonly universalAdapter: UniversalDocumentExtractionAdapter;

  constructor(runtime: Runtime = {}) {
    this.pdfAdapter = runtime.pdfAdapter || new PdfExtractionAdapter({
      now: runtime.now,
    });
    this.readabilityAdapter = runtime.readabilityAdapter || new ReadabilityExtractionAdapter({
      now: runtime.now,
    });
    this.universalAdapter = runtime.universalAdapter || new UniversalDocumentExtractionAdapter({
      now: runtime.now,
    });
  }

  public async extractUniversal(request: UniversalExtractionRequest): Promise<UniversalExtractionResult> {
    return this.universalAdapter.extract(request);
  }

  public extractPdf(input: {
    bytes: Buffer;
    sourceName?: string;
    mimeType?: string;
  }): { artifact: DocumentExtractionArtifact; receipt: DocumentExtractionReceipt } {
    return this.pdfAdapter.extract(input);
  }

  public extractHtml(input: {
    html: string;
    sourceName?: string;
    mimeType?: string;
    url?: string | null;
  }): { artifact: DocumentExtractionArtifact; receipt: DocumentExtractionReceipt } {
    return this.readabilityAdapter.extract(input);
  }

  public runSmoke(): {
    artifacts: DocumentExtractionArtifact[];
    receipts: DocumentExtractionReceipt[];
  } {
    const pdf = this.extractPdf({
      sourceName: 'credential-vault-source-memory-document-terminal.pdf',
      bytes: Buffer.from([
        '%PDF-1.7',
        '1 0 obj',
        '<< /Type /Page >>',
        'stream',
        'BT (Credential vault PDF extraction smoke artifact) Tj ET',
        'endstream',
        'endobj',
        '%%EOF',
      ].join('\n'), 'latin1'),
    });
    const html = this.extractHtml({
      sourceName: 'credential-vault-source-memory-document-terminal.html',
      url: 'https://example.invalid/credential-vault',
      html: [
        '<!doctype html>',
        '<html>',
        '<head><title>Credential vault HTML extraction smoke</title></head>',
        '<body>',
        '<nav>Skip navigation</nav>',
        '<article><h1>Credential vault HTML extraction smoke</h1>',
        '<p>Readability extraction creates an artifact-first receipt for Zavorth.</p></article>',
        '</body>',
        '</html>',
      ].join(''),
    });

    return {
      artifacts: [pdf.artifact, html.artifact],
      receipts: [pdf.receipt, html.receipt],
    };
  }
}
