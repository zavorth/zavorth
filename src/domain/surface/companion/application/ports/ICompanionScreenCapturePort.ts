export interface ScreenCaptureResult {
  readonly buffer: Buffer;
  readonly thumbnailDataUrl?: string;
  readonly byteSize: number;
  readonly width: number;
  readonly height: number;
}

export interface ICompanionScreenCapturePort {
  captureActiveDisplay(): Promise<ScreenCaptureResult>;
}
