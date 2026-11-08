import crypto from 'crypto';
import { ScreenCoordinates } from '../value-objects/ScreenCoordinates.js';
import { CompanionVisualPhase } from '../value-objects/CompanionVisualPhase.js';
import { CompanionAttachment } from '../entities/CompanionAttachment.js';
import { CompanionMessage } from '../entities/CompanionMessage.js';
import { CompanionSummonedEvent } from '../events/CompanionSummonedEvent.js';
import { CompanionVoiceStartedEvent } from '../events/CompanionVoiceStartedEvent.js';
import { CompanionTurnCompletedEvent } from '../events/CompanionTurnCompletedEvent.js';
import { CompanionDismissedEvent } from '../events/CompanionDismissedEvent.js';

export type CompanionDomainEvent =
  | CompanionSummonedEvent
  | CompanionVoiceStartedEvent
  | CompanionTurnCompletedEvent
  | CompanionDismissedEvent;

/**
 * Aggregate Root governing the lifecycle, state transitions, and attachments
 * for the Sovereign Floating Companion surface.
 */
export class CompanionSessionAggregate {
  private readonly id: string;
  private phase: CompanionVisualPhase;
  private coordinates: ScreenCoordinates;
  private currentPrompt: string;
  private attachments: CompanionAttachment[];
  private activeResponseText: string;
  private messages: CompanionMessage[];
  private lastErrorMessage: string | null;
  private domainEvents: CompanionDomainEvent[];

  constructor(id: string = crypto.randomUUID()) {
    this.id = id;
    this.phase = 'idle';
    this.coordinates = new ScreenCoordinates(0, 0);
    this.currentPrompt = '';
    this.attachments = [];
    this.activeResponseText = '';
    this.messages = [];
    this.lastErrorMessage = null;
    this.domainEvents = [];
  }

  public static createNew(id?: string): CompanionSessionAggregate {
    return new CompanionSessionAggregate(id);
  }

  // --- COMMAND METHODS (State Mutations) ---

  public summonInVoiceMode(coordinates: ScreenCoordinates): void {
    this.prepareSummon(coordinates, 'summoned_listening');
    this.domainEvents.push(new CompanionSummonedEvent(this.id, coordinates, 'voice'));
    this.domainEvents.push(new CompanionVoiceStartedEvent(this.id));
  }

  public summonInTextMode(coordinates: ScreenCoordinates): void {
    this.prepareSummon(coordinates, 'composing');
    this.domainEvents.push(new CompanionSummonedEvent(this.id, coordinates, 'text'));
  }

  public openComposer(): void {
    if (this.phase === 'idle') {
      throw new Error('Cannot open composer while companion is idle. Must be summoned first.');
    }
    this.phase = 'composing';
  }

  public attachScreenCapture(buffer: Buffer, thumbnailDataUrl?: string): void {
    const attachment = CompanionAttachment.createScreenCapture(buffer, thumbnailDataUrl);
    this.attachments.push(attachment);
    this.phase = 'composing';
  }

  public attachFile(fileName: string, mimeType: string, buffer: Buffer, thumbnailDataUrl?: string): void {
    const attachment = CompanionAttachment.createFileAttachment(fileName, mimeType, buffer, thumbnailDataUrl);
    this.attachments.push(attachment);
    this.phase = 'composing';
  }

  public removeAttachment(attachmentId: string): void {
    this.attachments = this.attachments.filter(a => a.id !== attachmentId);
  }

  public beginAgentExecution(prompt: string): void {
    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt && this.attachments.length === 0) {
      throw new Error('Cannot begin execution without prompt text or at least one attachment.');
    }

    this.currentPrompt = trimmedPrompt;
    this.activeResponseText = '';
    this.phase = 'agent_thinking';

    const userMessage = CompanionMessage.createUserMessage(this.currentPrompt, this.attachments);
    this.messages.push(userMessage);
  }

  public appendStreamingToken(token: string): void {
    this.phase = 'agent_responding_duplex';
    this.activeResponseText += token;
  }

  public completeTurn(): void {
    if (this.phase !== 'agent_responding_duplex' && this.phase !== 'agent_thinking') {
      throw new Error(`Cannot complete turn from current phase: ${this.phase}`);
    }

    this.phase = 'completed';
    const assistantMessage = CompanionMessage.createAssistantMessage(this.activeResponseText);
    this.messages.push(assistantMessage);

    this.domainEvents.push(
      new CompanionTurnCompletedEvent(
        this.id,
        this.currentPrompt,
        this.activeResponseText,
        this.attachments.length
      )
    );
  }

  public markError(message: string): void {
    this.lastErrorMessage = message;
    this.phase = 'error';
  }

  public dismiss(): void {
    this.phase = 'idle';
    this.attachments = [];
    this.currentPrompt = '';
    this.activeResponseText = '';
    this.domainEvents.push(new CompanionDismissedEvent(this.id));
  }

  // --- QUERY METHODS (Information Retrieval) ---

  public getId(): string {
    return this.id;
  }

  public getPhase(): CompanionVisualPhase {
    return this.phase;
  }

  public getCoordinates(): ScreenCoordinates {
    return this.coordinates;
  }

  public getCurrentPrompt(): string {
    return this.currentPrompt;
  }

  public getAttachments(): readonly CompanionAttachment[] {
    return Object.freeze([...this.attachments]);
  }

  public getActiveResponse(): string {
    return this.activeResponseText;
  }

  public getMessages(): readonly CompanionMessage[] {
    return Object.freeze([...this.messages]);
  }

  public getLastError(): string | null {
    return this.lastErrorMessage;
  }

  public pullDomainEvents(): readonly CompanionDomainEvent[] {
    const events = [...this.domainEvents];
    this.domainEvents = [];
    return Object.freeze(events);
  }

  // --- PRIVATE HELPERS ---

  private prepareSummon(coordinates: ScreenCoordinates, targetPhase: CompanionVisualPhase): void {
    this.coordinates = coordinates;
    this.phase = targetPhase;
    this.currentPrompt = '';
    this.activeResponseText = '';
    this.attachments = [];
    this.lastErrorMessage = null;
  }
}
