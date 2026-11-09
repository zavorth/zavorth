import { expectDefined } from "@zavorth/normalization-core";
import { afterEach, describe, expect, it } from "vitest";
import { cleanupSolid } from "../../../../test-helpers/mount-solid.ts";
import { initializeDreamingViewState as createDreamingViewState } from "../AgentDreamingService.ts";
import { AgentMemoryViewComponent as renderDreaming } from "../AgentMemoryViewComponent.tsx";
import {
  createDreamingViewPropertiesFixture as createDreamingViewProps,
  fullDreamingViewAccess,
  mountDreamingViewIntoContainer as renderDreamingView,
} from "./AgentMemoryTestSupport.ts";

const hasBrowserLayout = !navigator.userAgent.toLowerCase().includes("jsdom");
let host: HTMLDivElement | undefined;

afterEach(() => {
  cleanupSolid();
  host?.remove();
  host = undefined;
});

describe.skipIf(!hasBrowserLayout)("dream diary browser layout", () => {
  it("keeps the page's width at phone size with many diary dates and a long entry", async () => {
    host = document.createElement("div");
    host.style.width = "358px";
    document.body.append(host);

    const viewState = createDreamingViewState();
    const props: Parameters<typeof renderDreaming>[0] = createDreamingViewProps(viewState, {
      access: { ...fullDreamingViewAccess },
      dreamDiaryContent: [
        "# Dream Diary",
        ...Array.from(
          { length: 30 },
          (_, index) =>
            `---\n\n*October ${index + 1}, 2026, 3:00 AM*\n\n${"A long dream that keeps going ".repeat(20)}`,
        ),
      ].join("\n\n"),
      memoryWikiEnabled: false,
      onViewStateChange: (update) => {
        update(viewState);
        renderDreamingView(props, host!);
      },
    });
    renderDreamingView(props, host);

    const page = expectDefined(host.querySelector<HTMLElement>(".dreams-page"), "dreams page");
    expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);
    const dates = expectDefined(
      host.querySelector<HTMLElement>(".dreams-diary__dates"),
      "diary dates",
    );
    expect(dates.scrollWidth).toBeLessThanOrEqual(dates.clientWidth);
  });
});
