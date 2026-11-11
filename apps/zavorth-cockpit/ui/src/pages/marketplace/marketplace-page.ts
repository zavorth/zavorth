import { MarketplaceView } from "@zavorth/ui";
import { createElement } from "react";
import { ReactIsland } from "../../components/solid/react-island.ts";
import { createMarketplaceOperations } from "../../app/marketplace-operations.ts";
import { useApplication } from "../../lib/reactive/context.ts";
import type { JSX } from "../../types/solid-elements.d.ts";

/**
 * The marketplace of the control UI.
 *
 * The view is the shared feature package; the entries and the mutations come
 * from the gateway's own registry, so the dashboard and the desktop show the
 * same catalogue and the same result of an install.
 */
export function MarketplacePage(): JSX.Element {
  const application = useApplication();
  const operations = createMarketplaceOperations(() => application.gateway.snapshot.client);

  return ReactIsland({
    class: "flex h-full min-h-0 w-full flex-col overflow-hidden",
    render: () => createElement(MarketplaceView, { operations, className: "flex-1 min-h-0" }),
  });
}
