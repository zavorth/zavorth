export interface JsonRpcRequest<TParams = Record<string, unknown>> {
  readonly jsonrpc: '2.0'
  readonly id: string | number
  readonly method: string
  readonly params?: TParams
}

export interface JsonRpcNotification<TParams = Record<string, unknown>> {
  readonly jsonrpc: '2.0'
  readonly method: string
  readonly params?: TParams
}

export interface JsonRpcErrorObject {
  readonly code: number
  readonly message: string
  readonly data?: unknown
}

export interface JsonRpcResponse<TResult = unknown> {
  readonly jsonrpc: '2.0'
  readonly id: string | number
  readonly result?: TResult
  readonly error?: JsonRpcErrorObject
}

export function isJsonRpcRequest(payload: unknown): payload is JsonRpcRequest {
  if (!payload || typeof payload !== 'object') return false
  const candidate = payload as Record<string, unknown>
  return candidate.jsonrpc === '2.0' && typeof candidate.method === 'string' && (typeof candidate.id === 'string' || typeof candidate.id === 'number')
}

export function isJsonRpcResponse(payload: unknown): payload is JsonRpcResponse {
  if (!payload || typeof payload !== 'object') return false
  const candidate = payload as Record<string, unknown>
  return candidate.jsonrpc === '2.0' && (typeof candidate.id === 'string' || typeof candidate.id === 'number') && ('result' in candidate || 'error' in candidate)
}

export function isJsonRpcNotification(payload: unknown): payload is JsonRpcNotification {
  if (!payload || typeof payload !== 'object') return false
  const candidate = payload as Record<string, unknown>
  return candidate.jsonrpc === '2.0' && typeof candidate.method === 'string' && !('id' in candidate)
}
