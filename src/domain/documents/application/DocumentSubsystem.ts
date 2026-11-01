import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../ecosystem/application/contracts/SelfConfigSubsystemContract.js';
import type { DocumentFormat } from '../contracts/UniversalDocumentContracts.js';
import { UniversalDocumentGeneratorService } from './UniversalDocumentGeneratorService.js';

export interface DocumentPlaneConfig {
  defaultFormat: DocumentFormat;
  defaultAuthor: string;
  defaultOutputDir: string;
}

export class DocumentSubsystem implements SelfConfigSubsystem {
  public readonly id = 'document-plane';
  public readonly sensitivity = 'normal' as const;

  private config: DocumentPlaneConfig = {
    defaultFormat: 'docx',
    defaultAuthor: 'Zavorth Sovereign Document Engine',
    defaultOutputDir: 'data/runtime/artifacts',
  };

  constructor(
    private readonly service: UniversalDocumentGeneratorService = UniversalDocumentGeneratorService.getInstance(),
  ) {}

  public describe(): SelfConfigDescription {
    return {
      summary: 'Universal Document Plane for generating and parsing DOCX, XLSX, PPTX, PDF, Markdown, and CSV natively.',
      state: {
        config: { ...this.config },
        supportedFormats: this.service.getSupportedFormats(),
      },
      changeSchema: {
        type: 'object',
        properties: {
          defaultFormat: {
            type: 'string',
            enum: ['docx', 'xlsx', 'pptx', 'pdf', 'markdown', 'csv', 'tsv', 'html', 'json'],
            description: 'Default output document format when not specified.',
          },
          defaultAuthor: {
            type: 'string',
            description: 'Default author or organization name to stamp on generated documents.',
          },
          defaultOutputDir: {
            type: 'string',
            description: 'Default storage directory for generated artifacts.',
          },
        },
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const errors: string[] = [];

    if (change.defaultFormat !== undefined) {
      const fmt = String(change.defaultFormat).toLowerCase();
      const valid = ['docx', 'xlsx', 'pptx', 'pdf', 'markdown', 'md', 'csv', 'tsv', 'html', 'json'];
      if (!valid.includes(fmt)) {
        errors.push(`defaultFormat must be one of: ${valid.join(', ')}.`);
      }
    }

    if (change.defaultAuthor !== undefined && typeof change.defaultAuthor !== 'string') {
      errors.push('defaultAuthor must be a string.');
    }

    if (change.defaultOutputDir !== undefined && typeof change.defaultOutputDir !== 'string') {
      errors.push('defaultOutputDir must be a string.');
    }

    if (errors.length > 0) {
      return { ok: false, errors };
    }
    return { ok: true };
  }

  public async apply(change: Record<string, unknown>): Promise<Record<string, unknown>> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Invalid document-plane configuration: ${validation.errors?.join('; ')}`);
    }

    const applied: Record<string, unknown> = {};

    if (change.defaultFormat !== undefined) {
      this.config.defaultFormat = String(change.defaultFormat).toLowerCase() as DocumentFormat;
      applied.defaultFormat = this.config.defaultFormat;
    }
    if (change.defaultAuthor !== undefined) {
      this.config.defaultAuthor = String(change.defaultAuthor).trim();
      applied.defaultAuthor = this.config.defaultAuthor;
    }
    if (change.defaultOutputDir !== undefined) {
      this.config.defaultOutputDir = String(change.defaultOutputDir).trim();
      applied.defaultOutputDir = this.config.defaultOutputDir;
    }
    return applied;
  }

  public snapshot(): Record<string, unknown> {
    return {
      config: { ...this.config },
    };
  }

  public async restore(snapshot: Record<string, unknown>): Promise<void> {
    if (snapshot && typeof snapshot.config === 'object' && snapshot.config !== null) {
      const cfg = snapshot.config as Partial<DocumentPlaneConfig>;
      this.config = {
        defaultFormat: cfg.defaultFormat ?? this.config.defaultFormat,
        defaultAuthor: cfg.defaultAuthor ?? this.config.defaultAuthor,
        defaultOutputDir: cfg.defaultOutputDir ?? this.config.defaultOutputDir,
      };
    }
  }

  public getConfig(): Readonly<DocumentPlaneConfig> {
    return { ...this.config };
  }
}
