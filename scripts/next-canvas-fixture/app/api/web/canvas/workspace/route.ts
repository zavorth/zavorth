import { NextResponse } from 'next/server';

const snapshot = () => ({
  generatedAt: new Date().toISOString(),
  workspaceRoot: 'phase6-e2e',
  summary: { posture: 'healthy', entities: 2, locks: 0, approvals: 1, diagrams: 1 },
  policy: { projectionOnly: true, canonicalSource: 'control-planes', mutableActionsCreateMutationPlan: true },
  entities: [
    { id: 'canvas-e2e-node', kind: 'node', title: 'E2E Sandbox Node', summary: 'Governed Canvas node', status: 'healthy', position: { x: 40, y: 40, width: 260, height: 150 }, metadata: {}, attachments: [], actions: [] },
    { id: 'canvas-e2e-approval', kind: 'approval', title: 'E2E Approval', summary: 'Pending governed approval', status: 'waiting_approval', position: { x: 340, y: 40, width: 260, height: 150 }, metadata: { planId: 'canvas-e2e-plan' }, attachments: [], actions: [] },
  ],
  locks: [],
  history: [],
  diagrams: [{ id: 'canvas-e2e-diagram', title: 'E2E Flow', kind: 'flowchart', mermaid: 'graph TD; Canvas-->Sandbox;' }],
  sourceHealth: [{ plane: 'fixture', status: 'healthy', summary: 'Deterministic Canvas fixture', command: 'phase6-e2e' }],
  narrative: { headline: 'Canvas E2E', operatorSummary: 'Deterministic browser fixture', nextAction: 'Review the sandbox preview.' },
});

export async function GET() {
  return NextResponse.json({ ok: true, snapshot: snapshot() });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { action?: string };
  if (body.action === 'preview-code') {
    return NextResponse.json({ ok: true, result: { status: 'ready', summary: 'Sandbox envelope preview ready', details: ['networkPolicy=none', 'filesystem=temp-only'], mutationPlan: null } });
  }
  return NextResponse.json({ ok: true, result: { ok: true, snapshot: snapshot(), action: body.action || 'unknown' } });
}
