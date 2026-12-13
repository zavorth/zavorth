import path from 'node:path';
import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { ImageGenerationTool } from '../domain/ecosystem/tools/ImageGenerationTool.js';
import { MediaAnalysisTool } from '../domain/ecosystem/tools/MediaAnalysisTool.js';
import { VideoGenerationTool } from '../domain/ecosystem/tools/VideoGenerationTool.js';
import { ZavorthVoiceModeTool } from '../domain/ecosystem/tools/ZavorthVoiceModeTool.js';
import { ZavorthTtsTool } from '../domain/ecosystem/tools/ZavorthTtsTool.js';
import { ZavorthSttTool } from '../domain/ecosystem/tools/ZavorthSttTool.js';
import { SttBackendRegistry } from '../domain/channels/infrastructure/adapters/speech/stt/SttBackendRegistry.js';
import { SttProviderPackLoader } from '../domain/channels/infrastructure/adapters/speech/stt/SttProviderPackLoader.js';
import { builtinSttProviderConfigs } from '../domain/channels/infrastructure/adapters/speech/stt/builtinSttProviderConfigs.js';
import { TtsBackendRegistry } from '../domain/channels/infrastructure/adapters/speech/tts/TtsBackendRegistry.js';
import { TtsProviderPackLoader } from '../domain/channels/infrastructure/adapters/speech/tts/TtsProviderPackLoader.js';
import { builtinTtsProviderConfigs } from '../domain/channels/infrastructure/adapters/speech/tts/builtinTtsProviderConfigs.js';
import { ImageGenFalTool } from '../domain/channels/media/ImageGenFalTool.js';
import { ImageGenComfyUITool } from '../domain/channels/media/ImageGenComfyUITool.js';
import { VideoGenRunwayTool } from '../domain/channels/media/VideoGenRunwayTool.js';
import { SpotifyPlayerTool } from '../domain/ecosystem/tools/SpotifyPlayerTool.js';
import { ZavorthChartGeneratorTool } from '../domain/ecosystem/tools/ZavorthChartGeneratorTool.js';
import { VisualArtifactTool } from '../domain/ecosystem/tools/VisualArtifactTool.js';
import { ZavorthVideoDetectiveTool } from '../domain/ecosystem/tools/ZavorthVideoDetectiveTool.js';
import { SandboxServeTool } from '../domain/ecosystem/tools/SandboxServeTool.js';
import { WebCaptureTool } from '../domain/ecosystem/tools/WebCaptureTool.js';
import { registerDesignTools } from './bootstrapToolRuntime.Media.Design.js';
import { config as runtimeConfig } from '../shared/config/index.js';
import { adapterFabric } from '../domain/providers/infrastructure/fabric/AdapterFabricRegistry.js';
import {
  absorbMediaGenerationAdapters,
  absorbSpeechSynthesisAdapters,
  absorbSpeechTranscriptionAdapters,
} from '../domain/providers/infrastructure/fabric/AdapterFabricAbsorption.js';
import { buildDefaultMediaGenerationAdapters } from '../domain/channels/application/MediaGenerationService.js';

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
  absorbSpeechSynthesisAdapters(adapterFabric, ttsRegistry.list());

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
  absorbSpeechTranscriptionAdapters(adapterFabric, sttRegistry.list());

  toolRegistry.register(new ImageGenFalTool());
  toolRegistry.register(new ImageGenComfyUITool());
  toolRegistry.register(new VideoGenRunwayTool());
  toolRegistry.register(new SpotifyPlayerTool());
  toolRegistry.register(new ZavorthChartGeneratorTool());
  toolRegistry.register(new VisualArtifactTool());
  toolRegistry.register(new ZavorthVideoDetectiveTool());

  // Default & env-configured image/video adapters join the Fabric index.
  absorbMediaGenerationAdapters(adapterFabric, buildDefaultMediaGenerationAdapters());

  registerDesignTools(toolRegistry);
  toolRegistry.register(new SandboxServeTool());
  toolRegistry.register(new WebCaptureTool());
}
