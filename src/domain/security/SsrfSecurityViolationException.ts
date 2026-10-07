export interface SsrfSecurityViolationDetails {
  readonly url: string;
  readonly reason: string;
  readonly blockedHost?: string;
  readonly resolvedIp?: string;
}

export class SsrfSecurityViolationException extends Error {
  public readonly url: string;
  public readonly reason: string;
  public readonly blockedHost?: string;
  public readonly resolvedIp?: string;

  public constructor(details: SsrfSecurityViolationDetails) {
    super(`SSRF Security Violation: ${details.reason} for target "${details.url}"`);
    this.name = 'SsrfSecurityViolationException';
    this.url = details.url;
    this.reason = details.reason;
    this.blockedHost = details.blockedHost;
    this.resolvedIp = details.resolvedIp;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
