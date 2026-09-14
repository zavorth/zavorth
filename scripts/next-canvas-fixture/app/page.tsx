import { CanvasSurface } from '../../../src/ai-gateway/app/(zavorthControl)/control/ZavorthControlSurfaces';

export default function FixturePage() {
  return <main data-e2e-canvas="true"><CanvasSurface panelProps={{ currentUser: 'phase6-e2e' }} /></main>;
}
