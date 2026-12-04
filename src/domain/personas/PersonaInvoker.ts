export interface PersonaInvokeInput {
  readonly personaId: string;
  readonly prompt: string;
  readonly conversationId?: string | null;
}

export interface PersonaInvokeResult {
  readonly personaId: string;
  readonly output: string;
  readonly conversationId: string | null;
}

export interface PersonaInvoker {
  invoke(input: PersonaInvokeInput): Promise<PersonaInvokeResult>;
}
