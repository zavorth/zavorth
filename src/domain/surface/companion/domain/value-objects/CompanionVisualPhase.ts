/**
 * Visual lifecycle phases for the Zavorth Sovereign Floating Companion surface.
 * Represents the strict finite state machine for presentation and interaction.
 */
export type CompanionVisualPhase =
  | 'idle'
  | 'summoned_listening'
  | 'composing'
  | 'capturing_screen'
  | 'agent_thinking'
  | 'agent_responding_duplex'
  | 'completed'
  | 'error';

export const COMPANION_VISUAL_PHASES: readonly CompanionVisualPhase[] = [
  'idle',
  'summoned_listening',
  'composing',
  'capturing_screen',
  'agent_thinking',
  'agent_responding_duplex',
  'completed',
  'error',
] as const;

export function isValidCompanionPhase(candidate: string): candidate is CompanionVisualPhase {
  return (COMPANION_VISUAL_PHASES as readonly string[]).includes(candidate);
}
