import { getCodexEntries, subscribeCodex } from "../../components/codex-dex.ts";
import { projectSource } from "./projection.ts";

export function projectCodex() {
  return projectSource(
    { read: getCodexEntries, subscribe: subscribeCodex },
    {
      read: (source) => source.read(),
      subscribe: (source, notify) => source.subscribe(notify),
      equality: "revision",
    },
  );
}
