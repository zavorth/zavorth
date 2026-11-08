export type ZavorthHubPublicationState =
  | { state: "published" | "absent" }
  | { state: "pending"; stage: "staging"; attemptId?: never }
  | { state: "pending"; stage: "checks" | "finalization"; attemptId: string }
  | { state: "failed"; attemptId?: string; recoverable: boolean };

export function isZavorthHubPublishAttemptId(value: unknown): value is string;
export function classifyZavorthHubPublication(
  body: unknown,
  expected: { name: string; version: string },
): ZavorthHubPublicationState | null;

export function waitForZavorthHubPublicVersion(
  entry: { name: string; version: string; attemptId?: string },
  options: {
    deadline: number;
    fetchImpl: typeof fetch;
    onState: (publication: ZavorthHubPublicationState) => void;
  },
): Promise<void>;
