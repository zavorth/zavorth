export type DiscordBootPolicyInput = {
  requiredOnBoot: boolean;
  nativeTokenConfigured: boolean;
  bridgeConfigured: boolean;
};

export class DiscordBootPolicyService {
  public assertConfiguration(input: DiscordBootPolicyInput): void {
    if (!input.requiredOnBoot) {
      return;
    }

    if (!input.nativeTokenConfigured && !input.bridgeConfigured) {
      throw new Error(
        'Discord is marked as required on boot, but no transport was configured. Set DISCORD_BOT_TOKEN or enable the Discord bridge.',
      );
    }
  }

  public shouldFailClosed(input: DiscordBootPolicyInput): boolean {
    return input.requiredOnBoot;
  }
}
