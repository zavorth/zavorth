declare module 'openai' {
  export class OpenAI {
    constructor(options?: any);
    chat: any;
    models: any;
    embeddings: any;
    audio: any;
    images: any;
    beta: any;
    [key: string]: any;
  }

  export namespace OpenAI {
    export type ChatCompletion = any;
    export type ChatCompletionChunk = any;
    export type ChatCompletionMessageParam = any;
    export type ChatCompletionTool = any;
    export type ChatCompletionFunctionTool = any;
    export type ChatCompletionMessageToolCall = any;
    export type ChatCompletionContentPart = any;
    export type ChatCompletionContentPartText = any;
    export type ChatCompletionContentPartImage = any;
    export type ChatCompletionCreateParams = any;
    export type ChatCompletionCreateParamsNonStreaming = any;
    export type ChatCompletionCreateParamsStreaming = any;
    export type RequestOptions = any;
    export type APIError = any;
    export type ClientOptions = any;

    export namespace Chat {
      export type ChatCompletion = any;
      export type ChatCompletionChunk = any;
      export type ChatCompletionMessageParam = any;
      export type ChatCompletionSystemMessageParam = any;
      export type ChatCompletionUserMessageParam = any;
      export type ChatCompletionAssistantMessageParam = any;
      export type ChatCompletionToolMessageParam = any;
      export type ChatCompletionContentPart = any;

      export namespace Completions {
        export type ChatCompletion = any;
        export type ChatCompletionChunk = any;
        export type ChatCompletionCreateParams = any;
        export type ChatCompletionCreateParamsNonStreaming = any;
        export type ChatCompletionCreateParamsStreaming = any;
        export type ChatCompletionMessageParam = any;
        export type ChatCompletionTool = any;
        export type ChatCompletionFunctionTool = any;
        export type ChatCompletionMessageToolCall = any;
      }
    }

    export namespace Models {
      export type Model = any;
      export type ModelListResponse = any;
    }

    export namespace Embeddings {
      export type CreateEmbeddingResponse = any;
      export type EmbeddingCreateParams = any;
    }

    export namespace Audio {
      export namespace Transcriptions {
        export type Transcription = any;
        export type TranscriptionCreateParams = any;
      }
      export namespace Speech {
        export type SpeechCreateParams = any;
      }
    }

    export namespace Images {
      export type ImagesResponse = any;
      export type ImageGenerateParams = any;
    }
  }

  export default OpenAI;
}
