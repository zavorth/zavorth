import React from 'react';
import {
  IconBrain,
  IconBrandOpenai,
  IconBrandGoogle,
  IconBrandGithubCopilot,
  IconFlame,
  IconTerminal2,
  IconBolt,
  IconEye,
  IconWorld,
  IconLayersSubtract,
  IconCpu,
} from '@tabler/icons-react';

export interface ProviderGlyphProps {
  readonly providerId: string;
  readonly providerName?: string;
  readonly size?: number;
  readonly className?: string;
}

export const ProviderGlyph: React.FC<ProviderGlyphProps> = ({
  providerId,
  providerName = '',
  size = 16,
  className = '',
}) => {
  const norm = (providerId || providerName).toLowerCase();

  // Anthropic / Claude
  if (norm.includes('anthropic') || norm.includes('claude')) {
    return <IconBrain size={size} className={className} aria-hidden="true" />;
  }

  // OpenAI / ChatGPT
  if (norm.includes('openai') || norm.includes('gpt') || norm.includes('chatgpt') || norm.includes('o3')) {
    return <IconBrandOpenai size={size} className={className} aria-hidden="true" />;
  }

  // Google / Gemini
  if (norm.includes('google') || norm.includes('gemini')) {
    return <IconBrandGoogle size={size} className={className} aria-hidden="true" />;
  }

  // GitHub / Copilot
  if (norm.includes('github') || norm.includes('copilot')) {
    return <IconBrandGithubCopilot size={size} className={className} aria-hidden="true" />;
  }

  // DeepSeek
  if (norm.includes('deepseek')) {
    return <IconFlame size={size} className={className} aria-hidden="true" />;
  }

  // Ollama
  if (norm.includes('ollama')) {
    return <IconTerminal2 size={size} className={className} aria-hidden="true" />;
  }

  // Groq
  if (norm.includes('groq')) {
    return <IconBolt size={size} className={className} aria-hidden="true" />;
  }

  // Nvidia
  if (norm.includes('nvidia')) {
    return <IconEye size={size} className={className} aria-hidden="true" />;
  }

  // OpenRouter
  if (norm.includes('openrouter')) {
    return <IconWorld size={size} className={className} aria-hidden="true" />;
  }

  // Mistral
  if (norm.includes('mistral')) {
    return <IconLayersSubtract size={size} className={className} aria-hidden="true" />;
  }

  // Default clean CPU mark
  return <IconCpu size={size} className={className} aria-hidden="true" />;
};
