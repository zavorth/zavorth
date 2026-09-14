import { NextResponse } from 'next/server';
import { requireManagementAuth } from '@/lib/api/requireManagementAuth';

async function scheduler() {
  const { Database } = await import('../../../../../storage/Database.js');
  const { SchedulerRepository } = await import('../../../../../storage/SchedulerRepository.js');
  const { SchedulerService } = await import('../../../../../services/SchedulerService.js');
  const db = await Database.getInstance();
  return new SchedulerService(new SchedulerRepository(db));
}

export async function GET(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;
  const service = await scheduler();
  const url = new URL(request.url);
  const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit') || 100)));
  const jobId = url.searchParams.get('jobId') || undefined;
  const store = service as unknown as {
    getStore(): { listRuns(jobId?: string, limit?: number): unknown[] };
    getMetrics(): unknown;
  };
  return NextResponse.json({ runs: store.getStore().listRuns(jobId, limit), metrics: store.getMetrics() });
}
