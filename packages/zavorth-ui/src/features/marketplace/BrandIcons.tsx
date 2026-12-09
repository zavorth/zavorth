import React from 'react';
import type { ReactElement } from 'react';
import {
  IconBrain,
  IconBrowser,
  IconCode,
  IconCpu,
  IconDatabase,
  IconHash,
  IconMail,
  IconMessage2,
  IconNetwork,
  IconPhoneCall,
  IconPuzzle,
  IconSearch,
  IconShieldCheck,
  IconSparkles,
  IconTerminal2,
  IconTopologyStar3,
} from '@tabler/icons-react';
import {
  si1password,
  siCloudflare,
  siDiscord,
  siFigma,
  siGithub,
  siGmail,
  siGooglecalendar,
  siGooglechat,
  siGooglechrome,
  siGoogledrive,
  siHomeassistant,
  siImessage,
  siInstagram,
  siLine,
  siLinear,
  siMatrix,
  siMattermost,
  siNextcloud,
  siNotion,
  siNtfy,
  siObsidian,
  siPostgresql,
  siPosthog,
  siQq,
  siSentry,
  siSignal,
  siSqlite,
  siStripe,
  siSupabase,
  siSynology,
  siTelegram,
  siTwitch,
  siWechat,
  siWhatsapp,
  siX,
  siZalo,
  siZoom,
  type SimpleIcon,
} from 'simple-icons';

import anthropicSvg from '@lobehub/icons-static-svg/icons/anthropic.svg';
import awsColorSvg from '@lobehub/icons-static-svg/icons/aws-color.svg';
import azureColorSvg from '@lobehub/icons-static-svg/icons/azure-color.svg';
import bedrockColorSvg from '@lobehub/icons-static-svg/icons/bedrock-color.svg';
import cerebrasColorSvg from '@lobehub/icons-static-svg/icons/cerebras-color.svg';
import chutesSvg from '@lobehub/icons-static-svg/icons/chutes.svg';
import claudeColorSvg from '@lobehub/icons-static-svg/icons/claude-color.svg';
import cohereColorSvg from '@lobehub/icons-static-svg/icons/cohere-color.svg';
import comfyuiColorSvg from '@lobehub/icons-static-svg/icons/comfyui-color.svg';
import deepinfraColorSvg from '@lobehub/icons-static-svg/icons/deepinfra-color.svg';
import deepseekColorSvg from '@lobehub/icons-static-svg/icons/deepseek-color.svg';
import elevenlabsSvg from '@lobehub/icons-static-svg/icons/elevenlabs.svg';
import falColorSvg from '@lobehub/icons-static-svg/icons/fal-color.svg';
import fireworksColorSvg from '@lobehub/icons-static-svg/icons/fireworks-color.svg';
import geminiColorSvg from '@lobehub/icons-static-svg/icons/gemini-color.svg';
import googleColorSvg from '@lobehub/icons-static-svg/icons/google-color.svg';
import grokSvg from '@lobehub/icons-static-svg/icons/grok.svg';
import groqSvg from '@lobehub/icons-static-svg/icons/groq.svg';
import huggingfaceColorSvg from '@lobehub/icons-static-svg/icons/huggingface-color.svg';
import hunyuanColorSvg from '@lobehub/icons-static-svg/icons/hunyuan-color.svg';
import kimiColorSvg from '@lobehub/icons-static-svg/icons/kimi-color.svg';
import lmstudioSvg from '@lobehub/icons-static-svg/icons/lmstudio.svg';
import metaColorSvg from '@lobehub/icons-static-svg/icons/meta-color.svg';
import microsoftColorSvg from '@lobehub/icons-static-svg/icons/microsoft-color.svg';
import minimaxColorSvg from '@lobehub/icons-static-svg/icons/minimax-color.svg';
import mistralColorSvg from '@lobehub/icons-static-svg/icons/mistral-color.svg';
import moonshotSvg from '@lobehub/icons-static-svg/icons/moonshot.svg';
import nvidiaColorSvg from '@lobehub/icons-static-svg/icons/nvidia-color.svg';
import ollamaSvg from '@lobehub/icons-static-svg/icons/ollama.svg';
import openaiSvg from '@lobehub/icons-static-svg/icons/openai.svg';
import opencodeSvg from '@lobehub/icons-static-svg/icons/opencode.svg';
import openrouterColorSvg from '@lobehub/icons-static-svg/icons/openrouter-color.svg';
import perplexityColorSvg from '@lobehub/icons-static-svg/icons/perplexity-color.svg';
import qwenColorSvg from '@lobehub/icons-static-svg/icons/qwen-color.svg';
import runwaySvg from '@lobehub/icons-static-svg/icons/runway.svg';
import sambanovaColorSvg from '@lobehub/icons-static-svg/icons/sambanova-color.svg';
import togetherColorSvg from '@lobehub/icons-static-svg/icons/together-color.svg';
import vercelSvg from '@lobehub/icons-static-svg/icons/vercel.svg';
import vertexaiColorSvg from '@lobehub/icons-static-svg/icons/vertexai-color.svg';
import vllmColorSvg from '@lobehub/icons-static-svg/icons/vllm-color.svg';
import xaiSvg from '@lobehub/icons-static-svg/icons/xai.svg';
import zhipuColorSvg from '@lobehub/icons-static-svg/icons/zhipu-color.svg';

/**
 * Unified 2026 Brand & Provider Icon Registry.
 *
 * Three actively maintained open-source icon libraries power the entire catalog:
 *  1. `simple-icons` (v16) — official product & messaging channel brand paths + colors.
 *  2. `@lobehub/icons-static-svg` — official 2026 AI provider & LLM brand logos.
 *  3. `@tabler/icons-react` — clean, minimal stroke icons in a unified neutral surface
 *     for any capability, skill, or tool without a third-party brand logo.
 */

const ON_BRAND_GLYPH = '#ffffff';

export interface BrandMark {
  /** Brand surface background, or undefined when rendered in the minimal Operations tile style. */
  readonly surface?: string;
  /** True when rendered in the clean neutral Operations/Portals tile style (`bg-zv-raised`). */
  readonly minimal?: boolean;
  /** The glyph rendered inside the tile. */
  readonly glyph: (size: number) => ReactElement;
}

interface BrandEntry {
  readonly keywords: readonly string[];
  readonly mark: BrandMark;
}

function simpleIconMark(
  icon: SimpleIcon,
  options?: {
    readonly surface?: string;
    readonly fill?: string;
    readonly scale?: number;
  },
): BrandMark {
  const surface = options?.surface ?? `#${icon.hex}`;
  const fill = options?.fill ?? ON_BRAND_GLYPH;
  const scale = options?.scale ?? 0.56;
  return {
    surface,
    glyph: (size) => (
      <svg
        width={Math.round(size * scale)}
        height={Math.round(size * scale)}
        viewBox="0 0 24 24"
        fill={fill}
        aria-hidden="true"
      >
        <path d={icon.path} />
      </svg>
    ),
  };
}

function lobeIconMark(
  src: string,
  options?: {
    readonly surface?: string;
    readonly invertOnDark?: boolean;
    readonly scale?: number;
  },
): BrandMark {
  const scale = options?.scale ?? 0.62;
  const invert = options?.invertOnDark ?? false;
  return {
    surface: options?.surface ?? '#18181c',
    glyph: (size) => (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        width={Math.round(size * scale)}
        height={Math.round(size * scale)}
        className={invert ? 'object-contain select-none invert' : 'object-contain select-none'}
        draggable={false}
      />
    ),
  };
}

function minimalTablerMark(
  renderIcon: (iconSize: number) => ReactElement,
): BrandMark {
  return {
    minimal: true,
    glyph: (size) => renderIcon(Math.round(size * 0.52)),
  };
}

const BRAND_MARKS: readonly BrandEntry[] = [
  // ── Messaging Channels & Meetings (simple-icons v16 + official multicolor marks) ──
  {
    keywords: ['telegram'],
    mark: simpleIconMark(siTelegram),
  },
  {
    keywords: ['discord'],
    mark: simpleIconMark(siDiscord),
  },
  {
    keywords: ['whatsapp'],
    mark: simpleIconMark(siWhatsapp),
  },
  {
    keywords: ['instagram'],
    mark: simpleIconMark(siInstagram, {
      surface:
        'radial-gradient(circle at 30% 107%, #fdf497 0%, #fdf497 5%, #fd5949 45%, #d6249f 60%, #285AEB 90%)',
      scale: 0.58,
    }),
  },
  {
    keywords: ['imessage'],
    mark: simpleIconMark(siImessage, {
      surface: 'linear-gradient(135deg, #34C759 0%, #248A3D 100%)',
    }),
  },
  {
    keywords: ['signal'],
    mark: simpleIconMark(siSignal),
  },
  {
    keywords: ['slack'],
    mark: {
      surface: '#4A154B',
      glyph: (size) => (
        <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zm1.271 0a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313z" fill="#E01E5A" />
          <path d="M8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zm0 1.271a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312z" fill="#36C5F0" />
          <path d="M18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zm-1.269 0a2.528 2.528 0 0 1-2.522 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.522 2.522v6.312z" fill="#2EB67D" />
          <path d="M15.165 18.956a2.528 2.528 0 0 1 2.522 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zm0-1.269a2.527 2.527 0 0 1-2.52-2.522 2.528 2.528 0 0 1 2.52-2.522h6.313A2.528 2.528 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.522h-6.313z" fill="#ECB22E" />
        </svg>
      ),
    },
  },
  {
    keywords: ['google-meet', 'googlemeet', 'gmeet'],
    mark: {
      surface: '#FFFFFF',
      glyph: (size) => (
        <svg width={size * 0.66} height={size * 0.66} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M14.5 11.2v-3.7c0-.83-.67-1.5-1.5-1.5H4.5C3.67 6 3 6.67 3 7.5v9c0 .83.67 1.5 1.5 1.5H13c.83 0 1.5-.67 1.5-1.5v-3.7l4.6 3.7c.64.51 1.6.05 1.6-.77V8.27c0-.82-.96-1.28-1.6-.77l-4.6 3.7z" fill="#00AC47" />
          <path d="M14.5 12v4.5c0 .83-.67 1.5-1.5 1.5H7.5v-6h7z" fill="#00832D" />
          <path d="M3 7.5C3 6.67 3.67 6 4.5 6H9v4.5H3V7.5z" fill="#EA4335" />
          <path d="M9 6h4c.83 0 1.5.67 1.5 1.5V12H9V6z" fill="#FFBA00" />
          <path d="M3 10.5h6V18H4.5C3.67 18 3 17.33 3 16.5v-6z" fill="#2684FC" />
        </svg>
      ),
    },
  },
  {
    keywords: ['zoom-meetings', 'zoom'],
    mark: simpleIconMark(siZoom, {
      surface: 'linear-gradient(135deg, #2D8CFF 0%, #0B5CFF 100%)',
      scale: 0.62,
    }),
  },
  {
    keywords: ['teams'],
    mark: {
      surface: 'linear-gradient(135deg, #5059C9 0%, #3E45A6 100%)',
      glyph: (size) => (
        <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M19.2 6.5a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zm-6.7.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm8.3 2h-3.1c.2.5.3 1.1.3 1.7v4.8c0 1-.4 1.9-1 2.6h3.8c.7 0 1.2-.5 1.2-1.2v-6.7c0-.7-.5-1.2-1.2-1.2zM5.2 6.2A2.2 2.2 0 1 0 3 4a2.2 2.2 0 0 0 2.2 2.2zM14.5 9h-4A3.5 3.5 0 0 0 7 12.5v3.2c0 2.9 2.3 5.3 5.2 5.3h.6c2.9 0 5.2-2.4 5.2-5.3v-3.2A3.5 3.5 0 0 0 14.5 9zM4.8 9H2.5c-.8 0-1.5.7-1.5 1.5v4.3c0 1.8 1.5 3.2 3.3 3.2.6 0 1.1-.1 1.6-.4-.6-.9-.9-2-.9-3.1V9.9c0-.3.1-.6.2-.9h-.4z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['feishu', 'lark'],
    mark: {
      surface: 'linear-gradient(135deg, #00D6B9 0%, #3370FF 100%)',
      glyph: (size) => (
        <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M3 4.2c0-.5.6-.8 1-.5l8.8 6.8a1 1 0 0 0 1.2 0l6-4.6c.4-.3 1 0 1 .5V9c0 .9-.4 1.8-1.1 2.3L12.7 17a1.5 1.5 0 0 1-1.9-.1L3.7 10.6A2.5 2.5 0 0 1 3 8.8V4.2zm2.2 10.4 5.9 4.9a1.5 1.5 0 0 0 1.9 0l6.8-5.3c.4-.3.9 0 .9.5v2.4c0 .8-.4 1.6-1 2.1l-6.7 5.2a1.6 1.6 0 0 1-2 0l-6.2-5.1c-.4-.4-.6-.9-.6-1.5v-2.7c0-.5.6-.8 1-.5z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['matrix'],
    mark: simpleIconMark(siMatrix, { surface: '#0DBD8B' }),
  },
  {
    keywords: ['googlechat', 'google-chat'],
    mark: simpleIconMark(siGooglechat),
  },
  {
    keywords: ['mattermost'],
    mark: simpleIconMark(siMattermost),
  },
  {
    keywords: ['nextcloud-talk', 'nextcloud'],
    mark: simpleIconMark(siNextcloud),
  },
  {
    keywords: ['ntfy'],
    mark: simpleIconMark(siNtfy),
  },
  {
    keywords: ['qq'],
    mark: simpleIconMark(siQq),
  },
  {
    keywords: ['weixin', 'wechat', 'wecom'],
    mark: simpleIconMark(siWechat),
  },
  {
    keywords: ['zalo'],
    mark: simpleIconMark(siZalo),
  },
  {
    keywords: ['synology-chat', 'synology'],
    mark: simpleIconMark(siSynology, { surface: '#25262B' }),
  },
  {
    keywords: ['chrome-devtools', 'chrome'],
    mark: simpleIconMark(siGooglechrome),
  },
  {
    keywords: ['supabase'],
    mark: simpleIconMark(siSupabase, { surface: '#18181B', fill: `#${siSupabase.hex}` }),
  },
  {
    keywords: ['sentry'],
    mark: simpleIconMark(siSentry),
  },
  {
    keywords: ['playwright'],
    mark: minimalTablerMark((s) => <IconBrowser size={s} stroke={1.7} />),
  },
  {
    keywords: ['irc'],
    mark: minimalTablerMark((s) => <IconHash size={s} stroke={1.7} />),
  },
  {
    keywords: ['voice-call'],
    mark: minimalTablerMark((s) => <IconPhoneCall size={s} stroke={1.7} />),
  },
  {
    keywords: ['nostr', 'a2a'],
    mark: minimalTablerMark((s) => <IconNetwork size={s} stroke={1.7} />),
  },
  {
    keywords: ['clickclack', 'yuanbao'],
    mark: minimalTablerMark((s) => <IconMessage2 size={s} stroke={1.7} />),
  },
  {
    keywords: ['twitch'],
    mark: simpleIconMark(siTwitch),
  },
  {
    keywords: ['linear'],
    mark: simpleIconMark(siLinear),
  },
  {
    keywords: ['line'],
    mark: simpleIconMark(siLine),
  },
  {
    keywords: ['home-assistant', 'homeassistant'],
    mark: simpleIconMark(siHomeassistant),
  },
  {
    keywords: ['twilio', 'sms'],
    mark: {
      surface: '#F22F46',
      glyph: (size) => (
        <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 17.4a7.4 7.4 0 1 1 0-14.8 7.4 7.4 0 0 1 0 14.8zm-2.6-9.8a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8zm5.2 0a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8zm-5.2 4.8a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8zm5.2 0a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['email'],
    mark: minimalTablerMark((s) => <IconMail size={s} stroke={1.7} />),
  },
  {
    keywords: ['gmail'],
    mark: simpleIconMark(siGmail, { surface: '#FFFFFF', fill: `#${siGmail.hex}` }),
  },

  // ── Developer, Productivity & Cloud Products (simple-icons v16 + LobeHub) ──
  {
    keywords: ['github'],
    mark: simpleIconMark(siGithub, { surface: '#161B22' }),
  },
  {
    keywords: ['linear'],
    mark: simpleIconMark(siLinear),
  },
  {
    keywords: ['notion'],
    mark: simpleIconMark(siNotion, { surface: '#191919' }),
  },
  {
    keywords: ['obsidian'],
    mark: simpleIconMark(siObsidian, { surface: '#2A1B4E' }),
  },
  {
    keywords: ['figma'],
    mark: simpleIconMark(siFigma, { surface: '#1E1E1E' }),
  },
  {
    keywords: ['canva'],
    mark: {
      surface: 'linear-gradient(135deg, #00C4CC 0%, #7D2AE8 100%)',
      glyph: (size) => (
        <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill={ON_BRAND_GLYPH} aria-hidden="true">
          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm3.4 13.7c-.8 1.1-2.1 1.8-3.6 1.8-2.6 0-4.6-2-4.6-4.7 0-3.2 2.4-6.3 5.7-6.3 1.8 0 3.1.9 3.4 2.1.1.5-.2.9-.7 1-.5.1-.9-.2-1-.7-.2-.6-.8-1-1.7-1-2.1 0-3.8 2.2-3.8 4.6 0 1.8 1.1 3 2.7 3 1 0 1.8-.4 2.3-1.1.3-.4.9-.5 1.3-.2.4.3.5.9.2 1.3l-.2.2z" />
        </svg>
      ),
    },
  },
  {
    keywords: ['gdrive', 'drive'],
    mark: simpleIconMark(siGoogledrive, { surface: '#FFFFFF', fill: '#4285F4' }),
  },
  {
    keywords: ['calendar'],
    mark: simpleIconMark(siGooglecalendar, { surface: '#FFFFFF', fill: '#4285F4' }),
  },
  {
    keywords: ['1password'],
    mark: simpleIconMark(si1password),
  },
  {
    keywords: ['cloudflare'],
    mark: simpleIconMark(siCloudflare),
  },
  {
    keywords: ['stripe'],
    mark: simpleIconMark(siStripe),
  },
  {
    keywords: ['posthog'],
    mark: simpleIconMark(siPosthog, { surface: '#1D4AFF' }),
  },
  {
    keywords: ['postgres'],
    mark: simpleIconMark(siPostgresql),
  },
  {
    keywords: ['sqlite'],
    mark: simpleIconMark(siSqlite),
  },
  {
    keywords: ['microsoft', 'office', 'm365'],
    mark: lobeIconMark(microsoftColorSvg, { surface: '#18181c' }),
  },
  {
    keywords: ['aws'],
    mark: lobeIconMark(awsColorSvg, { surface: '#18181c' }),
  },
  {
    keywords: ['bedrock'],
    mark: lobeIconMark(bedrockColorSvg, { surface: '#18181c' }),
  },
  {
    keywords: ['azure'],
    mark: lobeIconMark(azureColorSvg, { surface: '#18181c' }),
  },
  {
    keywords: ['vertex', 'vertexai'],
    mark: lobeIconMark(vertexaiColorSvg, { surface: '#18181c' }),
  },
  {
    keywords: ['vercel'],
    mark: lobeIconMark(vercelSvg, { surface: '#111113', invertOnDark: true }),
  },
  {
    keywords: ['meta', 'llama'],
    mark: lobeIconMark(metaColorSvg, { surface: '#18181c' }),
  },

  // ── AI Providers & LLMs (2026 Official Logos via @lobehub/icons-static-svg) ──
  {
    keywords: ['claude'],
    mark: lobeIconMark(claudeColorSvg, { surface: '#1b1715' }),
  },
  {
    keywords: ['anthropic'],
    mark: lobeIconMark(anthropicSvg, { surface: '#1b1715', invertOnDark: true }),
  },
  {
    keywords: ['openai', 'chatgpt', 'gpt'],
    mark: lobeIconMark(openaiSvg, { surface: '#141416', invertOnDark: true }),
  },
  {
    keywords: ['gemini'],
    mark: lobeIconMark(geminiColorSvg, { surface: '#141720' }),
  },
  {
    keywords: ['google'],
    mark: lobeIconMark(googleColorSvg, { surface: '#18181c' }),
  },
  {
    keywords: ['deepseek'],
    mark: lobeIconMark(deepseekColorSvg, { surface: '#131724' }),
  },
  {
    keywords: ['groq'],
    mark: lobeIconMark(groqSvg, { surface: '#1c1514', invertOnDark: true }),
  },
  {
    keywords: ['mistral'],
    mark: lobeIconMark(mistralColorSvg, { surface: '#1c1714' }),
  },
  {
    keywords: ['ollama'],
    mark: lobeIconMark(ollamaSvg, { surface: '#141416', invertOnDark: true }),
  },
  {
    keywords: ['cohere'],
    mark: lobeIconMark(cohereColorSvg, { surface: '#161b19' }),
  },
  {
    keywords: ['openrouter'],
    mark: lobeIconMark(openrouterColorSvg, { surface: '#16161d' }),
  },
  {
    keywords: ['together'],
    mark: lobeIconMark(togetherColorSvg, { surface: '#131824' }),
  },
  {
    keywords: ['cerebras'],
    mark: lobeIconMark(cerebrasColorSvg, { surface: '#1a1520' }),
  },
  {
    keywords: ['sambanova'],
    mark: lobeIconMark(sambanovaColorSvg, { surface: '#1b1520' }),
  },
  {
    keywords: ['nvidia'],
    mark: lobeIconMark(nvidiaColorSvg, { surface: '#151c14' }),
  },
  {
    keywords: ['huggingface'],
    mark: lobeIconMark(huggingfaceColorSvg, { surface: '#1c1a14' }),
  },
  {
    keywords: ['elevenlabs'],
    mark: lobeIconMark(elevenlabsSvg, { surface: '#141416', invertOnDark: true }),
  },
  {
    keywords: ['minimax', 'hailuo'],
    mark: lobeIconMark(minimaxColorSvg, { surface: '#1d1519' }),
  },
  {
    keywords: ['vllm'],
    mark: lobeIconMark(vllmColorSvg, { surface: '#141820' }),
  },
  {
    keywords: ['lmstudio', 'lm-studio', 'lm studio', 'lm_studio'],
    mark: lobeIconMark(lmstudioSvg, { surface: '#181622', invertOnDark: true }),
  },
  {
    keywords: ['grok'],
    mark: lobeIconMark(grokSvg, { surface: '#111113', invertOnDark: true }),
  },
  {
    keywords: ['xai'],
    mark: lobeIconMark(xaiSvg, { surface: '#111113', invertOnDark: true }),
  },
  {
    keywords: ['perplexity'],
    mark: lobeIconMark(perplexityColorSvg, { surface: '#131b1c' }),
  },
  {
    keywords: ['runway'],
    mark: lobeIconMark(runwaySvg, { surface: '#141416', invertOnDark: true }),
  },
  {
    keywords: ['qwen', 'alibaba', 'dashscope'],
    mark: lobeIconMark(qwenColorSvg, { surface: '#171524' }),
  },
  {
    keywords: ['kimi'],
    mark: lobeIconMark(kimiColorSvg, { surface: '#14161e' }),
  },
  {
    keywords: ['moonshot'],
    mark: lobeIconMark(moonshotSvg, { surface: '#141416', invertOnDark: true }),
  },
  {
    keywords: ['zai', 'zhipu', 'glm'],
    mark: lobeIconMark(zhipuColorSvg, { surface: '#141824' }),
  },
  {
    keywords: ['fireworks'],
    mark: lobeIconMark(fireworksColorSvg, { surface: '#1b1522' }),
  },
  {
    keywords: ['deepinfra'],
    mark: lobeIconMark(deepinfraColorSvg, { surface: '#141720' }),
  },
  {
    keywords: ['fal'],
    mark: lobeIconMark(falColorSvg, { surface: '#16141e' }),
  },
  {
    keywords: ['hunyuan', 'tencent'],
    mark: lobeIconMark(hunyuanColorSvg, { surface: '#131924' }),
  },
  {
    keywords: ['opencode'],
    mark: lobeIconMark(opencodeSvg, { surface: '#141416', invertOnDark: true }),
  },
  {
    keywords: ['chutes'],
    mark: lobeIconMark(chutesSvg, { surface: '#141c18', invertOnDark: true }),
  },
  {
    keywords: ['comfy', 'comfyui'],
    mark: lobeIconMark(comfyuiColorSvg, { surface: '#141822' }),
  },
  {
    keywords: ['x', 'twitter'],
    mark: simpleIconMark(siX, { surface: '#111113' }),
  },

  // ── Generic / Non-brand Capabilities (Unified minimal Operations tile style via @tabler/icons-react) ──
  {
    keywords: ['orchestrator', 'swarm', 'workflow', 'taskflow', 'task-planning'],
    mark: minimalTablerMark((s) => <IconTopologyStar3 size={s} stroke={1.7} />),
  },
  {
    keywords: ['code-review', 'clean-code', 'review-council', 'debugging', 'governed-test'],
    mark: minimalTablerMark((s) => <IconCode size={s} stroke={1.7} />),
  },
  {
    keywords: ['arquiteto', 'architect', 'system-design', 'design-system'],
    mark: minimalTablerMark((s) => <IconCpu size={s} stroke={1.7} />),
  },
  {
    keywords: ['memory', 'rag', 'knowledge'],
    mark: minimalTablerMark((s) => <IconBrain size={s} stroke={1.7} />),
  },
  {
    keywords: ['search', 'exa', 'firecrawl', 'research', 'discover'],
    mark: minimalTablerMark((s) => <IconSearch size={s} stroke={1.7} />),
  },
  {
    keywords: ['security', 'guardian', 'secrets', 'audit', 'redteam', 'penetration', 'prompt-injection'],
    mark: minimalTablerMark((s) => <IconShieldCheck size={s} stroke={1.7} />),
  },
  {
    keywords: ['mcp', 'database', 'sql'],
    mark: minimalTablerMark((s) => <IconDatabase size={s} stroke={1.7} />),
  },
  {
    keywords: ['skill', 'plugin', 'extension'],
    mark: minimalTablerMark((s) => <IconPuzzle size={s} stroke={1.7} />),
  },
  {
    keywords: ['ai', 'agent', 'assistant'],
    mark: minimalTablerMark((s) => <IconSparkles size={s} stroke={1.7} />),
  },
];

const DEFAULT_MINIMAL_MARK: BrandMark = minimalTablerMark((s) => (
  <IconTerminal2 size={s} stroke={1.7} />
));

/**
 * Finds the brand mark for a catalog item.
 * Official brands receive their 2026 vector logo (`simple-icons` / `@lobehub/icons-static-svg`);
 * generic capabilities & unmapped items receive the clean minimal Operations tile (`@tabler/icons-react`).
 */
export function resolveBrandMark(identifier: string): BrandMark {
  const normalized = identifier.toLowerCase();
  const tokens = normalized.split(/[\s._:/()-]+/).filter(Boolean);

  for (const entry of BRAND_MARKS) {
    if (
      entry.keywords.some((keyword) =>
        keyword.length <= 2 ? tokens.includes(keyword) : normalized.includes(keyword),
      )
    ) {
      return entry.mark;
    }
  }

  return DEFAULT_MINIMAL_MARK;
}

export interface BrandIconProps {
  readonly name: string;
  readonly size?: number;
  readonly className?: string;
}

export interface ProviderGlyphProps {
  readonly name: string;
  readonly size?: number;
  readonly className?: string;
}

/**
 * Renders the bare 2026 brand/provider glyph without the outer tile,
 * ideal for inline controls (Composer model pills, Model Selector, dropdowns).
 */
export const ProviderGlyph: React.FC<ProviderGlyphProps> = ({
  name,
  size = 16,
  className = '',
}) => {
  const mark = resolveBrandMark(name);
  const scaledTile = Math.round(size / 0.62);
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: `${size}px`, height: `${size}px` }}
    >
      {mark.glyph(scaledTile)}
    </span>
  );
};

/**
 * Renders the unified brand or capability icon of a catalog item.
 *
 * - Official product & AI provider marks render on their authentic brand surface.
 * - Non-brand items render in the unified minimal surface (`bg-zv-raised border-zv-line/50`)
 *   matching Operações, Portais & Diagnóstico.
 */
export const BrandIcon: React.FC<BrandIconProps> = ({ name, size = 36, className }) => {
  const mark = resolveBrandMark(name);

  if (mark.minimal) {
    return (
      <div
        className={`flex items-center justify-center rounded-xl shrink-0 bg-zv-raised border border-zv-line/50 text-zv-primary transition-transform ${className ?? ''}`}
        style={{
          width: `${size}px`,
          height: `${size}px`,
        }}
      >
        {mark.glyph(size)}
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-center rounded-xl shrink-0 transition-transform ${className ?? ''}`}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        background: mark.surface,
        boxShadow: '0 2px 8px -1px rgba(0, 0, 0, 0.16), 0 1px 3px -1px rgba(0, 0, 0, 0.1)',
        border: '1px solid rgba(255, 255, 255, 0.14)',
      }}
    >
      {mark.glyph(size)}
    </div>
  );
};
