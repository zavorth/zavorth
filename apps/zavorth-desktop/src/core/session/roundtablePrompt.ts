export interface RoundtableParticipant {
  readonly name: string;
  readonly role?: string | undefined;
}

/**
 * Builds a clean, provider- and language-agnostic multi-perspective roundtable
 * prompt. When room participants exist, uses those exact participants; otherwise
 * invites complementary perspectives dynamically without hardcoding fixed roles.
 */
export function buildRoundtablePrompt(
  topic: string,
  participants: readonly RoundtableParticipant[] = [],
): string {
  const cleanTopic = topic.trim();
  if (!cleanTopic) return '';

  const roster = participants
    .map((p) => (p.role?.trim() ? `${p.name} (${p.role.trim()})` : p.name))
    .filter((entry) => entry.trim().length > 0);

  if (roster.length >= 2) {
    return [
      `[Roundtable] ${cleanTopic}`,
      `Participants: ${roster.join(', ')}.`,
      'Have each participant share a concise, distinct perspective in the conversation language, address tradeoffs honestly, and conclude with a clear synthesis.',
    ].join('\n');
  }

  return [
    `[Roundtable] ${cleanTopic}`,
    'Analyze this topic from 3 distinct, complementary perspectives suited to the context in the conversation language, highlight key tradeoffs, and conclude with a clear synthesis.',
  ].join('\n');
}
