import { CanvasSurface } from "../../(zavorthControl)/control/ZavorthControlSurfaces";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default function E2ECanvasPage() {
  if (process.env.ZAVORTH_E2E !== "1") {
    return <main><h1>Not found</h1></main>;
  }
  return (
    <main id="main-content" data-e2e-canvas="true">
      <CanvasSurface panelProps={{ currentUser: "phase6-e2e" }} />
    </main>
  );
}
