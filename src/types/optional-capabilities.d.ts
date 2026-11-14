declare module "msedge-tts" {
  export class MsEdgeTTS {
    setMetadata(voiceName: string, format: string): Promise<void>;
    toStream(text: string): { audioStream: NodeJS.ReadableStream };
    close(): void;
  }
}

declare module "onnxruntime-node" {
  export const InferenceSession: new (
    modelPath: string,
    options?: Record<string, unknown>,
  ) => {
    run(feeds: Record<string, unknown>): Promise<Record<string, { data: Float32Array | number[] }>>;
  };
}

/**
 * Optional desktop-screen capture. The RFB client and the JPEG encoder are
 * loaded on demand, so a host without them degrades to "no desktop screen"
 * instead of failing to boot.
 */
declare module "rfb2" {
  export type RfbRectangle = {
    x: number;
    y: number;
    width: number;
    height: number;
    encoding: number;
    data: Buffer;
  };

  export default class RFB {
    constructor(options: {
      host: string;
      port: number;
      password?: string;
      encrypt?: boolean;
    });
    on(event: "connect", listener: () => void): this;
    on(event: "error", listener: (error: Error) => void): this;
    on(event: "framebuffer", listener: (width: number, height: number) => void): this;
    on(event: "rect", listener: (rect: RfbRectangle) => void): this;
    requestRedraw(rect: { x: number; y: number; width: number; height: number }): void;
    sendPointerEvent(x: number, y: number, buttonMask: number): void;
    sendKeyEvent(keysym: number, isDown: boolean): void;
    close(): void;
  }
}

declare module "jpeg-js" {
  export type EncodedJpeg = {
    data: Buffer;
    width: number;
    height: number;
  };

  export function encode(
    rawImageData: { data: Buffer; width: number; height: number },
    quality: number,
  ): EncodedJpeg;
}
