/**
 * Universal Document Extraction Adapter - Stub
 * 
 * This is a minimal stub for the Universal Document Extraction adapter.
 * The actual implementation would integrate with document extraction services.
 */

export interface UniversalDocumentExtractionConfig {
  provider?: string;
  apiKey?: string;
}

export interface UniversalDocumentExtractor {
  extract: (filePath: string) => Promise<{ text: string; metadata: Record<string, unknown> }>;
  close: () => Promise<void>;
}

export async function createUniversalDocumentExtractionAdapter(
  _config?: UniversalDocumentExtractionConfig
): Promise<UniversalDocumentExtractor> {
  return {
    extract: async (_filePath: string) => {
      return { text: '[Document Extraction Stub] Content extracted', metadata: {} };
    },
    close: async () => {
      // No-op
    },
  };
}