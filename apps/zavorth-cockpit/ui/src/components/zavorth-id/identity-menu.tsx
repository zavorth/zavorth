import { createMemo } from "solid-js";
import type { ZavorthIdStatusResult } from "../../lib/zavorth-id/types.ts";
import { projectGateway } from "../../lib/reactive/application.ts";
import { useApplication } from "../../lib/reactive/context.ts";
import {
  renderSidebarIdentityMenu as SidebarIdentityMenu,
  type SidebarIdentityMenuParams,
} from "../app-sidebar-identity-menu.tsx";
import {
  openClawIdMenuEntries,
  openClawIdMenuIdentity,
  openClawIdSignOutEntries,
  selectZavorthIdMenuValue,
} from "./account-menu.tsx";

/** The enabled-only account adapter; off renders the ordinary menu without this module. */
export function ZavorthIdIdentityMenu(props: SidebarIdentityMenuParams) {
  const context = useApplication();
  const gateway = projectGateway(context.gateway);
  const client = createMemo(() => {
    const snapshot = gateway.read().snapshot;
    return snapshot.phase === "connected" ? snapshot.client : null;
  });
  const status = createMemo(
    async () =>
      client()
        ?.request<ZavorthIdStatusResult>("zavorthId.status", {})
        .catch(() => null) ?? null,
    { loadingValue: null },
  );
  const extension = createMemo(() => {
    const current = status();
    if (!current || current.status.state === "off") {
      return undefined;
    }
    return {
      identity: openClawIdMenuIdentity(current),
      entries: openClawIdMenuEntries(current),
      signOut: openClawIdSignOutEntries(current),
      onSelect: (value: string) =>
        selectZavorthIdMenuValue(value, {
          status: status(),
          client: context.gateway.snapshot.client,
          basePath: props.basePath,
        }),
    };
  });
  return <SidebarIdentityMenu {...props} extension={extension()} />;
}
