export const ZAVORTH_TRANSCRIPT_ARTIFACT_PROVIDER = "zavorth" as const;

/** Transcript authorship is not an inference model, even when the message is replayable. */
export function isTranscriptArtifactProvider(provider: unknown): boolean {
  return provider === ZAVORTH_TRANSCRIPT_ARTIFACT_PROVIDER;
}
