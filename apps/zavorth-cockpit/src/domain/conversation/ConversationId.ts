export type ConversationIdString = string & { readonly __brand: unique symbol };

export class ConversationId {
  private constructor(public readonly value: ConversationIdString) {}

  public static create(rawId?: string): ConversationId {
    if (rawId && rawId.trim().length > 0) {
      return new ConversationId(rawId.trim() as ConversationIdString);
    }
    const generated = `sess_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 8)}`;
    return new ConversationId(generated as ConversationIdString);
  }

  public equals(other: ConversationId): boolean {
    return this.value === other.value;
  }

  public toString(): string {
    return this.value;
  }
}
