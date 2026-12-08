import { NextResponse } from 'next/server';
import { requireManagementAuth } from '@/lib/api/requireManagementAuth';
import { handleBackendKernelHttpRequest } from '../../../../../../domain/ecosystem/plugins/BackendKernelHttpHandler.js';

export const runtime = 'nodejs';

export async function GET(request: Request): Promise<NextResponse> {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  const result = handleBackendKernelHttpRequest('GET', '/api/plugins/kernel/health');
  return NextResponse.json(result.body, { status: result.status });
}
