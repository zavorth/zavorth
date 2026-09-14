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
