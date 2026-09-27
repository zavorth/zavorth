export const EXTENSION_DOCUMENTATION_STATUSES = [
  'available',
  'experimental',
  'deprecated',
  'disabled',
] as const;

export type ExtensionDocumentationStatus = typeof EXTENSION_DOCUMENTATION_STATUSES[number];

export type ExtensionDocumentationExample = {
  id: string;
  command: string;
  args: string[];
  expectedExitCode: number;
};

export type ExtensionDocumentationManifest = {
  id: string;
  contractVersion: string;
  status: ExtensionDocumentationStatus;
  capabilities: string[];
  title: Record<string, string>;
  summary: Record<string, string>;
  examples: ExtensionDocumentationExample[];
};

export type ExtensionDocumentationArtifact = {
  id: string;
  locale: string;
  contractVersion: string;
  status: ExtensionDocumentationStatus;
  capabilities: string[];
  digest: string;
  markdown: string;
  examples: ExtensionDocumentationExample[];
};

export type ExtensionDocumentationVerificationResult = {
  ok: boolean;
  findings: string[];
};
