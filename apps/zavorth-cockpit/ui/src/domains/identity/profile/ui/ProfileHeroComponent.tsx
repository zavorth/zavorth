import { Show } from "solid-js";
import type { AgentIdentityResult, AgentsListResult } from "../../../../api/types.ts";
import type { AuthenticatedUser } from "../../../../app/user-profile.ts";
import { AgentIdentityAvatar } from "../../../../components/solid/identity-avatar.tsx";
import { SettingsGroup } from "../../../../components/solid/settings-ui.tsx";
import { resolveAgentTextAvatar } from "../../../../lib/agents/display.ts";
import "../../../../components/solid/viewer-facepile.tsx";
import { resolveAgentAvatarUrl } from "../../../../lib/avatar.ts";
import { t } from "../../../../lib/reactive/i18n.ts";
import { themeBrandingProjection } from "../../../../lib/reactive/theme-branding.ts";

export interface SovereignProfileHeroProps {
  readonly user?: AuthenticatedUser | null;
  readonly row: AgentsListResult["agents"][number];
  readonly identity: AgentIdentityResult | null | undefined;
}

export function ProfileHero(props: SovereignProfileHeroProps) {
  const brandingSettings = themeBrandingProjection;

  const agentAvatarConfiguration = () => ({
    id: props.row.id,
    name: resolvedDisplayName(),
    avatar: resolveAgentAvatarUrl(props.row, props.identity),
    textAvatar: resolveAgentTextAvatar(props.row, props.identity),
  });

  const resolvedDisplayName = () =>
    props.user
      ? props.user.name?.trim() || props.user.email || t("nav.owner")
      : props.identity?.name?.trim() ||
        props.row.identity?.name?.trim() ||
        props.row.name?.trim() ||
        props.row.id;

  const resolvedHandle = () => (props.user ? props.user.email : `@${props.row.id}`);

  return (
    <SettingsGroup>
      <section class="profile-hero">
        <div class="profile-hero__avatar">
          <Show when={props.user} fallback={<AgentIdentityAvatar agent={agentAvatarConfiguration()} />}>
            {(authenticatedUser) => (
              <zavorth-viewer-avatar
                prop:user={{ ...authenticatedUser(), name: resolvedDisplayName(), watchedSessions: [] }}
                variant="profile"
              />
            )}
          </Show>
        </div>
        <div class="profile-hero__name">{resolvedDisplayName()}</div>
        <div class="profile-hero__handle">
          <Show when={resolvedHandle()}>
            <span class="profile-hero__email">{resolvedHandle()}</span>
          </Show>
          <span class="profile-hero__badge">{brandingSettings.read().brandName}</span>
        </div>
      </section>
    </SettingsGroup>
  );
}
