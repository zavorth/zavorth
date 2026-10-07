import path from 'node:path';
import type { ToolRegistry } from '../tools/ToolRegistry.js';
import type { ILlmProvider } from '../providers/ILlmProvider.js';
import { ImageGenerationTool } from '../tools/ImageGenerationTool.js';
import { MediaAnalysisTool } from '../tools/MediaAnalysisTool.js';
import { VideoGenerationTool } from '../tools/VideoGenerationTool.js';
import { ZavorthVoiceModeTool } from '../tools/ZavorthVoiceModeTool.js';
import { ZavorthTtsTool } from '../tools/ZavorthTtsTool.js';
import { ZavorthSttTool } from '../tools/ZavorthSttTool.js';
import { SttBackendRegistry } from '../adapters/speech/stt/SttBackendRegistry.js';
import { SttProviderPackLoader } from '../adapters/speech/stt/SttProviderPackLoader.js';
import { builtinSttProviderConfigs } from '../adapters/speech/stt/builtinSttProviderConfigs.js';
import { TtsBackendRegistry } from '../adapters/speech/tts/TtsBackendRegistry.js';
import { TtsProviderPackLoader } from '../adapters/speech/tts/TtsProviderPackLoader.js';
import { builtinTtsProviderConfigs } from '../adapters/speech/tts/builtinTtsProviderConfigs.js';
import { ImageGenFalTool } from '../services/plugins/ImageGenFalTool.js';
import { ImageGenComfyUITool } from '../services/plugins/ImageGenComfyUITool.js';
import { VideoGenRunwayTool } from '../services/plugins/VideoGenRunwayTool.js';
import { SpotifyPlayerTool } from '../services/plugins/SpotifyPlayerTool.js';
import { ZavorthChartGeneratorTool } from '../tools/ZavorthChartGeneratorTool.js';
import { DesignGenerateTool } from '../tools/DesignGenerateTool.js';
import { DesignCommentTool } from '../tools/DesignCommentTool.js';
import { DesignTweakTool } from '../tools/DesignTweakTool.js';
import { DesignDirectEditTool } from '../tools/DesignDirectEditTool.js';
import { DesignCritiqueTool } from '../tools/DesignCritiqueTool.js';
import { DesignShareTool } from '../tools/DesignShareTool.js';
import { DesignPreviewTool } from '../tools/DesignPreviewTool.js';
import { DesignTokenTool } from '../tools/DesignTokenTool.js';
import { SandboxServeTool } from '../tools/SandboxServeTool.js';
import { WebCaptureTool } from '../tools/WebCaptureTool.js';
import { getRuntimeCompositionRoot } from '../runtime/agent/RuntimeCompositionRoot.js';
import { config as runtimeConfig } from '../config/index.js';

export function registerMediaTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new ImageGenerationTool());
  toolRegistry.register(new MediaAnalysisTool());
  toolRegistry.register(new VideoGenerationTool());
  toolRegistry.register(new ZavorthVoiceModeTool());

  const ttsRegistry = new TtsBackendRegistry();
  for (const ttsConfig of builtinTtsProviderConfigs()) {
    ttsRegistry.registerConfig(ttsConfig);
  }
  const ttsPackLoader = new TtsProviderPackLoader(
    runtimeConfig.ttsProvidersDir || path.join(runtimeConfig.projectRoot || process.cwd(), 'tts-providers'),
  );
  for (const ttsConfig of ttsPackLoader.loadAll()) {
    ttsRegistry.registerConfig(ttsConfig);
  }
  toolRegistry.register(new ZavorthTtsTool({ registry: ttsRegistry }));

  const sttRegistry = new SttBackendRegistry();
  for (const sttConfig of builtinSttProviderConfigs()) {
    sttRegistry.registerConfig(sttConfig);
  }
  const sttPackLoader = new SttProviderPackLoader(
    runtimeConfig.sttProvidersDir || path.join(runtimeConfig.projectRoot || process.cwd(), 'stt-providers'),
  );
  for (const sttConfig of sttPackLoader.loadAll()) {
    sttRegistry.registerConfig(sttConfig);
  }
  toolRegistry.register(new ZavorthSttTool({ registry: sttRegistry }));

  toolRegistry.register(new ImageGenFalTool());
  toolRegistry.register(new ImageGenComfyUITool());
  toolRegistry.register(new VideoGenRunwayTool());
  toolRegistry.register(new SpotifyPlayerTool());
  toolRegistry.register(new ZavorthChartGeneratorTool());

  const studioLlmRuntime = getRuntimeCompositionRoot('bootstrap').getLlmRuntimeService();
  const studioLlmProvider: ILlmProvider = {
    name: 'zavorth-studio-llm-runtime',
    chat: (messages, tools, options) => {
      return studioLlmRuntime.chat(messages, tools, {
        modelName: options?.modelName,
        temperature: options?.temperature,
        maxTokens: options?.maxTokens,
        signal: options?.signal,
      });
    },
  };

  toolRegistry.register(new DesignGenerateTool({ llmProvider: studioLlmProvider }));
  toolRegistry.register(new DesignCommentTool({ llmProvider: studioLlmProvider }));
  toolRegistry.register(new DesignTweakTool());
  toolRegistry.register(new DesignDirectEditTool());
  toolRegistry.register(new DesignCritiqueTool());
  toolRegistry.register(new DesignShareTool());
  toolRegistry.register(new DesignPreviewTool());
  toolRegistry.register(new DesignTokenTool());
  toolRegistry.register(new SandboxServeTool());
  toolRegistry.register(new WebCaptureTool());
}
