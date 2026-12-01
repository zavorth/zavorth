export type MarginaliaAuthor = 'user' | 'zavorth';

export type MarginaliaStatus = 'open' | 'applied' | 'rejected' | 'resolved';

export interface MarginaliaAnchor {
  readonly targetSelector: string;
  readonly elementTag: string;
  readonly textSnippet: string;
  readonly revision: number;
}

export interface MarginaliaProposal {
  readonly summary: string;
  readonly beforeHtml: string;
  readonly afterHtml: string;
  readonly rationale: string;
}

export interface MarginaliaNote {
  readonly id: string;
  readonly anchor: MarginaliaAnchor;
  readonly author: MarginaliaAuthor;
  readonly content: string;
  readonly proposal?: MarginaliaProposal;
  readonly status: MarginaliaStatus;
  readonly createdAt: string;
}
