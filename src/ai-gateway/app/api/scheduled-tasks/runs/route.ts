import { NextResponse } from 'next/server';
import { requireManagementAuth } from '@/lib/api/requireManagementAuth';

async function loadRunRepository() {
  const { Database } = await import('../../../../../shared/infrastructure/storage/Database.js');
  const { SchedulerRunRepository } = await import('../../../../../shared/infrastructure/storage/SchedulerRunRepository.js');
  const db = await Database.getInstance();
  return new SchedulerRunRepository(db);
}

export async function GET(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;
  const runRepository = await loadRunRepository();
  const url = new URL(request.url);
  const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit') || 100)));
  const jobId = url.searchParams.get('jobId') || undefined;
  return NextResponse.json({
    runs: runRepository.listRuns(jobId, limit),
    metrics: runRepository.summarizeRuns(),
  });
}
