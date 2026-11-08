import { defineSolidPage } from "../../app-route-types.tsx";

export const page = defineSolidPage("codex", () =>
  import("./codex-page.tsx").then((module) => module.CodexPage),
);
