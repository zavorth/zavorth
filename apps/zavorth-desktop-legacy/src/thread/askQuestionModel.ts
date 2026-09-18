export interface AskQuestionOption {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
}

export interface AskQuestionModel {
  readonly id: string;
  readonly question: string;
  readonly options: AskQuestionOption[];
  readonly isMultiSelect?: boolean;
  readonly allowWriteIn?: boolean;
  readonly allowSkip?: boolean;
  readonly timeoutSeconds?: number;
  readonly answer?: AskQuestionAnswer | null;
}

export interface AskQuestionAnswer {
  readonly questionId: string;
  readonly selectedOptionIds: string[];
  readonly writeInText?: string;
  readonly skipped: boolean;
  readonly answeredAt: string;
}
