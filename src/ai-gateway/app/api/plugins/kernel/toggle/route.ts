import { NextResponse } from 'next/server';
import { requireManagementAuth } from '@/lib/api/requireManagementAuth';
import { handleBackendKernelHttpRequest } from '../../../../../../domain/ecosystem/plugins/BackendKernelHttpHandler.js';

export const runtime = 'nodejs';

export async function POST(request: Request): Promise<NextResponse> {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'INVALID_JSON_BODY' }, { status: 400 });
  }

  const result = handleBackendKernelHttpRequest('POST', '/api/plugins/kernel/toggle', body);
  return NextResponse.json(result.body, { status: result.status });
}
