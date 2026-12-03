/**
 * BrowserCdpSupervisorTool — Tool wrapper for browser CDP control.
 *
 * Exposes BrowserCdpSupervisorEnhanced functionality through the tool registry,
 * allowing the agent to control browsers via Chrome DevTools Protocol.
 *
 * Actions: connect, disconnect, navigate, evaluate, screenshot, frames, frameTree,
 * console, consoleErrors, injectBridge, setDialogPolicy, respondDialog, stats
 */

import { BaseTool } from './BaseTool.js';
import { BrowserCdpSupervisorEnhanced, type DialogPolicy } from './BrowserCdpSupervisorEnhanced.js';
import { assertPublicHttpTargetAllowed } from '../../../ai-gateway/lib/security/egressGuard.js';

const LOOPBACK_CDP_HOSTS = new Set(['localhost', '::1']);

function isLoopbackCdpHost(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/^\[|\]$/gu, '');
  if (LOOPBACK_CDP_HOSTS.has(normalized)) return true;
  return /^127(?:\.\d{1,3}){3}$/u.test(normalized)
    || /^::ffff:127(?:\.\d{1,3}){3}$/u.test(normalized);
}

export class BrowserCdpSupervisorTool extends BaseTool {
  public readonly name = 'browser_cdp_control';
  public readonly description = 'Attach to an externally owned browser over loopback CDP. The browser survives disconnect; Zavorth never closes it. Actions: connect, disconnect, navigate, evaluate, screenshot, frames, frameTree, console, consoleErrors, injectBridge, setDialogPolicy, respondDialog, stats, ownership';

  public readonly parameters = {
    type: 'object' as const,
    properties: {
      action: {
        type: 'string',
        enum: ['connect', 'disconnect', 'navigate', 'evaluate', 'screenshot', 'frames', 'frameTree', 'console', 'consoleErrors', 'injectBridge', 'setDialogPolicy', 'respondDialog', 'stats', 'ownership'],
        description: 'Action to perform.',
      },
      wsEndpoint: {
        type: 'string',
        description: 'Loopback WebSocket CDP endpoint (required for connect). Remote browsers must use a registered cloud provider.',
      },
      url: {
        type: 'string',
        description: 'URL to navigate to (for navigate action).',
      },
      expression: {
        type: 'string',
        description: 'JavaScript expression to evaluate (for evaluate action).',
      },
      frameId: {
        type: 'string',
        description: 'Frame ID for frame-specific operations.',
      },
      policy: {
        type: 'string',
        enum: ['must_respond', 'auto_dismiss', 'auto_accept'],
        description: 'Dialog handling policy (for setDialogPolicy action).',
      },
      accept: {
        type: 'boolean',
        description: 'Whether to accept the dialog (for respondDialog action).',
      },
      promptResponse: {
        type: 'string',
        description: 'Response for prompt dialogs (for respondDialog action).',
      },
      format: {
        type: 'string',
        enum: ['png', 'jpeg'],
        description: 'Screenshot format (default: png).',
      },
      limit: {
        type: 'number',
        description: 'Max entries for console log (default: 100).',
      },
    },
    required: ['action'],
  };

  private supervisor: BrowserCdpSupervisorEnhanced | null = null;
  private attachedEndpoint: string | null = null;

  async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || '');

    switch (action) {
      case 'connect': {
        const rawEndpoint = String(args.wsEndpoint || '').trim();
        if (!rawEndpoint) return 'Error: wsEndpoint is required for connect action.';
        if (this.supervisor?.isConnected) {
          return 'Error: Already attached to a browser. Disconnect before attaching to another endpoint; an external browser is reserved for one attachment at a time.';
        }

        let endpoint: string;
        try {
          endpoint = this.assertLoopbackCdpEndpoint(rawEndpoint);
        } catch (error: unknown) {
          return `Error: ${error instanceof Error ? error.message : String(error)}`;
        }

        if (this.supervisor) {
          await this.supervisor.disconnect().catch(() => undefined);
          this.supervisor = null;
          this.attachedEndpoint = null;
        }

        const supervisor = new BrowserCdpSupervisorEnhanced({
          browserWSEndpoint: endpoint,
          captureConsoleErrors: true,
          injectDialogBridge: true,
        });
        try {
          await supervisor.connect();
        } catch (error: unknown) {
          await supervisor.disconnect().catch(() => undefined);
          return `Error: Failed to attach to CDP endpoint: ${error instanceof Error ? error.message : String(error)}`;
        }
        this.supervisor = supervisor;
        this.attachedEndpoint = endpoint;
        return `Attached to externally owned browser at ${endpoint}. The browser survives disconnect; Zavorth will not close it.`;
      }

      case 'disconnect': {
        if (!this.supervisor) return 'Error: No active connection.';
        await this.supervisor.disconnect();
        this.supervisor = null;
        this.attachedEndpoint = null;
        return 'Detached from the externally owned browser. The browser keeps running.';
      }

      case 'ownership': {
        return [
          'Ownership: external',
          `Endpoint: ${this.attachedEndpoint ?? 'not attached'}`,
          `Connected: ${this.supervisor?.isConnected === true}`,
          'Browser survives disconnect: true',
          'Attachment policy: loopback-only, one attachment at a time',
        ].join('\n');
      }

      case 'navigate': {
        if (!this.supervisor) return 'Error: No active connection. Connect first.';
        const url = String(args.url || '');
        if (!url) return 'Error: url is required for navigate action.';
        try {
          await assertPublicHttpTargetAllowed(url, {
            serviceName: 'CDP browser navigation',
            allowPrivateEnvVar: 'ALLOW_PRIVATE_BROWSER_AUTOMATION_TARGETS',
          });
        } catch (error: unknown) {
          return `Error: ${error instanceof Error ? error.message : String(error)}`;
        }
        await this.supervisor.navigate(url);
        return `Navigated to ${url}`;
      }

      case 'evaluate': {
        if (!this.supervisor) return 'Error: No active connection. Connect first.';
        const expression = String(args.expression || '');
        if (!expression) return 'Error: expression is required for evaluate action.';
        const frameId = args.frameId ? String(args.frameId) : undefined;
        let result: unknown;
        if (frameId) {
          result = await this.supervisor.evaluateInFrame(frameId, expression);
        } else {
          result = await this.supervisor.evaluate(expression);
        }
        return `Result: ${JSON.stringify(result)}`;
      }

      case 'screenshot': {
        if (!this.supervisor) return 'Error: No active connection. Connect first.';
        const format = String(args.format || 'png') as 'png' | 'jpeg';
        const frameId = args.frameId ? String(args.frameId) : undefined;
        let data: string;
        if (frameId) {
          data = await this.supervisor.screenshotFrame(frameId, { format });
        } else {
          data = await this.supervisor.screenshot({ format });
        }
        return `Screenshot captured (${data.length} base64 chars). Format: ${format}`;
      }

      case 'frames': {
        if (!this.supervisor) return 'Error: No active connection. Connect first.';
        const frames = this.supervisor.getFrames();
        if (frames.length === 0) return 'No frames tracked.';
        return frames.map((f) => `${f.id}: ${f.url}`).join('\n');
      }

      case 'frameTree': {
        if (!this.supervisor) return 'Error: No active connection. Connect first.';
        const tree = await this.supervisor.getFrameTree();
        return this.formatFrameTree(tree, 0);
      }

      case 'console': {
        if (!this.supervisor) return 'Error: No active connection. Connect first.';
        const limit = Number(args.limit) || 100;
        const log = this.supervisor.getConsoleLog(limit);
        if (log.length === 0) return 'No console entries.';
        return log.map((e) => `[${e.type}] ${e.text}`).join('\n');
      }

      case 'consoleErrors': {
        if (!this.supervisor) return 'Error: No active connection. Connect first.';
        const limit = Number(args.limit) || 100;
        const errors = this.supervisor.getConsoleErrors(limit);
        if (errors.length === 0) return 'No console errors.';
        return errors.map((e) => `[${e.type}] ${e.text} (${e.url}:${e.line})`).join('\n');
      }

      case 'injectBridge': {
        if (!this.supervisor) return 'Error: No active connection. Connect first.';
        await this.supervisor.injectDialogBridge();
        return 'Dialog bridge injected.';
      }

      case 'setDialogPolicy': {
        if (!this.supervisor) return 'Error: No active connection. Connect first.';
        const policy = String(args.policy || 'auto_dismiss') as DialogPolicy;
        this.supervisor.setDialogPolicy(policy);
        return `Dialog policy set to: ${policy}`;
      }

      case 'respondDialog': {
        if (!this.supervisor) return 'Error: No active connection. Connect first.';
        const pending = this.supervisor.getPendingDialogs();
        if (pending.length === 0) return 'No pending dialogs.';
        const accept = args.accept !== false;
        const promptResponse = args.promptResponse ? String(args.promptResponse) : undefined;
        await this.supervisor.respondToDialog(pending[0], accept, promptResponse);
        this.supervisor.clearDialogQueue();
        return `Dialog responded: ${accept ? 'accepted' : 'dismissed'}`;
      }

      case 'stats': {
        if (!this.supervisor) return 'Error: No active connection. Connect first.';
        const stats = this.supervisor.getStats();
        return [
          `Connected: ${stats.connected}`,
          `Frames: ${stats.frames}`,
          `OOPIF Frames: ${stats.oopifFrames}`,
          `Console Entries: ${stats.consoleEntries}`,
          `Console Errors: ${stats.consoleErrors}`,
          `Dialogs Pending: ${stats.dialogsPending}`,
          `Dialogs Handled: ${stats.dialogsHandled}`,
          `Bridge Injected: ${stats.bridgeInjected}`,
        ].join('\n');
      }

      default:
        return `Unknown action: ${action}. Valid actions: connect, disconnect, navigate, evaluate, screenshot, frames, frameTree, console, consoleErrors, injectBridge, setDialogPolicy, respondDialog, stats, ownership`;
    }
  }

  /**
   * CDP attachment is loopback-only by contract. Remote browsers belong to a
   * registered cloud backend, never to a raw WebSocket chosen by the model.
   */
  private assertLoopbackCdpEndpoint(rawEndpoint: string): string {
    let parsed: URL;
    try {
      parsed = new URL(rawEndpoint);
    } catch {
      throw new Error('CDP endpoint must be a valid ws:// or wss:// URL.');
    }
    if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
      throw new Error('CDP endpoint must use ws:// or wss://.');
    }
    if (parsed.username || parsed.password) {
      throw new Error('CDP endpoint must not embed credentials.');
    }
    if (!isLoopbackCdpHost(parsed.hostname)) {
      throw new Error('CDP attachment is loopback-only. Use ws://127.0.0.1, ws://localhost, or ws://[::1]; remote browsers must go through a registered cloud provider.');
    }
    return parsed.toString();
  }

  private formatFrameTree(node: { id: string; url: string; name?: string; children: unknown[] }, indent: number): string {
    const prefix = '  '.repeat(indent);
    const name = node.name ? ` (${node.name})` : '';
    let result = `${prefix}${node.id}: ${node.url}${name}`;
    for (const child of node.children) {
      result += '\n' + this.formatFrameTree(child as { id: string; url: string; name?: string; children: unknown[] }, indent + 1);
    }
    return result;
  }
}
