/**
 * Built-in STT Provider Configurations - Stub
 * 
 * This is a minimal stub for the built-in STT provider configurations.
 */

export interface SttProviderConfig {
  id: string;
  name: string;
  adapter: string;
  config: Record<string, unknown>;
}

export const builtinSttProviderConfigs: SttProviderConfig[] = [
  {
    id: 'whisper',
    name: 'OpenAI Whisper',
    adapter: 'whisper',
    config: { model: 'whisper-1' },
  },
  {
    id: 'deepgram',
    name: 'Deepgram Nova',
    adapter: 'deepgram',
    config: { model: 'nova-2' },
  },
  {
    id: 'assemblyai',
    name: 'AssemblyAI',
    adapter: 'assemblyai',
    config: { model: 'best' },
  },
];

export function getBuiltinSttProviderConfig(id: string): SttProviderConfig | undefined {
  return builtinSttProviderConfigs.find(c => c.id === id);
}