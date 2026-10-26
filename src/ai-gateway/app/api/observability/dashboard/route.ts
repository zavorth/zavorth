import { NextResponse } from 'next/server';
import { requireManagementAuth } from '@/lib/api/requireManagementAuth';

export async function GET(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;
  const url = new URL(request.url);
  const hours = Math.min(168, Math.max(1, Number(url.searchParams.get('hours') || 24)));
  const { Database } = await import('../../../../../shared/infrastructure/storage/Database.js');
  const db = await Database.getInstance();
  const metrics = db.getRawDb().prepare(`
    SELECT provider, COUNT(*) AS requests,
      SUM(CASE WHEN status >= 200 AND status < 300 THEN 1 ELSE 0 END) AS successes,
      AVG(duration) AS avgLatencyMs
    FROM call_logs
    WHERE timestamp >= datetime('now', ?)
    GROUP BY provider
    ORDER BY requests DESC
  `).all(`-${hours} hours`) as Array<Record<string, unknown>>;
  return NextResponse.json({
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    windowHours: hours,
    metrics,
    source: 'call_logs',
    available: metrics.length > 0,
  });
}
