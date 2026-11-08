// Declares extension points for agent session type augmentation.
export type ZavorthAgentSessionSkillSourceAugmentation = never;

declare module "zavorth/plugin-sdk/agent-sessions" {
  interface Skill {
    // Zavorth relies on the source identifier returned by skill loaders.
    source: string;
  }
}
