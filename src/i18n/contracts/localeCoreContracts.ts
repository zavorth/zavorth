/**
 * Universal Localization Core & Catalog Contracts.
 *
 * Defines strictly typed structures for Telegram, Trust-loop, zavorthControl,
 * and unified localization catalog schemas.
 */

import type {
  LegacyCliTranslations,
  LegacyCommonTranslations,
  LegacyDashboardTranslations,
  ChannelApprovalTranslations,
} from './localeSurfaceContracts.js';
import type {
  LegacyDesktopTranslations,
  LegacyDiagnosticsTranslations,
  LegacyErrorsTranslations,
  LegacyOnboardingTranslations,
  LegacyQuickstartTranslations,
  LegacyServicesTranslations,
  LegacySetupStudioTranslations,
} from './localeServicesContracts.js';

export interface LegacyTelegramTranslations {
  auth: {
    access_restricted: string;
    host_readonly: string;
    unauthorized_group_admin: string;
    unauthorized_sarcasm_1: string;
    unauthorized_sarcasm_2: string;
    unauthorized_sarcasm_3: string;
  };
  error: {
    broadcast_failed: string;
    dm_failed: string;
    startup_timeout: string;
    zavorthControl_failed: string;
  };
  inspection: {
    no_logs: string;
  };
  media: {
    audio_connectivity_en: string;
    audio_connectivity_es: string;
    audio_connectivity_pt: string;
    audio_inconsistent_en: string;
    audio_inconsistent_es: string;
    audio_inconsistent_pt: string;
    audio_processing_capability: string;
    audio_transcription_failed: string;
    document_no_text: string;
    document_prefix: string;
    document_reading_capability: string;
    document_reading_failed: string;
    document_truncated: string;
    image_attached: string;
    image_attached_prompt: string;
    path_not_returned: string;
    pdf_reader_missing: string;
    photo_analysis_failed: string;
    safety_detail_en: string;
    safety_detail_es: string;
    safety_detail_pt: string;
    transcription_unavailable: string;
    transcription_unavailable_detail: string;
    transcription_unavailable_fallback: string;
    unknown_error: string;
    unsupported_format: string;
    video_processing_capability: string;
    video_processing_failed: string;
  };
  mode: {
    operator_activated: string;
    operator_deactivated: string;
    operator_preparing: string;
    operator_resuming: string;
    operator_status_active: string;
    operator_status_inactive: string;
    presentation_activated: string;
    presentation_deactivated: string;
    presentation_status_active: string;
    presentation_status_inactive: string;
  };
  model: {
    fallback_off: string;
    fallback_on: string;
    role_usage: string;
    setup_applied: string;
    setup_cancelled: string;
    setup_confirm_nearest: string;
    setup_deferred: string;
    setup_failed: string;
    setup_prompt: string;
    setup_unclear: string;
    status_background: string;
    status_default: string;
    status_fallback: string;
    status_header: string;
    status_help: string;
    status_strong: string;
    strong_cleared: string;
    strong_turn_off: string;
    strong_turn_on: string;
    strong_unconfigured: string;
    switched_model: string;
    switched_provider: string;
    unrecognized: string;
  };
  output: {
    audio_sent: string;
    no_audio_method: string;
    tts_fallback: string;
  };
  pipeline: {
    close_help: string;
    missing_close_id: string;
    missing_objective: string;
    missing_stage: string;
    missing_step: string;
    missing_workflow_id: string;
    missing_workflow_id_resume: string;
    missing_workflow_objective: string;
    unknown_workflow: string;
    unknown_workflow_short: string;
    workflow_usage: string;
  };
  scheduler: {
    create_failed: string;
    id_required: string;
    invalid_format: string;
    removal: string;
    report_blocked: string;
    report_format: string;
    report_scheduled: string;
    report_usage: string;
    starting: string;
    task_list: string;
    task_list_empty: string;
    task_scheduled: string;
    usage: string;
  };
  security: {
    cleanup_error: string;
    clear_deleting: string;
    clear_empty: string;
    clear_error: string;
    deep_clean_started: string;
    host_unavailable: string;
    lock_error: string;
    lock_password_min: string;
    lock_success: string;
    locked: string;
    no_tracked_messages: string;
    not_locked: string;
    password_required: string;
    password_set: string;
    unlock_error: string;
    unlock_usage: string;
    unlocked: string;
    wrong_password: string;
  };
  selfmod: {
    build_mode_required: string;
    owner_required: string;
    private_only: string;
  };
  task: {
    file_not_found: string;
    operator_mode_redirect: string;
    unknown_command: string;
  };
  video: {
    description_fallback: string;
    description_fallback_full: string;
    gemini_skipped_long: string;
    no_subtitle: string;
    no_textual_content: string;
    no_transcript: string;
    no_transcript_or_inline: string;
    no_youtube_id: string;
    size_exceeded: string;
    transcription_failed: string;
  };
  wsl: {
    access_error: string;
    default_marker: string;
    shutting_down: string;
    starting: string;
    starting_distro: string;
    usage: string;
  };
  ytdlp: {
    captions_unavailable: string;
    ffmpeg_warning: string;
    no_audio_file: string;
    provision_warning: string;
    unavailable: string;
  };
  zavorthControl: {
    failed_to_start: string;
    public_url: string;
    remote_bridge: string;
    warnings: string;
  };
}

export interface LegacyTrustLoopTranslations {
  absorb: {
    quarantine: string;
    riskReport: string;
    title: string;
  };
  approval: {
    approved: string;
    decide: string;
    pending: string;
    rejected: string;
    title: string;
  };
  changePreview: {
    limited: string;
    title: string;
    unavailable: string;
  };
  honesty: {
    blocked: string;
    catalogOnly: string;
    live: string;
    needsSetup: string;
  };
  memoryPrivacy: {
    candidates: string;
    empty: string;
    forget: string;
    origin: string;
    title: string;
    why: string;
  };
  migration: {
    profile: string;
    title: string;
  };
  proof: {
    description: string;
    empty: string;
    ledger: string;
    title: string;
  };
  riskBudget: {
    autopilot: string;
    chipLabel: string;
    observer: string;
    operator: string;
    title: string;
  };
  riskWarning: {
    critical_blast_radius: string;
    network_mutation: string;
    secret_access: string;
    title: string;
  };
}

export interface LegacyZavorthControlTranslations {
  approvals: {
    approved: string;
    no_pending: string;
    pending: string;
    rejected: string;
    title: string;
  };
  channels: {
    active: string;
    add: string;
    configure: string;
    disconnect: string;
    inactive: string;
    title: string;
  };
  chat: {
    clear: string;
    export: string;
    no_messages: string;
    placeholder: string;
    send: string;
    thinking: string;
    title: string;
  };
  home: {
    quick_actions: string;
    recent_activity: string;
    status: string;
    title: string;
    welcome: string;
  };
  nav: {
    approvals: string;
    channels: string;
    chat: string;
    help: string;
    home: string;
    logs: string;
    memory: string;
    providers: string;
    settings: string;
    skills: string;
  };
  providers: {
    add: string;
    configure: string;
    connected: string;
    disconnected: string;
    remove: string;
    test_connection: string;
    testing: string;
    title: string;
  };
  settings: {
    appearance: string;
    general: string;
    language: string;
    save: string;
    saved: string;
    security: string;
    title: string;
  };
  skills: {
    available: string;
    configure: string;
    install: string;
    installed: string;
    marketplace: string;
    title: string;
    uninstall: string;
  };
}

export interface LocalizationCatalogLegacy {
  cli: LegacyCliTranslations;
  common: LegacyCommonTranslations;
  dashboard: LegacyDashboardTranslations;
  desktop: LegacyDesktopTranslations;
  diagnostics: LegacyDiagnosticsTranslations;
  errors: LegacyErrorsTranslations;
  onboarding: LegacyOnboardingTranslations;
  quickstart: LegacyQuickstartTranslations;
  services: LegacyServicesTranslations;
  setupStudio: LegacySetupStudioTranslations;
  telegram: LegacyTelegramTranslations;
  'trust-loop': LegacyTrustLoopTranslations;
  zavorthControl: LegacyZavorthControlTranslations;
}

export interface PluginTipTranslations {
  tip: {
    add_manifest: string;
    bind_all_capabilities: string;
    bind_capability: string;
    clear_block: string;
    declare_capabilities: string;
    declare_capability: string;
    enable_plugin: string;
    entrypoint_module: string;
    export_function: string;
    export_register: string;
    fast_register: string;
    install_enable: string;
  };
}

/** Partial view for locale catalogs whose migrated coverage is incomplete. */
export type DeepPartialTranslations<T> = {
  [K in keyof T]?: T[K] extends string ? string : DeepPartialTranslations<T[K]>;
};

export type LegacyCatalogSection = DeepPartialTranslations<LocalizationCatalogLegacy>;
export type PluginTipsSection = DeepPartialTranslations<PluginTipTranslations>;
export type ChannelApprovalSection = DeepPartialTranslations<ChannelApprovalTranslations>;

// ==== Migrated AI-gateway catalog contracts (generated by scripts/sync-gateway-i18n-catalogs.mjs) ====

/**
 * Recursive string tree mirroring the next-intl message JSON shape served at
 * src/ai-gateway/i18n/messages.
 */
export type LocalizedMessageTree = string | { [key: string]: LocalizedMessageTree };

/** Per-locale gateway message namespace tree seeded into localization catalogs. */
export interface GatewayCatalogSection {
  [namespace: string]: LocalizedMessageTree;
}
