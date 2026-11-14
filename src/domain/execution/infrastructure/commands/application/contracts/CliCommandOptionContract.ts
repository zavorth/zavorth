/**
 * Option bags for the CLI commands the command catalog dispatches to.
 *
 * These live on the domain side because two layers speak about them: the
 * command catalog builds the option object before it hands the call to the
 * command, and the command itself reads it. The catalog loads the command
 * lazily so a deployment without the CLI commands degrades to the honest
 * "command unavailable" answer, which means it cannot import the command
 * module for the type either — the contract is the shared ground.
 */

/** Options of the `posture` command: which posture profile to evaluate. */
export type ZavorthCliPostureOptions = {
  json?: boolean;
  profileId?: string;
  autonomyLevel?: 'conservative' | 'balanced' | 'advanced' | 'business' | 'owner';
  riskBudgetMode?: 'observer' | 'operator' | 'autopilot';
  workspace?: string;
};

/** Options of the `agent.harness` command: which external agent to onboard. */
export type ZavorthCliAgentOnboardingOptions = {
  json?: boolean;
  cwd?: string;
};
