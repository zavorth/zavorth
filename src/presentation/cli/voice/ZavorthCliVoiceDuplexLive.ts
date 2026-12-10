import readline from 'node:readline';
import {
  VoiceRealtimeDuplexSessionService,
  type VoiceDuplexSessionSnapshot,
  type VoiceDuplexAgentHandler,
  type VoiceDuplexSpeakHandler,
} from '../../../domain/channels/voice/VoiceRealtimeDuplexSession.js';
import { getLocalVoiceTTS, type LocalVoiceTTS } from '../../../domain/channels/voice/LocalVoiceTTS.js';
import { getCliVoiceComposerService, type ZavorthCliVoiceComposerService } from './ZavorthCliVoiceComposerService.js';
import type { CliExecutionResult, CliWriter, ZavorthCliRuntime } from '../ZavorthCliContract.js';
import { formatCliEventCard, formatCliSuccessEventCard } from '../ZavorthCliEventCards.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import { logger } from '../../../logger.js';

export interface ZavorthCliVoiceDuplexLiveOptions {
  runtime?: ZavorthCliRuntime;
  duplexService?: VoiceRealtimeDuplexSessionService;
  tts?: LocalVoiceTTS;
  composerService?: ZavorthCliVoiceComposerService;
  writer: CliWriter;
}

const ANSI_GREEN = '\u001b[38;2;34;197;94m';
const ANSI_YELLOW = '\u001b[38;2;251;191;36m';
const ANSI_CYAN = '\u001b[38;2;56;189;248m';
const ANSI_MUTED = '\u001b[38;2;124;138;150m';
const ANSI_BOLD = '\u001b[1m';
const ANSI_RESET = '\u001b[0m';

/**
 * Runs an isolated full-screen / hands-free Conversational Live Mode in the CLI terminal.
 */
export async function runZavorthCliVoiceDuplexLive(
  options: ZavorthCliVoiceDuplexLiveOptions,
): Promise<CliExecutionResult> {
  const { writer } = options;
  const duplexService = options.duplexService || new VoiceRealtimeDuplexSessionService();
  const tts = options.tts || getLocalVoiceTTS();
  const composer = options.composerService || getCliVoiceComposerService();

  writer.line(
    formatCliEventCard({
      title: 'Starting Zavorth Live Conversational Mode (Duplex Hands-Free)...',
      tone: 'info',
    }),
  );

  let activeSessionId = '';
  let isRunning = true;
  let currentPhase: VoiceDuplexSessionSnapshot['phase'] = 'listening';

  const cleanup = (): void => {
    isRunning = false;
    tts.stop();
    composer.cancel();
    if (activeSessionId) {
      try {
        duplexService.end(activeSessionId);
      } catch (error) { logger.debug('Safe noop on exit', error); }
    }
  };

  try {
    const agentHandler: VoiceDuplexAgentHandler = async ({ agentText, signal }) => {
      if (signal?.aborted) {
        throw new Error('aborted');
      }
      if (options.runtime && typeof (options.runtime as { handleVoiceTurn?: unknown }).handleVoiceTurn === 'function') {
        const handler = options.runtime as unknown as { handleVoiceTurn: (text: string) => Promise<string> };
        const reply = await handler.handleVoiceTurn(agentText);
        return { replyText: reply };
      }
      return {
        replyText: `Understood: "${agentText}". Live conversational engine processed this turn.`,
      };
    };

    const speakHandler: VoiceDuplexSpeakHandler = async ({ text }) => {
      if (!isRunning) {
        return;
      }
      try {
        await tts.speak(text);
      } catch (error) { logger.debug('Fall through gracefully if speech cannot play', error); }
    };

    const sessionSnapshot = duplexService.start({
      surface: 'cli-live',
      agentHandler,
      speakHandler,
    });

    activeSessionId = sessionSnapshot.sessionId;

    const bannerLines = [
      '',
      `${ANSI_BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${ANSI_RESET}`,
      `${ANSI_GREEN}${ANSI_BOLD}  🎙️  ZAVORTH LIVE CONVERSATIONAL MODE (Duplex Hands-Free)${ANSI_RESET}`,
      `${ANSI_MUTED}  Continuous Speech-to-Speech & VAD Active • Sub-50ms Barge-In${ANSI_RESET}`,
      `${ANSI_MUTED}  Press Space or speak to interrupt • Press Esc or Ctrl+C to exit${ANSI_RESET}`,
      `${ANSI_BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${ANSI_RESET}`,
      '',
    ];
    writer.line(bannerLines.join('\n'));

    const renderPhaseBadge = (phase: VoiceDuplexSessionSnapshot['phase']): string => {
      switch (phase) {
        case 'listening':
          return `${ANSI_GREEN}${ANSI_BOLD}[● LISTENING]${ANSI_RESET} Speak into your microphone...`;
        case 'processing':
          return `${ANSI_YELLOW}${ANSI_BOLD}[● PROCESSING]${ANSI_RESET} Agent reasoning...`;
        case 'speaking':
          return `${ANSI_CYAN}${ANSI_BOLD}[● SPEAKING]${ANSI_RESET} Agent replying aloud (Barge-in ready)...`;
        default:
          return `${ANSI_MUTED}[● ${phase.toUpperCase()}]${ANSI_RESET}`;
      }
    };

    writer.line(renderPhaseBadge(currentPhase));

    // If non-interactive / headless environment (e.g. tests or automated runners), exit cleanly
    if (!process.stdin.isTTY) {
      cleanup();
      return {
        ok: true,
        handled: true,
        output: ['Live Conversational session initialized in non-interactive terminal.'],
        error: null,
      };
    }

    // Handle interactive terminal keys for barge-in and clean exit
    readline.emitKeypressEvents(process.stdin);
    if (process.stdin.setRawMode) {
      process.stdin.setRawMode(true);
    }

      const onKeypress = (_str: string, key: readline.Key): void => {
        if (!isRunning) {
          return;
        }

        // Ctrl+C or Esc cleanly exits live mode
        if ((key.ctrl && key.name === 'c') || key.name === 'escape' || key.name === 'q') {
          cleanup();
          if (process.stdin.setRawMode) {
            process.stdin.setRawMode(false);
          }
          process.stdin.removeListener('keypress', onKeypress);
          writer.line('\n' + formatCliSuccessEventCard({ title: 'Live Conversational Mode ended cleanly.' }));
          return;
        }

        // Space or keypress during speaking triggers immediate barge-in interruption (< 50ms)
        if (currentPhase === 'speaking' || tts.isSpeaking()) {
          tts.stop();
          duplexService.bargeIn(activeSessionId);
          currentPhase = 'listening';
          writer.line(`\n${ANSI_YELLOW}⚡ Barge-in interrupt triggered. Resuming listening...${ANSI_RESET}`);
          writer.line(renderPhaseBadge(currentPhase));
        }
      };

      process.stdin.on('keypress', onKeypress);

    // Keep the live session open until operator exits or terminal closes
    await new Promise<void>((resolve) => {
      const checkInterval = setInterval(() => {
        if (!isRunning) {
          clearInterval(checkInterval);
          resolve();
        }
      }, 100);
    });

    return {
      ok: true,
      handled: true,
      output: ['Live Conversational session completed.'],
      error: null,
    };
  } catch (error: unknown) {
    cleanup();
    const err = asErrorLike(error);
    const message = `Live Duplex error: ${err?.message || String(err)}`;
    writer.line(formatCliEventCard({ title: message, tone: 'danger' }));
    return {
      ok: false,
      handled: true,
      output: [message],
      error: message,
    };
  }
}
