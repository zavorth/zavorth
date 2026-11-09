export interface HeaderSettableRequest {
  setHeader(name: string, value: string): void
}

export class OAuthNetworkProtocolHelper {
  public static serializePayload(payload: unknown): Buffer | undefined {
    if (payload === undefined) {
      return undefined
    }
    return Buffer.from(JSON.stringify(payload))
  }

  public static applyStandardJsonHeaders(targetRequest: HeaderSettableRequest): void {
    targetRequest.setHeader('Content-Type', 'application/json')
  }
}

export function serializeJsonBody(body: unknown): Buffer | undefined {
  return OAuthNetworkProtocolHelper.serializePayload(body)
}

export function setJsonRequestHeaders(request: HeaderSettableRequest): void {
  OAuthNetworkProtocolHelper.applyStandardJsonHeaders(request)
}
