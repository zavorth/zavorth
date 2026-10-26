import { CapabilityDefinition } from '../../contracts/capability/CapabilityContract.js';

/**
 * Governance capabilities: commands that govern how Zavorth modifies and
 * verifies its own workspace. Declared once here so every surface (Telegram,
 * shared surface, web console, gateway socket) inherits catalog, aliases and
 * menus without per-surface wiring. Execution stays with the shared-surface
 * workflow governance pack; no handler_action is attached on purpose.
 */
export const GOVERNANCE_CAPABILITIES: CapabilityDefinition[] = [
  {
    id: 'command-selfmod',
    label: 'Self Modification',
    type: 'workflow',
    description: 'Preview, apply and roll back self-modification changes (BUILD-mode and owner/trusted gated).',
    intent: 'self_modification',
    executor_preference: null,
    dispatch_mode: 'execution',
    requires_planning: false,
    routing_reason: 'Explicit command for guarded self-modification.',
    routing_confidence: 1,
    command: {
      command: 'selfmod',
      aliases: ['selfmodify'],
      description: 'Preview and roll back self-modification changes (chat approvals resolve via /approve).',
      usage: '[preview <file> -- <instruction>|goal -- <objective>|rollback <change_id>]',
      section: 'execution',
      hidden: false,
      privateMenu: true,
      groupMenu: false,
      explicit_executor: null,
      handler_action: null,
      handler_config: null,
    },
    matchers: [],
    allowed_command_types: ['/selfmod'],
  },
];
