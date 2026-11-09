import type { JSX } from "solid-js";

export interface ProviderBrandIconProps {
  id: string;
  size?: number;
  class?: string;
}

export function SovereignProviderBrandIcon(props: ProviderBrandIconProps): JSX.Element {
  const s = () => props.size ?? 16;
  const id = () => props.id.toLowerCase();

  if (id().includes("google") || id().includes("gemini")) {
    // Google Gemini 4-Point Sparkle
    return (
      <svg width={s()} height={s()} viewBox="0 0 24 24" fill="none" class={props.class}>
        <path
          d="M12 2C12 7.52285 7.52285 12 2 12C7.52285 12 12 16.4771 12 22C12 16.4771 16.4771 12 22 12C16.4771 12 12 7.52285 12 2Z"
          fill="#e2e8f0"
        />
      </svg>
    );
  }

  if (id().includes("anthropic") || id().includes("claude")) {
    // Anthropic Claude Asterism
    return (
      <svg width={s()} height={s()} viewBox="0 0 24 24" fill="none" class={props.class}>
        <path
          d="M13.5 3L11 8.5L5.5 6L8 11.5L2.5 14L8.5 15L6 20.5L11.5 18L14 23.5L15 17.5L20.5 20L18 14.5L23.5 12L17.5 11L20 5.5L14.5 8L13.5 3Z"
          fill="#e2e8f0"
        />
      </svg>
    );
  }

  if (id().includes("openai") || id().includes("gpt")) {
    // OpenAI Spiral Glyph
    return (
      <svg width={s()} height={s()} viewBox="0 0 24 24" fill="none" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
        <path d="M12 2a4 4 0 0 0-4 4v1.5a4 4 0 0 0-2 3.46V12a4 4 0 0 0-2 3.46V17a4 4 0 0 0 4 4h1.5a4 4 0 0 0 3.46 2H12a4 4 0 0 0 4-4v-1.5a4 4 0 0 0 2-3.46V12a4 4 0 0 0 2-3.46V7a4 4 0 0 0-4-4h-1.5a4 4 0 0 0-3.46-2z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    );
  }

  if (id().includes("ollama")) {
    // Ollama Llama / Local
    return (
      <svg width={s()} height={s()} viewBox="0 0 24 24" fill="none" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
        <path d="M10 3h4v4h-4z" />
        <path d="M10 7v10a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V7" />
        <path d="M6 14h12v4a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3v-4z" />
        <circle cx="9" cy="11" r="1" fill="#e2e8f0" />
        <circle cx="15" cy="11" r="1" fill="#e2e8f0" />
      </svg>
    );
  }

  if (id().includes("openrouter")) {
    // OpenRouter Connected Hub
    return (
      <svg width={s()} height={s()} viewBox="0 0 24 24" fill="none" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
        <circle cx="6" cy="12" r="3" />
        <circle cx="18" cy="6" r="3" />
        <circle cx="18" cy="18" r="3" />
        <path d="M8.7 10.7l6.6-3.4M8.7 13.3l6.6 3.4" />
      </svg>
    );
  }

  if (id().includes("groq")) {
    // Groq Ultra Fast Lightning
    return (
      <svg width={s()} height={s()} viewBox="0 0 24 24" fill="none" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" fill="#e2e8f0" />
      </svg>
    );
  }

  if (id().includes("deepseek")) {
    // DeepSeek Whale Fin
    return (
      <svg width={s()} height={s()} viewBox="0 0 24 24" fill="none" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
        <path d="M3 13c3-3 7-4 11-1 3 2 6 2 7 1-1 4-4 7-8 7-5 0-8-3-10-7z" fill="#e2e8f0" />
        <circle cx="7" cy="11" r="1.2" fill="#0f1015" />
      </svg>
    );
  }

  if (id().includes("mistral")) {
    // Mistral AI
    return (
      <svg width={s()} height={s()} viewBox="0 0 24 24" fill="none" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
        <rect x="3" y="4" width="4" height="4" fill="#e2e8f0" />
        <rect x="17" y="4" width="4" height="4" fill="#e2e8f0" />
        <rect x="3" y="10" width="18" height="4" fill="#e2e8f0" />
        <rect x="3" y="16" width="4" height="4" fill="#e2e8f0" />
        <rect x="10" y="16" width="4" height="4" fill="#e2e8f0" />
        <rect x="17" y="16" width="4" height="4" fill="#e2e8f0" />
      </svg>
    );
  }

  if (id().includes("nvidia")) {
    // NVIDIA Eye
    return (
      <svg width={s()} height={s()} viewBox="0 0 24 24" fill="none" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
        <path d="M2 12c3-5 7-7 10-7s7 2 10 7c-3 5-7 7-10 7s-7-2-10-7z" />
        <circle cx="12" cy="12" r="3" fill="#e2e8f0" />
      </svg>
    );
  }

  if (id().includes("lm-studio") || id().includes("vllm") || id().includes("server") || id().includes("local")) {
    // Local Server / vLLM
    return (
      <svg width={s()} height={s()} viewBox="0 0 24 24" fill="none" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
        <rect x="2" y="2" width="20" height="8" rx="2" ry="2" />
        <rect x="2" y="14" width="20" height="8" rx="2" ry="2" />
        <line x1="6" y1="6" x2="6.01" y2="6" stroke-width="2.5" />
        <line x1="6" y1="18" x2="6.01" y2="18" stroke-width="2.5" />
      </svg>
    );
  }

  // Default Sovereign Engine / Custom Endpoint
  return (
    <svg width={s()} height={s()} viewBox="0 0 24 24" fill="none" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
      <path d="M12 2L2 22h20L12 2z" />
      <path d="M8 15h8" />
    </svg>
  );
}
