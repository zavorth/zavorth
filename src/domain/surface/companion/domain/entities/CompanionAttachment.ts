import crypto from 'crypto';

export type AttachmentKind = 'screen_capture' | 'file';

export interface CompanionAttachmentProperties {
  readonly id: string;
  readonly kind: AttachmentKind;
  readonly mimeType: string;
  readonly byteSize: number;
  readonly buffer: Buffer;
  readonly thumbnailDataUrl?: string;
  readonly fileName?: string;
  readonly createdAt: string;
}

/**
 * Domain entity representing an in-memory multimodal artifact attached to a companion prompt.
 */
export class CompanionAttachment {
  public readonly id: string;
  public readonly kind: AttachmentKind;
  public readonly mimeType: string;
  public readonly byteSize: number;
  public readonly buffer: Buffer;
  public readonly thumbnailDataUrl?: string;
  public readonly fileName?: string;
  public readonly createdAt: string;

  constructor(properties: CompanionAttachmentProperties) {
    if (!properties.id || !properties.id.trim()) {
      throw new Error('Attachment id must not be empty.');
    }
    if (!properties.buffer || properties.buffer.length === 0) {
      throw new Error('Attachment buffer must contain valid non-empty data.');
    }
    if (!properties.mimeType || !properties.mimeType.trim()) {
      throw new Error('Attachment mimeType must be specified.');
    }

    this.id = properties.id;
    this.kind = properties.kind;
    this.mimeType = properties.mimeType;
    this.byteSize = properties.byteSize > 0 ? properties.byteSize : properties.buffer.length;
    this.buffer = properties.buffer;
    this.thumbnailDataUrl = properties.thumbnailDataUrl;
    this.fileName = properties.fileName;
    this.createdAt = properties.createdAt || new Date().toISOString();

    Object.freeze(this);
  }

  public static createScreenCapture(buffer: Buffer, thumbnailDataUrl?: string): CompanionAttachment {
    return new CompanionAttachment({
      id: crypto.randomUUID(),
      kind: 'screen_capture',
      mimeType: 'image/png',
      byteSize: buffer.length,
      buffer,
      thumbnailDataUrl,
      fileName: 'screen_capture.png',
      createdAt: new Date().toISOString(),
    });
  }

  public static createFileAttachment(
    fileName: string,
    mimeType: string,
    buffer: Buffer,
    thumbnailDataUrl?: string
  ): CompanionAttachment {
    return new CompanionAttachment({
      id: crypto.randomUUID(),
      kind: 'file',
      mimeType,
      byteSize: buffer.length,
      buffer,
      thumbnailDataUrl,
      fileName,
      createdAt: new Date().toISOString(),
    });
  }
}
