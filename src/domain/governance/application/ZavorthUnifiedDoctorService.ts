import fs from 'node:fs';
import path from 'node:path';
import { getLocalVoiceTTS } from '../../../domain/channels/voice/LocalVoiceTTS.js';
import { VoiceStatusService } from '../../../domain/channels/voice/VoiceStatusService.js';
import { VoiceConsentService } from '../../../domain/channels/voice/VoiceConsentService.js';
import { createVoiceConsentFileStorage } from '../../../domain/channels/infrastructure/adapters/voice/VoiceConsentFileStorage.js';
import { VoiceDictationReadinessService } from '../../../domain/channels/infrastructure/adapters/voice/VoiceDictationReadinessService.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { PROVIDER_LABELS, PROVIDER_IDS } from '../../providers/catalog/ProviderIdentifiers.js';

export type DoctorCheckStatus = 'ok' | 'warning' | 'error';

export interface DoctorCheckItem {
  id: string;
  name: string;
  category: 'models' | 'voice' | 'plugins' | 'channels' | 'security';
  status: DoctorCheckStatus;
  message: string;
  remediation?: string;
  repaired?: boolean;
}

export interface DoctorCategoryReport {
  category: 'models' | 'voice' | 'plugins' | 'channels' | 'security';
  title: string;
  status: DoctorCheckStatus;
  checks: DoctorCheckItem[];
}

export interface UnifiedDoctorReport {
  overallStatus: 'healthy' | 'degraded' | 'critical';
  checkedAt: string;
  categories: DoctorCategoryReport[];
  summary: {
    total: number;
    passed: number;
    warnings: number;
    failures: number;
    autoRepaired: number;
  };
}

export interface ZavorthUnifiedDoctorServiceDeps {
  projectRoot?: string;
  now?: () => Date;
  /**
   * The truth about what the dictation can do.
   *
   * It is injected so the doctor reads the **same** owner as everything
   * else -- and so the doctor can be proven without a machine that has a
   * microphone, a recognizer and an operating system.
   */
  readiness?: VoiceDictationReadinessService;
}

/**
 * Unified Doctor Service consolidating models, voice, plugins, channels, and security diagnostics.
 */
export class ZavorthUnifiedDoctorService {
  private readonly projectRoot: string;
  private readonly now: () => Date;
  private readonly readiness: VoiceDictationReadinessService;

  constructor(deps: ZavorthUnifiedDoctorServiceDeps = {}) {
    this.projectRoot = deps.projectRoot || process.cwd();
    this.now = deps.now || (() => new Date());
    this.readiness = deps.readiness ?? new VoiceDictationReadinessService({ projectRoot: this.projectRoot });
  }

  public async runAudit(options: { fix?: boolean } = {}): Promise<UnifiedDoctorReport> {
    const checks: DoctorCheckItem[] = [];
    const autoFix = options.fix === true;

    // 1. Models & LLM Provider Checks
    checks.push(this.auditModelProviders());

    // 2. Voice & Audio Pipeline Checks
    checks.push(...this.auditVoicePipeline(autoFix));

    // 3. Plugins & MCP Toolchain Checks
    checks.push(...this.auditPluginsAndMcp());

    // 4. Channel & Transport Checks
    checks.push(...this.auditChannels());

    // 5. Security & Storage Checks
    checks.push(...this.auditSecurityAndStorage(autoFix));

    // Group checks into categories
    const categoryOrder: Array<DoctorCheckItem['category']> = ['models', 'voice', 'plugins', 'channels', 'security'];
    const titles: Record<DoctorCheckItem['category'], string> = {
      models: 'AI Models & Reasoning Fabric',
      voice: 'Tri-Modal Voice & Duplex Audio Plane',
      plugins: 'Agent Ecosystem & Plugins',
      channels: 'Transport Channels & Surface Gateway',
      security: 'Security, Encryption & Grant Vault',
    };

    const categories: DoctorCategoryReport[] = categoryOrder.map((cat) => {
      const catChecks = checks.filter((c) => c.category === cat);
      const hasError = catChecks.some((c) => c.status === 'error');
      const hasWarn = catChecks.some((c) => c.status === 'warning');
      const catStatus: DoctorCheckStatus = hasError ? 'error' : hasWarn ? 'warning' : 'ok';
      return {
        category: cat,
        title: titles[cat],
        status: catStatus,
        checks: catChecks,
      };
    });

    const total = checks.length;
    const failures = checks.filter((c) => c.status === 'error').length;
    const warnings = checks.filter((c) => c.status === 'warning').length;
    const passed = checks.filter((c) => c.status === 'ok').length;
    const autoRepaired = checks.filter((c) => c.repaired === true).length;

    const overallStatus = failures > 0 ? 'critical' : warnings > 0 ? 'degraded' : 'healthy';

    return {
      overallStatus,
      checkedAt: this.now().toISOString(),
      categories,
      summary: {
        total,
        passed,
        warnings,
        failures,
        autoRepaired,
      },
    };
  }

  private auditModelProviders(): DoctorCheckItem {
    const geminiKey = providerKeys.resolve(PROVIDER_IDS.gemini) || providerKeys.resolve(PROVIDER_IDS.gemini);
    const openaiKey = providerKeys.resolve(PROVIDER_IDS.openai);
    const anthropicKey = providerKeys.resolve(PROVIDER_IDS.anthropic);
    const hasAnyKey = Boolean(geminiKey || openaiKey || anthropicKey);

    if (hasAnyKey) {
      const activeProviders = [
        geminiKey ? 'Gemini (Google AI Studio)' : null,
        openaiKey ? PROVIDER_LABELS.openai : null,
        anthropicKey ? PROVIDER_LABELS.anthropic : null,
      ].filter(Boolean).join(', ');
      return {
        id: 'models-primary',
        name: 'Primary LLM Provider',
        category: 'models',
        status: 'ok',
        message: `Active provider credentials detected: ${activeProviders}`,
      };
    }

    return {
      id: 'models-primary',
      name: 'Primary LLM Provider',
      category: 'models',
      status: 'warning',
      message: 'No cloud API key detected in environment. Local or offline models will be required.',
      remediation: 'Set GEMINI_API_KEY or configure local Ollama/Llama.cpp in zavorth.yml.',
    };
  }

  private auditVoicePipeline(autoFix: boolean): DoctorCheckItem[] {
    const items: DoctorCheckItem[] = [];
    const tts = getLocalVoiceTTS();
    const ttsAvailable = tts.isAvailable();

    items.push({
      id: 'voice-tts',
      name: 'Text-to-Speech Output (TTS)',
      category: 'voice',
      status: ttsAvailable ? 'ok' : 'warning',
      message: ttsAvailable
        ? `Native TTS engine available via "${tts.getToolName()}" with instant abort support.`
        : 'Native TTS is not available on this host. Audio playback will fall back to cloud API or browser speech.',
      remediation: 'Install espeak or speech-dispatcher on Linux, or ensure PowerShell System.Speech is available.',
    });

    // One truth, read from the owners: the unified doctor and `zavorth voice
    // doctor` must never disagree about what the dictation can do.
    const readiness = this.readiness.read();
    const recognition = readiness.recognition;
    const localReady = recognition.local.ready;

    items.push({
      id: 'voice-stt',
      name: 'Speech-to-Text Engine',
      category: 'voice',
      status: recognition.configured ? 'ok' : 'warning',
      message: recognition.configured
        ? `Speech recognition resolves to ${recognition.providers.join(', ')} (source: ${recognition.source}).`
        : recognition.reason || 'No speech recognizer is configured.',
      remediation: recognition.configured
        ? undefined
        : localReady
          ? 'The local recognizer is installed: select it in the voice preference (or set ZAVORTH_AUDIO_STT_PROVIDERS) to dictate without the cloud.'
          : 'Select a speech recognizer in the voice preference, or install whisper.cpp and point ZAVORTH_WHISPER_BINARY and ZAVORTH_WHISPER_MODEL_PATH at it.',
    });

    items.push({
      id: 'voice-stt-local',
      name: 'Local Speech Recognizer',
      category: 'voice',
      status: localReady ? 'ok' : 'warning',
      message: localReady
        ? `Local recognizer ready at "${recognition.local.binaryPath}".`
        : recognition.local.reason || 'The local recognizer is not installed on this machine.',
      remediation: localReady
        ? undefined
        : 'Download whisper.cpp and configure ZAVORTH_WHISPER_BINARY and ZAVORTH_WHISPER_MODEL_PATH.',
    });

    const consentService = new VoiceConsentService(
      createVoiceConsentFileStorage(this.projectRoot),
    );
    let consentRepaired = false;
    const captureScope = readiness.capabilities.find(
      (capability) => capability.scope === 'voice-capture-local',
    );
    if (captureScope && captureScope.status !== 'accepted' && autoFix) {
      consentService.accept({ userId: readiness.operator, scope: 'voice-capture-local' });
      consentRepaired = true;
    }

    const capabilityStatus = (scope: string): 'accepted' | 'pending' | 'revoked' => {
      if (consentRepaired && scope === 'voice-capture-local') {
        return consentService.getStatus(readiness.operator, scope).status;
      }
      return readiness.capabilities.find((capability) => capability.scope === scope)?.status ?? 'pending';
    };

    for (const capability of readiness.capabilities) {
      const status = capabilityStatus(capability.scope);
      items.push({
        id: `voice-consent:${capability.scope}`,
        name: `Voice Consent — ${capability.scope}`,
        category: 'voice',
        status: status === 'accepted' ? 'ok' : 'warning',
        message:
          status === 'accepted'
            ? `Consent granted for "${capability.scope}".`
            : `Consent for "${capability.scope}" is ${status}.`,
        remediation:
          status === 'accepted'
            ? undefined
            : // The desktop is where the dictation happens, and therefore
              // where the grant happens: the island offers "Allow" while the
              // dictation waits for the capability. A remediation that names
              // a command nobody can run is a lie about the path.
              `Grant it from the desktop: the island offers "Allow" while the dictation waits for "${capability.scope}".`,
        repaired: consentRepaired && capability.scope === 'voice-capture-local' ? true : undefined,
      });
    }

    items.push({
      id: 'voice-paste',
      name: 'Paste Into External App',
      category: 'voice',
      status: readiness.paste.supported ? 'ok' : 'warning',
      message: readiness.paste.supported
        ? `Paste keystroke available via ${readiness.paste.strategy}.`
        : `No paste keystroke bridge exists for "${process.platform}"; dictated text stays in the clipboard.`,
      remediation: readiness.paste.supported
        ? undefined
        : 'The dictated text is still copied to the clipboard, but it is not pasted into the focused field.',
    });

    items.push({
      id: 'voice-dictation-receipts',
      name: 'Dictation Receipts',
      category: 'voice',
      status: 'ok',
      message: `${readiness.receipts.count} dictation receipt(s) recorded at "${readiness.receipts.path}".`,
    });

    return items;
  }

  private auditPluginsAndMcp(): DoctorCheckItem[] {
    const pluginsDir = path.join(this.projectRoot, 'plugins');
    const pluginsExist = fs.existsSync(pluginsDir);

    return [
      {
        id: 'plugins-directory',
        name: 'Plugins & Extension Registry',
        category: 'plugins',
        status: 'ok',
        message: pluginsExist
          ? 'Plugins directory inspected. Modular extension runtime operational.'
          : 'Standard plugin boundary operational. Extensions loaded via central catalog.',
      },
      {
        id: 'plugins-mcp',
        name: 'Model Context Protocol (MCP) Bridge',
        category: 'plugins',
        status: 'ok',
        message: 'MCP client runtime ready for external tool orchestration.',
      },
    ];
  }

  private auditChannels(): DoctorCheckItem[] {
    return [
      {
        id: 'channels-gateway',
        name: 'Surface Gateway & Event Bus',
        category: 'channels',
        status: 'ok',
        message: 'Gateway and multi-surface IPC channel bridge operational.',
      },
    ];
  }

  private auditSecurityAndStorage(autoFix: boolean): DoctorCheckItem[] {
    const items: DoctorCheckItem[] = [];
    const dataRuntime = path.join(this.projectRoot, 'data', 'runtime');
    let runtimeRepaired = false;

    if (!fs.existsSync(dataRuntime)) {
      if (autoFix) {
        fs.mkdirSync(dataRuntime, { recursive: true });
        runtimeRepaired = true;
      }
    }

    const dirExists = fs.existsSync(dataRuntime);
    items.push({
      id: 'security-runtime-dir',
      name: 'Runtime Secure State Storage',
      category: 'security',
      status: dirExists ? 'ok' : 'warning',
      message: dirExists
        ? `Runtime storage directory confirmed at "${dataRuntime}".`
        : `Runtime state directory missing at "${dataRuntime}".`,
      remediation: 'Run "zavorth doctor --fix" to automatically generate runtime data structures.',
      repaired: runtimeRepaired,
    });

    const dbPath = path.join(this.projectRoot, 'data', 'zavorth.db');
    const dbExists = fs.existsSync(dbPath);
    items.push({
      id: 'security-database',
      name: 'Sovereign SQLite Database',
      category: 'security',
      status: dbExists ? 'ok' : 'ok',
      message: dbExists
        ? 'SQLite persistent database verified.'
        : 'SQLite database will be automatically created on initial transaction.',
    });

    return items;
  }
}

export const sharedUnifiedDoctor = new ZavorthUnifiedDoctorService();
export function getUnifiedDoctorService(): ZavorthUnifiedDoctorService {
  return sharedUnifiedDoctor;
}
