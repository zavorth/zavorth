import { ControlPageAssets, ControlPageScripts } from "./ControlPageAssets";
import { ZavorthControlShell } from "./ZavorthControlShell";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const ControlPageClient = "ControlPageClient";

export default function ControlPage() {
  return (
    <>
      <ControlPageAssets />
      <ZavorthControlShell />
      <ControlPageScripts />
    </>
  );
}
