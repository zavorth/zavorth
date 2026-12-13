import React, { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { SettingsSection, useTranslator, type MessageKey, type SentinelMood } from '@zavorth/ui';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import {
  activeProfileIdStore,
  readScopedSetting,
  settingsVersionStore,
  writeScopedSetting,
  type SettingsScope,
} from '@/core/settings/ScopedSettingsStore';
import {
  effortLevelStore,
  permissionModeStore,
  updateEffortLevel,
  updatePermissionMode,
} from '@/core/session/SessionBus';
import {
  gatewayStatusStore,
  registerGatewayEndpoint,
  switchGatewayEndpoint,
} from '@/core/shell/LayoutBus';
import { sessionUsageTelemetryStore } from '@/core/gateway/GatewayStores';
import { $providersList, reorderProvidersFallback } from '@/core/providers/ProvidersBus';
import {
  companionMessageStore,
  companionMoodStore,
  hideFloatingSurface,
  showFloatingSurface,
} from '@/core/surfaces/FloatingSurfaceBus';
import {
  applyChatFontFamily,
  applyCustomEndpointSetting,
  applyLocalModelSetting,
  applyTerminalFontFamily,
  chatFontFamilyStore,
  terminalFontFamilyStore,
  reasoningDisplayStore,
  selectHostTerminalBackend,
  syncGatewayConfigValue,
  syncHostRuntimePreferences,
} from '@/core/settings/DomainRuntimeConsumers';
import { DomainInteractiveWidgets } from './DomainInteractiveWidgets';
import { ProviderRadarAndFoldersSection } from './CockpitOpsSection';
import { SessionImportPanel } from '../../session-import/SessionImportPanel';
import { CompanionSettingsPanel } from './CompanionSettingsPanel';
import { rendererLogger } from '../../../../core/logging/rendererLogger.js';

export interface DomainSettingField {
  readonly key: string;
  readonly labelKey: MessageKey;
  readonly descriptionKey: MessageKey;
  readonly type: 'boolean' | 'text' | 'number' | 'select';
  readonly defaultValue: boolean | string | number;
  readonly options?: readonly string[];
  readonly optionLabelKeys?: Readonly<Partial<Record<string, MessageKey>>>;
  readonly capabilityRequired?: 'electron' | 'computer-use' | 'unavailable';
  readonly onApply?: (value: boolean | string | number) => void | Promise<void>;
}

export interface DomainPanelDefinition {
  readonly id: string;
  readonly titleKey: MessageKey;
  readonly descriptionKey: MessageKey;
  readonly defaultScope: SettingsScope;
  readonly allowScopeSelection?: boolean;
  readonly fields: readonly DomainSettingField[];
}

export const USAGE_PANEL_DEFINITION: DomainPanelDefinition = {
  id: 'usage',
  titleKey: 'settings.panel.usage.title',
  descriptionKey: 'settings.panel.usage.description',
  defaultScope: 'profile',
  fields: [
    {
      key: 'usage.cost_alert_usd',
      labelKey: 'settings.field.usage.cost_alert_usd.label',
      descriptionKey: 'settings.field.usage.cost_alert_usd.description',
      type: 'number',
      defaultValue: 5,
      onApply: (v) => syncGatewayConfigValue('usage.costAlertUsd', v),
    },
  ],
};

export const DOMAIN_PANEL_DEFINITIONS: readonly DomainPanelDefinition[] = [
  {
    id: 'model',
    titleKey: 'settings.panel.model.title',
    descriptionKey: 'settings.panel.model.description',
    defaultScope: 'profile',
    fields: [
      {
        key: 'model.context_length',
        labelKey: 'settings.field.model.context_length.label',
        descriptionKey: 'settings.field.model.context_length.description',
        type: 'number',
        defaultValue: 128000,
        onApply: (v) => syncGatewayConfigValue('model.contextLength', v),
      },
      {
        key: 'model.fallback_order',
        labelKey: 'settings.field.model.fallback_order.label',
        descriptionKey: 'settings.field.model.fallback_order.description',
        type: 'text',
        defaultValue: 'anthropic,openai,deepseek',
        onApply: async (v) => {
          if (typeof v === 'string') {
            reorderProvidersFallback(v.split(','));
            await syncGatewayConfigValue('model.fallbackOrder', v);
          }
        },
      },
    ],
  },
  {
    id: 'chat',
    titleKey: 'settings.panel.chat.title',
    descriptionKey: 'settings.panel.chat.description',
    defaultScope: 'profile',
    fields: [
      {
        key: 'chat.show_reasoning',
        labelKey: 'settings.field.chat.show_reasoning.label',
        descriptionKey: 'settings.field.chat.show_reasoning.description',
        type: 'boolean',
        defaultValue: true,
        onApply: async (v) => {
          reasoningDisplayStore.set(Boolean(v));
          await syncGatewayConfigValue('chat.showReasoning', v);
        },
      },
      {
        key: 'chat.effort_level',
        labelKey: 'settings.field.chat.effort_level.label',
        descriptionKey: 'settings.field.chat.effort_level.description',
        type: 'select',
        defaultValue: 'high',
        options: ['low', 'medium', 'high', 'xhigh'],
        optionLabelKeys: {
          low: 'effort.option.low.label',
          medium: 'effort.option.medium.label',
          high: 'effort.option.high.label',
          xhigh: 'effort.option.max.label',
        },
        onApply: async (v) => {
          if (typeof v === 'string' && !(await updateEffortLevel(v))) {
            throw new Error('The gateway rejected the reasoning effort update');
          }
        },
      },
      {
        key: 'chat.font_family',
        labelKey: 'settings.field.chat.font_family.label',
        descriptionKey: 'settings.field.chat.font_family.description',
        type: 'select',
        defaultValue: 'system',
        options: ['system', 'inter', 'georgia'],
        onApply: async (v) => {
          const previous = chatFontFamilyStore.get();
          applyChatFontFamily(String(v));
          try {
            await syncGatewayConfigValue('chat.fontFamily', v);
          } catch (error) {
            applyChatFontFamily(previous);
            throw error;
          }
        },
      },
      {
        key: 'chat.terminal_font',
        labelKey: 'settings.field.chat.terminal_font.label',
        descriptionKey: 'settings.field.chat.terminal_font.description',
        type: 'select',
        defaultValue: 'jetbrains',
        options: ['jetbrains', 'fira', 'consolas'],
        onApply: async (v) => {
          const previous = terminalFontFamilyStore.get();
          applyTerminalFontFamily(String(v));
          try {
            await syncGatewayConfigValue('chat.terminalFont', v);
          } catch (error) {
            applyTerminalFontFamily(previous);
            throw error;
          }
        },
      },
    ],
  },
  {
    id: 'workspace',
    titleKey: 'settings.panel.workspace.title',
    descriptionKey: 'settings.panel.workspace.description',
    defaultScope: 'profile',
    fields: [
      {
        key: 'workspace.repo_scan_enabled',
        labelKey: 'settings.field.workspace.repo_scan_enabled.label',
        descriptionKey: 'settings.field.workspace.repo_scan_enabled.description',
        type: 'boolean',
        defaultValue: true,
        onApply: async (v) => {
          await syncHostRuntimePreferences({ repoScanEnabled: Boolean(v) });
          await syncGatewayConfigValue('workspace.repoScanEnabled', v);
        },
      },
      {
        key: 'workspace.file_read_max_chars',
        labelKey: 'settings.field.workspace.file_read_max_chars.label',
        descriptionKey: 'settings.field.workspace.file_read_max_chars.description',
        type: 'number',
        defaultValue: 120000,
        onApply: async (v) => {
          const parsed = Number(v);
          const safeChars = Number.isFinite(parsed) ? Math.max(1000, Math.min(2000000, Math.floor(parsed))) : 120000;
          await syncHostRuntimePreferences({ fileReadMaxChars: safeChars });
          await syncGatewayConfigValue('workspace.fileReadMaxChars', safeChars);
        },
      },
    ],
  },
  {
    id: 'safety',
    titleKey: 'settings.panel.safety.title',
    descriptionKey: 'settings.panel.safety.description',
    defaultScope: 'profile',
    fields: [
      {
        key: 'safety.approval_mode',
        labelKey: 'statusbar.item.approvalMode',
        descriptionKey: 'settings.field.safety.approval_mode.description',
        type: 'select',
        defaultValue: 'Workspace Auto',
        options: ['Workspace Auto', 'Ask Before Running', 'Plan Only'],
        optionLabelKeys: {
          'Workspace Auto': 'statusbar.approvalMode.workspaceAuto',
          'Ask Before Running': 'statusbar.approvalMode.askBeforeRunning',
          'Plan Only': 'statusbar.approvalMode.planOnly',
        },
        onApply: async (v) => {
          if (typeof v === 'string' && !(await updatePermissionMode(v))) {
            throw new Error('The gateway rejected the approval mode update');
          }
        },
      },
      {
        key: 'safety.redact_secrets',
        labelKey: 'settings.field.safety.redact_secrets.label',
        descriptionKey: 'settings.field.safety.redact_secrets.description',
        type: 'boolean',
        defaultValue: true,
        onApply: async (v) => {
          await syncHostRuntimePreferences({ redactSecrets: Boolean(v) });
          await syncGatewayConfigValue('safety.redactSecrets', v);
        },
      },
      {
        key: 'safety.checkpoints_enabled',
        labelKey: 'settings.field.safety.checkpoints_enabled.label',
        descriptionKey: 'settings.field.safety.checkpoints_enabled.description',
        type: 'boolean',
        defaultValue: true,
        onApply: (v) => syncGatewayConfigValue('safety.checkpointsEnabled', v),
      },
    ],
  },
  {
    id: 'browser',
    titleKey: 'settings.panel.browser.title',
    descriptionKey: 'settings.panel.browser.description',
    defaultScope: 'global',
    fields: [
      {
        key: 'browser.use_real_profile',
        labelKey: 'settings.field.browser.use_real_profile.label',
        descriptionKey: 'settings.field.browser.use_real_profile.description',
        type: 'boolean',
        defaultValue: false,
        onApply: async (v) => {
          await syncHostRuntimePreferences({ useRealProfile: Boolean(v) });
          await syncGatewayConfigValue('browser.useRealProfile', v);
        },
      },
      {
        key: 'browser.allow_private_urls',
        labelKey: 'settings.field.browser.allow_private_urls.label',
        descriptionKey: 'settings.field.browser.allow_private_urls.description',
        type: 'boolean',
        defaultValue: true,
        onApply: async (v) => {
          await syncHostRuntimePreferences({ allowPrivateUrls: Boolean(v) });
          await syncGatewayConfigValue('browser.allowPrivateUrls', v);
        },
      },
    ],
  },
  {
    id: 'memory',
    titleKey: 'settings.panel.memory.title',
    descriptionKey: 'settings.panel.memory.description',
    defaultScope: 'profile',
    fields: [
      {
        key: 'memory.enabled',
        labelKey: 'settings.field.memory.enabled.label',
        descriptionKey: 'settings.field.memory.enabled.description',
        type: 'boolean',
        defaultValue: true,
        onApply: (v) => syncGatewayConfigValue('memory.enabled', v),
      },
      {
        key: 'memory.compression_enabled',
        labelKey: 'settings.field.memory.compression_enabled.label',
        descriptionKey: 'settings.field.memory.compression_enabled.description',
        type: 'boolean',
        defaultValue: true,
        onApply: (v) => syncGatewayConfigValue('memory.compressionEnabled', v),
      },
      {
        key: 'memory.provider',
        labelKey: 'settings.field.memory.provider.label',
        descriptionKey: 'settings.field.memory.provider.description',
        type: 'select',
        defaultValue: 'local',
        options: ['local', 'openai', 'ollama', 'voyage'],
        onApply: (v) => syncGatewayConfigValue('memory.provider', v),
      },
      {
        key: 'memory.embed_model',
        labelKey: 'settings.field.memory.embed_model.label',
        descriptionKey: 'settings.field.memory.embed_model.description',
        type: 'text',
        defaultValue: 'text-embedding-3-small',
        onApply: (v) => syncGatewayConfigValue('memory.embedModel', v),
      },
    ],
  },
  {
    id: 'voice',
    titleKey: 'settings.panel.voice.title',
    descriptionKey: 'settings.panel.voice.description',
    defaultScope: 'global',
    fields: [
      {
        key: 'voice.stt_enabled',
        labelKey: 'settings.field.voice.stt_enabled.label',
        descriptionKey: 'settings.field.voice.stt_enabled.description',
        type: 'boolean',
        defaultValue: false,
        onApply: (v) => syncGatewayConfigValue('voice.sttEnabled', v),
      },
      {
        key: 'voice.auto_tts',
        labelKey: 'settings.field.voice.auto_tts.label',
        descriptionKey: 'settings.field.voice.auto_tts.description',
        type: 'boolean',
        defaultValue: false,
        onApply: async (v) => {
          const enabled = Boolean(v);
          const { setVoiceNarrationEnabled } = await import('@/core/voice/VoiceNarrationService');
          setVoiceNarrationEnabled(enabled);
          await syncGatewayConfigValue('voice.autoTts', enabled);
          const { setGatewayTtsLease } = await import('@/core/settings/DomainRuntimeConsumers');
          await setGatewayTtsLease('desktop:read-aloud', enabled);
        },
      },
      {
        key: 'voice.tts_engine',
        labelKey: 'settings.field.voice.provider.label',
        descriptionKey: 'settings.field.voice.auto_tts.description',
        type: 'select',
        defaultValue: 'auto',
        options: ['auto', 'gateway', 'system'],
        onApply: async (v) => {
          const mode = v === 'gateway' || v === 'system' ? v : 'auto';
          const { setTtsEngineMode } = await import('@/core/voice/VoiceNarrationService');
          setTtsEngineMode(mode);
          await syncGatewayConfigValue('voice.ttsEngine', mode);
        },
      },
      {
        key: 'voice.tts_language',
        labelKey: 'settings.field.voice.tts_language.label',
        descriptionKey: 'settings.field.voice.tts_language.description',
        type: 'select',
        defaultValue: 'auto',
        options: ['auto', 'pt-BR', 'en-US', 'es-ES', 'fr-FR', 'de-DE', 'ja-JP'],
        onApply: async (v) => {
          const language = String(v || 'auto');
          const { setVoiceLanguageOverride } = await import('@/core/voice/VoiceNarrationService');
          setVoiceLanguageOverride(language);
          await syncGatewayConfigValue('voice.ttsLanguage', language);
        },
      },
      {
        key: 'voice.provider',
        labelKey: 'settings.field.voice.provider.label',
        descriptionKey: 'settings.field.voice.provider.description',
        type: 'select',
        defaultValue: 'local-whisper',
        options: ['local-whisper', 'openai', 'deepgram'],
        onApply: (v) => syncGatewayConfigValue('voice.sttProvider', v),
      },
      {
        key: 'voice.wake_word',
        labelKey: 'settings.field.voice.wake_word.label',
        descriptionKey: 'settings.field.voice.wake_word.description',
        type: 'text',
        defaultValue: 'zavorth',
        onApply: (v) => syncGatewayConfigValue('voice.wakeWord', v),
      },
    ],
  },
  {
    id: 'notifications',
    titleKey: 'settings.panel.notifications.title',
    descriptionKey: 'settings.panel.notifications.description',
    defaultScope: 'global',
    allowScopeSelection: false,
    fields: [
      {
        key: 'notifications.turn_complete',
        labelKey: 'settings.field.notifications.turn_complete.label',
        descriptionKey: 'settings.field.notifications.turn_complete.description',
        type: 'boolean',
        defaultValue: true,
      },
      {
        key: 'notifications.approval_required',
        labelKey: 'settings.field.notifications.approval_required.label',
        descriptionKey: 'settings.field.notifications.approval_required.description',
        type: 'boolean',
        defaultValue: true,
      },
    ],
  },
  {
    id: 'sessions',
    titleKey: 'settings.panel.sessions.title',
    descriptionKey: 'settings.panel.sessions.description',
    defaultScope: 'profile',
    fields: [
      {
        key: 'sessions.auto_save',
        labelKey: 'settings.field.sessions.auto_save.label',
        descriptionKey: 'settings.field.sessions.auto_save.description',
        type: 'boolean',
        defaultValue: true,
        capabilityRequired: 'unavailable',
      },
      {
        key: 'sessions.retention_days',
        labelKey: 'settings.field.sessions.retention_days.label',
        descriptionKey: 'settings.field.sessions.retention_days.description',
        type: 'number',
        defaultValue: 90,
        capabilityRequired: 'unavailable',
      },
    ],
  },
  {
    id: 'gateway',
    titleKey: 'settings.panel.gateway.title',
    descriptionKey: 'settings.panel.gateway.description',
    defaultScope: 'global',
    fields: [
      {
        key: 'gateway.url',
        labelKey: 'settings.field.gateway.url.label',
        descriptionKey: 'settings.field.gateway.url.description',
        type: 'text',
        defaultValue: 'ws://127.0.0.1:18789',
        onApply: async (v) => {
          if (typeof v === 'string' && v.trim()) {
            const result = await switchGatewayEndpoint(v.trim());
            if (!result.ok) throw new Error(result.errorCode ?? 'gateway.switch_failed');
          }
        },
      },
      {
        key: 'gateway.auto_reconnect',
        labelKey: 'settings.field.gateway.auto_reconnect.label',
        descriptionKey: 'settings.field.gateway.auto_reconnect.description',
        type: 'boolean',
        defaultValue: true,
        onApply: (v) => syncGatewayConfigValue('gateway.autoReconnect', v),
      },
    ],
  },
  {
    id: 'endpoints',
    titleKey: 'settings.panel.endpoints.title',
    descriptionKey: 'settings.panel.endpoints.description',
    defaultScope: 'profile',
    fields: [
      {
        key: 'endpoints.custom_base_url',
        labelKey: 'settings.field.endpoints.custom_base_url.label',
        descriptionKey: 'settings.field.endpoints.custom_base_url.description',
        type: 'text',
        defaultValue: '',
        onApply: (v) => applyCustomEndpointSetting(String(v)),
      },
    ],
  },
  {
    id: 'local-models',
    titleKey: 'settings.panel.local-models.title',
    descriptionKey: 'settings.panel.local-models.description',
    defaultScope: 'global',
    fields: [
      {
        key: 'local_models.enabled',
        labelKey: 'settings.field.local_models.enabled.label',
        descriptionKey: 'settings.field.local_models.enabled.description',
        type: 'boolean',
        defaultValue: false,
        onApply: (v) => applyLocalModelSetting('enabled', Boolean(v)),
      },
      {
        key: 'local_models.endpoint',
        labelKey: 'settings.field.local_models.endpoint.label',
        descriptionKey: 'settings.field.local_models.endpoint.description',
        type: 'text',
        defaultValue: 'http://127.0.0.1:11434',
        onApply: (v) => applyLocalModelSetting('endpoint', String(v)),
      },
    ],
  },
  {
    id: 'execution',
    titleKey: 'settings.panel.execution.title',
    descriptionKey: 'settings.panel.execution.description',
    defaultScope: 'profile',
    fields: [
      {
        key: 'execution.isolation_mode',
        labelKey: 'settings.field.execution.isolation_mode.label',
        descriptionKey: 'settings.field.execution.isolation_mode.description',
        type: 'select',
        defaultValue: 'direct',
        options: ['direct', 'temp-worktree', 'docker', 'wsl'],
        onApply: async (v) => {
          const mode = String(v) as 'direct' | 'temp-worktree' | 'docker' | 'wsl';
          await syncHostRuntimePreferences({ isolationMode: mode });
          await syncGatewayConfigValue('execution.isolationMode', mode);
        },
      },
      {
        key: 'execution.persistent_shell',
        labelKey: 'settings.field.execution.persistent_shell.label',
        descriptionKey: 'settings.field.execution.persistent_shell.description',
        type: 'boolean',
        defaultValue: true,
        onApply: async (v) => {
          await syncHostRuntimePreferences({ persistentShell: Boolean(v) });
          await syncGatewayConfigValue('execution.persistentShell', v);
        },
      },
    ],
  },
  USAGE_PANEL_DEFINITION,
  {
    id: 'toolset',
    titleKey: 'settings.panel.toolset.title',
    descriptionKey: 'settings.panel.toolset.description',
    defaultScope: 'profile',
    fields: [
      {
        key: 'toolset.auto_approve_readonly',
        labelKey: 'settings.field.toolset.auto_approve_readonly.label',
        descriptionKey: 'settings.field.toolset.auto_approve_readonly.description',
        type: 'boolean',
        defaultValue: true,
        onApply: async (v) => {
          const applied = await updatePermissionMode(v ? 'Workspace Auto' : 'Ask Before Running');
          if (!applied) throw new Error('The gateway rejected the tool approval policy update');
        },
      },
    ],
  },
  {
    id: 'connections',
    titleKey: 'settings.panel.connections.title',
    descriptionKey: 'settings.panel.connections.description',
    defaultScope: 'global',
    fields: [
      {
        key: 'connections.endpoint_url',
        labelKey: 'settings.field.connections.endpoint_url.label',
        descriptionKey: 'settings.field.connections.endpoint_url.description',
        type: 'text',
        defaultValue: 'ws://127.0.0.1:18789',
        onApply: (v) => {
          if (typeof v === 'string' && v.trim()) {
            const url = v.trim();
            let port = 0;
            try {
              const parsed = new URL(url);
              port = parsed.port ? Number(parsed.port) : 0;
            } catch {
              port = 0;
            }
            registerGatewayEndpoint({ id: `conn-${port || 'custom'}`, label: url, url, port });
          }
        },
      },
    ],
  },
  {
    id: 'pet',
    titleKey: 'settings.panel.pet.title',
    descriptionKey: 'settings.panel.pet.description',
    defaultScope: 'profile',
    fields: [
      {
        key: 'pet.visible',
        labelKey: 'settings.field.pet.visible.label',
        descriptionKey: 'settings.field.pet.visible.description',
        type: 'boolean',
        defaultValue: false,
        onApply: (v) => {
          if (v) {
            showFloatingSurface('companion');
          } else {
            hideFloatingSurface('companion', 'settings-toggle');
          }
        },
      },
      {
        key: 'pet.mood',
        labelKey: 'settings.field.pet.mood.label',
        descriptionKey: 'settings.field.pet.mood.description',
        type: 'select',
        defaultValue: 'idle',
        options: ['idle', 'working', 'thinking', 'searching', 'finished'],
        onApply: (v) => {
          if (typeof v === 'string') {
            companionMoodStore.set(v as SentinelMood);
          }
        },
      },
      {
        key: 'pet.greeting',
        labelKey: 'settings.field.pet.greeting.label',
        descriptionKey: 'settings.field.pet.greeting.description',
        type: 'text',
        defaultValue: 'Ready to assist with your projects.',
        onApply: (v) => {
          if (typeof v === 'string') {
            companionMessageStore.set(v);
          }
        },
      },
    ],
  },
  {
    id: 'plugins',
    titleKey: 'settings.panel.plugins.title',
    descriptionKey: 'settings.panel.plugins.description',
    defaultScope: 'global',
    fields: [
      {
        key: 'plugins.auto_verify',
        labelKey: 'settings.field.plugins.auto_verify.label',
        descriptionKey: 'settings.field.plugins.auto_verify.description',
        type: 'boolean',
        defaultValue: true,
        capabilityRequired: 'electron',
        onApply: (v) => syncGatewayConfigValue('plugins.autoVerify', v),
      },
    ],
  },
  {
    id: 'computer-use',
    titleKey: 'settings.panel.computer-use.title',
    descriptionKey: 'settings.panel.computer-use.description',
    defaultScope: 'global',
    fields: [
      {
        key: 'computer_use.enabled',
        labelKey: 'settings.field.computer_use.enabled.label',
        descriptionKey: 'settings.field.computer_use.enabled.description',
        type: 'boolean',
        defaultValue: false,
        capabilityRequired: 'computer-use',
        onApply: (v) => syncGatewayConfigValue('computerUse.enabled', v),
      },
    ],
  },
  {
    id: 'terminal-backend',
    titleKey: 'settings.panel.terminal-backend.title',
    descriptionKey: 'settings.panel.terminal-backend.description',
    defaultScope: 'global',
    allowScopeSelection: false,
    fields: [
      {
        key: 'terminal_backend.shell',
        labelKey: 'settings.field.terminal_backend.shell.label',
        descriptionKey: 'settings.field.terminal_backend.shell.description',
        type: 'select',
        defaultValue: 'powershell',
        options: ['pwsh', 'powershell', 'cmd', 'wsl', 'bash', 'zsh', 'sh', 'tmux'],
        capabilityRequired: 'electron',
        onApply: async (v) => {
          const requested = String(v);
          const response = await selectHostTerminalBackend(requested);
          const active = response?.backends.find((backend) => backend.name === response.active);
          if (!response || response.active !== requested || active?.status !== 'ready') {
            throw new Error('The host did not confirm the requested terminal shell');
          }
        },
      },
    ],
  },
];

interface ManagedDomainPanelProps {
  readonly definition: DomainPanelDefinition;
  readonly embedded?: boolean;
}

const APPROVAL_RUNTIME_LABEL_KEYS: Readonly<Record<string, MessageKey>> = {
  'Workspace Auto': 'statusbar.approvalMode.workspaceAuto',
  'Ask Before Running': 'statusbar.approvalMode.askBeforeRunning',
  'Plan Only': 'statusbar.approvalMode.planOnly',
};

const EFFORT_RUNTIME_LABEL_KEYS: Readonly<Record<string, MessageKey>> = {
  adaptive: 'effort.option.adaptive.label',
  low: 'effort.option.low.label',
  medium: 'effort.option.medium.label',
  high: 'effort.option.high.label',
  max: 'effort.option.max.label',
  off: 'effort.option.off.label',
};

export const ManagedDomainPanel: React.FC<ManagedDomainPanelProps> = ({
  definition,
  embedded = false,
}) => {
  const t = useTranslator();
  const activeProfileId = useStore(activeProfileIdStore);
  const activeProfileLabel = activeProfileId === 'default' ? t('common.default') : activeProfileId;
  const settingsVersion = useStore(settingsVersionStore);
  const usageTelemetry = useStore(sessionUsageTelemetryStore);
  const gatewayStatus = useStore(gatewayStatusStore);
  const currentEffort = useStore(effortLevelStore);
  const currentPermission = useStore(permissionModeStore);
  const effortLabelKey = currentEffort
    ? EFFORT_RUNTIME_LABEL_KEYS[currentEffort.toLowerCase()]
    : undefined;
  const effortLabel = currentEffort
    ? effortLabelKey
      ? t(effortLabelKey)
      : currentEffort
    : t('common.unknown');
  const permissionLabelKey = currentPermission
    ? APPROVAL_RUNTIME_LABEL_KEYS[currentPermission]
    : undefined;
  const permissionLabel = currentPermission
    ? permissionLabelKey
      ? t(permissionLabelKey)
      : currentPermission
    : t('common.unknown');

  const [scope, setScope] = useState<SettingsScope>(definition.defaultScope);
  const [values, setValues] = useState<Record<string, boolean | string | number>>({});
  const [pendingFieldKeys, setPendingFieldKeys] = useState<readonly string[]>([]);
  const [persistErrorKey, setPersistErrorKey] = useState<MessageKey | null>(null);
  const [computerUseReady, setComputerUseReady] = useState(false);
  const [lastFailedEdit, setLastFailedEdit] = useState<{
    key: string;
    value: boolean | string | number;
    onApply?: (v: boolean | string | number) => void | Promise<void>;
  } | null>(null);

  const isFieldDisabled = (field: DomainSettingField): boolean => {
    if (pendingFieldKeys.includes(field.key)) return true;
    if (field.capabilityRequired === 'unavailable') return true;
    if (field.capabilityRequired === 'electron' && !desktopBridge.isElectron) return true;
    if (field.capabilityRequired === 'computer-use' && (!desktopBridge.isElectron || !computerUseReady)) {
      return true;
    }
    return false;
  };

  // Reload values whenever active profile, scope, or settingsVersion changes
  useEffect(() => {
    const loaded: Record<string, boolean | string | number> = {};
    for (const field of definition.fields) {
      loaded[field.key] = readScopedSetting(field.key, field.defaultValue, {
        scope,
        profileId: activeProfileId,
      });
    }
    setValues(loaded);
  }, [definition, scope, activeProfileId, settingsVersion]);

  const handleFieldChange = (
    field: DomainSettingField,
    nextValue: boolean | string | number,
  ) => {
    if (isFieldDisabled(field)) return;
    const previousValue = values[field.key] ?? field.defaultValue;
    setPersistErrorKey(null);
    setLastFailedEdit(null);
    setValues((prev) => ({ ...prev, [field.key]: nextValue }));
    setPendingFieldKeys((current) => [...current, field.key]);

    const apply = async (): Promise<void> => {
      let domainApplied = false;
      try {
        const pendingApplication = field.onApply?.(nextValue);
        if (pendingApplication) await pendingApplication;
        domainApplied = true;
        writeScopedSetting(field.key, nextValue, {
          scope,
          profileId: activeProfileId,
          throwOnError: true,
        });
      } catch (err) {
        rendererLogger.error(`[ManagedDomainPanel] Failed to apply setting '${field.key}':`, err);
        if (domainApplied && field.onApply) {
          try {
            await field.onApply(previousValue);
          } catch (rollbackError) {
            rendererLogger.error(`[ManagedDomainPanel] Failed to roll back setting '${field.key}':`, rollbackError);
          }
        }
        setValues((prev) => ({ ...prev, [field.key]: previousValue }));
        setPersistErrorKey(domainApplied ? 'error.layer.disk.title' : 'error.layer.generic.title');
        setLastFailedEdit({ key: field.key, value: nextValue, onApply: field.onApply });
      } finally {
        setPendingFieldKeys((current) => current.filter((key) => key !== field.key));
      }
    };

    void apply();
  };

  const providers = useStore($providersList);

  const resolveFieldOptions = (field: DomainSettingField): readonly string[] => {
    const base = field.options ?? [];
    if (field.key === 'memory.provider' || field.key === 'voice.provider') {
      const dynamicIds = providers.filter((p) => p.enabled).map((p) => p.id);
      return Array.from(new Set([...base, ...dynamicIds]));
    }
    return base;
  };

  const handleRetry = () => {
    if (!lastFailedEdit) return;
    const field = definition.fields.find((f) => f.key === lastFailedEdit.key);
    if (field) {
      handleFieldChange(field, lastFailedEdit.value);
    }
  };

  if (definition.id === 'pet') {
    const visibleField = definition.fields.find((f) => f.key === 'pet.visible');
    const moodField = definition.fields.find((f) => f.key === 'pet.mood');
    const greetingField = definition.fields.find((f) => f.key === 'pet.greeting');
    const petContent = (
      <CompanionSettingsPanel
        visibleValue={Boolean(values['pet.visible'] ?? visibleField?.defaultValue ?? false)}
        moodValue={String(values['pet.mood'] ?? moodField?.defaultValue ?? 'idle')}
        greetingValue={String(
          values['pet.greeting'] ?? greetingField?.defaultValue ?? 'Ready to assist with your projects.',
        )}
        scope={scope}
        activeProfileLabel={activeProfileLabel}
        onChangeVisible={(v) => visibleField && handleFieldChange(visibleField, v)}
        onChangeMood={(v) => moodField && handleFieldChange(moodField, v)}
        onChangeGreeting={(v) => greetingField && handleFieldChange(greetingField, v)}
        onChangeScope={setScope}
      />
    );
    return (
      <div data-testid="settings-panel-pet" className={embedded ? 'pt-1' : 'space-y-4'}>
        {embedded ? (
          petContent
        ) : (
          <SettingsSection
            title={t(definition.titleKey)}
            description={t(definition.descriptionKey)}
          >
            {petContent}
          </SettingsSection>
        )}
      </div>
    );
  }

  const panelContent = (
    <div key={definition.id} className="zv-settings__tab-panel space-y-1">
      {definition.allowScopeSelection !== false && (
        <div className="flex items-center justify-between gap-3 text-xs pb-3 mb-1">
          <span className="text-[var(--zv-alias-text-muted)]">
            {embedded ? t(definition.descriptionKey) : t('approval.scope')}
          </span>
          <div className="inline-flex items-center rounded-lg bg-[var(--zv-alias-surface-raised)] p-0.5 gap-0.5 shrink-0">
            <button
              type="button"
              data-testid={`scope-global-${definition.id}`}
              onClick={() => setScope('global')}
              className={`px-2.5 py-1 rounded text-[11px] transition-all duration-150 cursor-pointer ${
                scope === 'global'
                  ? 'bg-[var(--zv-alias-surface-hover)] text-[var(--zv-alias-text-primary)] font-medium'
                  : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]'
              }`}
            >
              {t('settings.domain.globalScope')}
            </button>
            <button
              type="button"
              data-testid={`scope-profile-${definition.id}`}
              onClick={() => setScope('profile')}
              className={`px-2.5 py-1 rounded text-[11px] transition-all duration-150 cursor-pointer ${
                scope === 'profile'
                  ? 'bg-[var(--zv-alias-surface-hover)] text-[var(--zv-alias-text-primary)] font-medium'
                  : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]'
              }`}
            >
              {t('settings.domain.profileScope', { profile: activeProfileLabel })}
            </button>
          </div>
        </div>
      )}

      {persistErrorKey && (
        <div
          data-testid="settings-persist-error"
          className="zv-settings__notice flex items-center justify-between"
        >
          <span>{t(persistErrorKey)}</span>
          {lastFailedEdit && (
            <button
              type="button"
              data-testid="settings-persist-retry"
              onClick={handleRetry}
              className="underline font-medium cursor-pointer ml-2"
            >
              {t('action.retry')}
            </button>
          )}
        </div>
      )}

      <div className="rounded-2xl border border-zv-line/65 bg-zv-surface/40 divide-y divide-zv-line/45 px-4">
        {definition.fields.map((field) => {
          const val = values[field.key] ?? field.defaultValue;
          const disabled = isFieldDisabled(field);
          return (
            <div key={field.key} className="zv-settings__row !border-0 py-3.5">
              <div className="zv-settings__row-info">
                <div className="zv-settings__row-title text-[13px] font-medium text-zv-primary">{t(field.labelKey)}</div>
                <div className="zv-settings__row-desc text-[11.5px] text-zv-muted mt-0.5">
                  {disabled
                    ? `${t(field.descriptionKey)} (${t('statusbar.state.unavailable')})`
                    : t(field.descriptionKey)}
                </div>
              </div>
              {field.type === 'boolean' ? (
                <label className="zv-settings__switch">
                  <input
                    type="checkbox"
                    data-testid={`setting-input-${field.key}`}
                    checked={Boolean(val)}
                    disabled={disabled}
                    onChange={(e) => handleFieldChange(field, e.target.checked)}
                    className="zv-settings__switch-input"
                  />
                  <span className="zv-settings__switch-slider" />
                </label>
              ) : field.type === 'select' && field.options ? (
                <select
                  data-testid={`setting-input-${field.key}`}
                  value={String(val)}
                  disabled={disabled}
                  onChange={(e) => handleFieldChange(field, e.target.value)}
                  className="h-8 rounded-xl border border-zv-line/70 bg-zv-canvas px-2.5 text-xs text-zv-primary outline-none focus:border-zv-primary transition-colors disabled:opacity-50"
                >
                  {resolveFieldOptions(field).map((opt) => {
                    const optKey = field.optionLabelKeys?.[opt];
                    return (
                      <option key={opt} value={opt}>
                        {optKey ? t(optKey) : opt}
                      </option>
                    );
                  })}
                </select>
              ) : field.type === 'number' ? (
                <input
                  type="number"
                  data-testid={`setting-input-${field.key}`}
                  value={Number(val)}
                  disabled={disabled}
                  onChange={(e) => handleFieldChange(field, Number(e.target.value))}
                  className="h-8 w-28 rounded-xl border border-zv-line/70 bg-zv-canvas px-2.5 font-mono text-xs text-zv-primary outline-none focus:border-zv-primary transition-colors disabled:opacity-50"
                />
              ) : (
                <input
                  type="text"
                  data-testid={`setting-input-${field.key}`}
                  value={String(val)}
                  disabled={disabled}
                  onChange={(e) => handleFieldChange(field, e.target.value)}
                  className="h-8 w-60 rounded-xl border border-zv-line/70 bg-zv-canvas px-2.5 text-xs text-zv-primary outline-none focus:border-zv-primary transition-colors disabled:opacity-50"
                />
              )}
            </div>
          );
        })}
      </div>

      {definition.id === 'usage' && (
        <div className="text-[11.5px] text-[var(--zv-alias-text-muted)] pt-3">
          {usageTelemetry
            ? t('settings.usage.activeTokens', { count: usageTelemetry.totalTokens })
            : t('statusbar.state.unavailable')}
        </div>
      )}
      {definition.id === 'gateway' && (
        <div className="pt-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-zv-line/60 bg-zv-raised/50 px-3 py-1 text-[12px] text-zv-secondary">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                gatewayStatus.connected ? 'bg-zv-success-solid' : 'bg-zv-muted/70'
              }`}
            />
            <span>
              {t('settings.gateway.liveStatus', {
                status: gatewayStatus.connected
                  ? gatewayStatus.url?.trim()
                    ? `${t('statusbar.state.connected')} (${gatewayStatus.url.trim()})`
                    : t('statusbar.state.connected')
                  : gatewayStatus.mode === 'disconnected'
                    ? t('statusbar.state.disconnected')
                    : t('statusbar.state.unavailable'),
              })}
            </span>
          </div>
        </div>
      )}
      {definition.id === 'chat' && (
        <div className="text-[11.5px] text-[var(--zv-alias-text-muted)] pt-3">
          {t('settings.chat.activeEffort', { effort: effortLabel })}
        </div>
      )}
      <DomainInteractiveWidgets
        domainId={definition.id}
        onComputerUseReadyChange={setComputerUseReady}
      />
      {definition.id === 'gateway' && <DomainInteractiveWidgets domainId="connections" />}
      {definition.id === 'model' && <ProviderRadarAndFoldersSection />}
      {definition.id === 'sessions' && <SessionImportPanel />}
    </div>
  );

  if (embedded) {
    return (
      <div data-testid={`settings-panel-${definition.id}`} className="pt-1">
        {panelContent}
      </div>
    );
  }

  return (
    <div data-testid={`settings-panel-${definition.id}`} className="space-y-4">
      <SettingsSection
        title={t(definition.titleKey)}
        description={t(definition.descriptionKey)}
      >
        {panelContent}
      </SettingsSection>
    </div>
  );
};

export const ADVANCED_PANEL_IDS: readonly string[] = [
  'execution',
  'terminal-backend',
  'computer-use',
  'toolset',
  'plugins',
  'pet',
];

export const GROUPED_REDUNDANT_PANEL_IDS: readonly string[] = [
  'connections',
  'endpoints',
  'local-models',
  ...ADVANCED_PANEL_IDS,
];

export interface AdvancedDomainPanelProps {
  readonly initialSection?: string;
  readonly onSelectSection?: (id: string) => void;
}

export const AdvancedDomainPanel: React.FC<AdvancedDomainPanelProps> = ({
  initialSection,
  onSelectSection,
}) => {
  const t = useTranslator();
  const sections = DOMAIN_PANEL_DEFINITIONS.filter((def) => ADVANCED_PANEL_IDS.includes(def.id));
  const [selectedId, setSelectedId] = useState<string>(
    initialSection && ADVANCED_PANEL_IDS.includes(initialSection)
      ? initialSection
      : (sections[0]?.id ?? 'execution'),
  );

  useEffect(() => {
    if (initialSection && ADVANCED_PANEL_IDS.includes(initialSection)) {
      setSelectedId(initialSection);
    }
  }, [initialSection]);

  const activeDef = sections.find((def) => def.id === selectedId) ?? sections[0];
  if (!activeDef) {
    return null;
  }

  return (
    <div data-testid="settings-advanced-group" className="space-y-5">
      <div className="space-y-4">
        <div>
          <h2 className="zv-settings__panel-title">
            {t('settings.panel.advanced.title')}
          </h2>
          <p className="zv-settings__panel-desc">
            {t('settings.panel.advanced.description')}
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-zv-line/45 bg-zv-sunken/70 p-1">
          {sections.map((section) => {
            const active = section.id === activeDef.id;
            return (
              <button
                key={section.id}
                type="button"
                data-testid={`settings-advanced-subtab-${section.id}`}
                onClick={() => {
                  setSelectedId(section.id);
                  onSelectSection?.(section.id);
                }}
                className={`rounded-lg px-2.5 py-1.5 text-[11.5px] whitespace-nowrap transition-all duration-150 cursor-pointer ${
                  active
                    ? 'bg-zv-canvas text-zv-primary font-medium shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t(section.titleKey)}
              </button>
            );
          })}
        </div>
      </div>
      <ManagedDomainPanel definition={activeDef} embedded />
    </div>
  );
};
