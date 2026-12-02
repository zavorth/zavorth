/**
 * Universal Localization Legacy Services Contracts.
 *
 * Defines strictly typed structures for desktop, errors, onboarding, quickstart,
 * and background services translation contracts.
 */

export interface LegacyDesktopTranslations {
  app: {
    loading: string;
    title: string;
  };
  approvals: {
    approve: string;
    no_pending: string;
    pending: string;
    reject: string;
    title: string;
  };
  chat: {
    clear: string;
    no_messages: string;
    placeholder: string;
    send: string;
    thinking: string;
  };
  notifications: {
    approval_needed: string;
    connection_lost: string;
    connection_restored: string;
    new_message: string;
    task_completed: string;
    task_failed: string;
  };
  settings: {
    language: string;
    provider: string;
    save: string;
    saved: string;
    theme: string;
    title: string;
  };
  sidebar: {
    approvals: string;
    automations: string;
    channels: string;
    chat: string;
    memory: string;
    providers: string;
    settings: string;
    skills: string;
    workspace: string;
  };
  workspace: {
    explorer: string;
    files: string;
    terminal: string;
    title: string;
  };
}

/** Copy fields for one failure situation (unified failure presentation, phase U1). */
export interface FailureCopyFields {
  whatHappened: string;
  likelyCause: string;
  nextStep: string;
}

/**
 * Copy for the unified failure presentation (`failure-presentation/v1`).
 * Keys derive deterministically from the taxon:
 * `errors.presentation.<class>.<code>.<field>` falling back to
 * `errors.presentation.<class>.default.<field>`. Code entries exist only
 * where the situation needs copy of its own; `operational` carries one
 * entry per code because each is a distinct user situation.
 */
/**
 * Line labels for rendering a failure presentation (phase U2, gate finding
 * L4). Renderers prefix each composed copy field with these instead of
 * hardcoding English. `resetsAt` is a full sentence template: `{resetsAt}`
 * receives the humanized clock time ('14:32') and `{until}` the compact
 * remaining window ('1h 05m').
 */
export interface FailurePresentationLabelFields {
  whatHappened: string;
  likelyCause: string;
  nextStep: string;
  try: string;
  details: string;
  resetsAt: string;
}

export interface LegacyErrorsPresentationTranslations {
  /** Fills `{provider}` when no provider label exists (EN 'the provider'). */
  providerFallback: string;
  labels: FailurePresentationLabelFields;
  aborted: { default: FailureCopyFields };
  authentication: { default: FailureCopyFields };
  authorization: { default: FailureCopyFields };
  invalid_request: { default: FailureCopyFields; content_policy: FailureCopyFields };
  malformed_response: { default: FailureCopyFields };
  network: { default: FailureCopyFields; timeout: FailureCopyFields };
  not_found: { default: FailureCopyFields };
  operational: {
    default: FailureCopyFields;
    invalid_workspace: FailureCopyFields;
    missing_config: FailureCopyFields;
    non_interactive_terminal: FailureCopyFields;
    permission_required: FailureCopyFields;
    policy_blocked: FailureCopyFields;
    provider_not_configured: FailureCopyFields;
    runtime_not_running: FailureCopyFields;
    unexpected: FailureCopyFields;
  };
  provider_unavailable: { default: FailureCopyFields };
  rate_limited: { default: FailureCopyFields; quota_exhausted: FailureCopyFields };
  unknown: { default: FailureCopyFields };
}

export interface LegacyErrorsTranslations {
  channel: {
    authentication_failed: string;
    connection_lost: string;
    message_send_failed: string;
    webhook_invalid: string;
  };
  generic: {
    conflict: string;
    forbidden: string;
    internal: string;
    invalid_input: string;
    not_found: string;
    not_implemented: string;
    not_supported: string;
    rate_limited: string;
    unauthorized: string;
    unexpected: string;
  };
  memory: {
    corrupted: string;
    load_failed: string;
    save_failed: string;
    search_failed: string;
  };
  presentation: LegacyErrorsPresentationTranslations;
  provider: {
    api_key_invalid: string;
    api_key_missing: string;
    model_not_found: string;
    quota_exceeded: string;
    rate_limit: string;
    timeout: string;
    unavailable: string;
  };
  security: {
    approval_expired: string;
    approval_required: string;
    dangerous_command: string;
    permission_denied: string;
    secret_detected: string;
  };
  skill: {
    execution_failed: string;
    invalid_manifest: string;
    load_failed: string;
    not_found: string;
  };
}

/**
 * Operator-facing diagnostics copy (`zavorth doctor model-runtime`).
 *
 * The doctor report is rendered by the presentation layer; the domain only
 * produces the snapshot. Every line of the report resolves through these
 * keys, so the same diagnostic reads in the operator's language.
 */
export interface LegacyDiagnosticsTranslations {
  modelRuntime: {
    title: string;
    engine: string;
    preferredProvider: string;
    none: string;
    notAvailable: string;
    route: string;
    routeResolved: string;
    routeCredential: string;
    routeCapabilities: string;
    routeEvidence: string;
    catalogLine: string;
    catalogCurrent: string;
    catalogStale: string;
    catalogMissing: string;
    catalogAge: string;
    evidenceItem: string;
    evidenceItemExpires: string;
    providerPlugins: string;
    noneRegistered: string;
    pluginEntry: string;
    circuitBreakers: string;
    noneRecorded: string;
    breakerEntry: string;
    fabricResilience: string;
    fabricCounts: string;
    noEventsYet: string;
    telemetry: string;
    surfaces: string;
    noAttemptsYet: string;
    surfaceEntry: string;
    contextPressure: string;
    noTurnsYet: string;
    contextPressureEntry: string;
    compactionRecommended: string;
    sessionJournal: string;
    sessionJournalHealthy: string;
    sessionJournalDegraded: string;
    sessionJournalMirror: string;
    sessionJournalSpend: string;
    sessionJournalSpendUnavailable: string;
    sessionJournalUnavailable: string;
    tokenPricing: string;
    tokenPricingReady: string;
    tokenPricingDegraded: string;
    tokenPricingUnavailable: string;
    fabricCircuitTransition: string;
    fabricFailoverProposed: string;
    fabricFailoverUnavailable: string;
    fabricRoutingAdvisory: string;
    fabricRetryIn: string;
  };
}

/**
 * Setup studio copy (the guided "First Light" setup flow).
 *
 * The review screens, the applied summary, the security notice and the live
 * hatch messages resolve through these keys.
 */
export interface LegacySetupStudioTranslations {
  firstLight: string;
  skillVerification: string;
  prompt: {
    review: string;
    apply: string;
    cancelled: string;
  };
  review: {
    title: string;
    provider: string;
    webSearch: string;
    channels: string;
    mnemos: string;
    home: string;
    automationEnabled: string;
    automationSkip: string;
    envUpdatesNone: string;
    envUpdates: string;
    noRuntimeStarted: string;
    sensitiveActions: string;
  };
  snapshot: {
    detected: string;
    notFound: string;
    notConfigured: string;
    none: string;
    isolatedMode: string;
    compatMode: string;
    profile: string;
    env: string;
    provider: string;
    model: string;
    channels: string;
    noRemoteChannel: string;
    tools: string;
    unsupportedHere: string;
    blockedByPolicy: string;
    capabilityAvailable: string;
    capabilityReceipts: string;
    capabilityActivation: string;
    capabilityStatus: string;
    modelNotSelected: string;
    modelNeedsProvider: string;
    modelNext: string;
    modelSelected: string;
    credentialSecret: string;
    noApiKey: string;
    liveValidation: string;
    localSurfaces: string;
    remoteSurfaces: string;
    unknownSenders: string;
    runtime: string;
    gateway: string;
    control: string;
    noAutoRestart: string;
    startLater: string;
    providerDeferred: string;
    providerSelected: string;
    envUpdatesNone: string;
    envUpdates: string;
    automationEnabled: string;
    automationSkip: string;
    previewOnly: string;
    guidedSetup: string;
    path: string;
    home: string;
    homeMode: string;
    skillGovernance: string;
    mode: string;
    config: string;
    section: string;
    skillGovernanceSummary: string;
    webSearch: string;
    mnemos: string;
    active: string;
    source: string;
    isolated: string;
    status: string;
    switch: string;
    migrate: string;
    governanceMode: string;
    governanceSwitchLater: string;
    noAutoStart: string;
    sensitiveWork: string;
    yes: string;
    no: string;
  };
  nextActions: {
    applySection: string;
    previewFull: string;
    preview: string;
    apply: string;
    checkReadiness: string;
    openControl: string;
    detailWritesAfterConfirmation: string;
    detailSafePreview: string;
    detailInteractive: string;
  };
  warnings: {
    apiKeyTooShort: string;
    telegramMissingAllowlist: string;
    mnemosBroadScope: string;
  };
  wizard: {
    steps: {
      security: { title: string; detail: string };
      existingConfig: { title: string; detailDetected: string; detailFresh: string };
      setupMode: { title: string; detailPreview: string; detailInteractive: string };
      provider: { title: string };
      channels: { title: string };
      webSearch: { title: string; detailNotInspected: string };
      skills: { title: string; detail: string; detailNotInspected: string };
      hooks: { title: string; detailConfigured: string; detailLater: string };
      gateway: { title: string };
      controlUi: { title: string; detailNotInspected: string };
      memory: { title: string };
      trust: { title: string; detailWarnings: string; detailGoverned: string };
      doctor: { title: string; detail: string };
      hatch: { title: string; detail: string };
    };
    pageTitle: {
      overview: string;
      provider: string;
      channels: string;
      skills: string;
      hatch: string;
    };
    pageIntent: {
      overview: string;
      provider: string;
      channels: string;
      skills: string;
      hatch: string;
    };
    secretLabel: {
      providerSecret: string;
      searchSecret: string;
      telegramBotToken: string;
      telegramAllowedUserIds: string;
      discordBotToken: string;
      slackBotToken: string;
      emailSmtpUrl: string;
    };
    /** Panel titles of the interactive wizard. */
    panelTitle: Record<string, string>;
    /** One prompt per named step of the interactive wizard. */
    prompt: Record<string, string>;
    /** Copy shown when the operator leaves the wizard. */
    cancelled: string;
    /**
     * Option labels and hints of the interactive wizard, per step. The
     * options are data (one entry per choice), so the shape is open; the code
     * reaches them through the typed key union.
     */
    option: Record<string, Record<string, { label?: string; hint?: string }>>;
    /** Notes shown by the wizard panels, grouped per panel. */
    panel: Record<string, Record<string, string>>;
  };
  sections: {
    securityWarning: string;
    workspace: string;
    plan: string;
    modelCheck: string;
    surfaces: string;
    readiness: string;
    capabilityActions: string;
    gatewayRuntime: string;
    home: string;
    skillGovernance: string;
    whatHappensNext: string;
    attention: string;
  };
  applied: {
    title: string;
    configuration: string;
    provider: string;
    channels: string;
    governance: string;
    memory: string;
    nextSteps: string;
    nextChat: string;
    nextProviders: string;
    nextChannels: string;
    nextDoctor: string;
    providerDeferred: string;
    channelsNone: string;
  };
  security: {
    localFirst: string;
    approval: string;
    pairing: string;
    keepSecrets: string;
    audit: string;
    compactRoutes: string;
    compactSandbox: string;
    compactNoSecrets: string;
  };
  hatch: {
    title: string;
    empty: string;
    failed: string;
    noRuntime: string;
  };
}

export interface LegacyOnboardingTranslations {
  conversation: {
    applied: string;
    apply_failed: string;
    confirmation_invalid: string;
    questions: {
      agent_name: {
        label: string;
        prompt: string;
      };
      detail_level: {
        label: string;
        prompt: string;
      };
      experience_profile: {
        label: string;
        prompt: string;
      };
      preferred_language: {
        label: string;
        prompt: string;
      };
      user_name: {
        label: string;
        prompt: string;
      };
    };
    review_preview: string;
  };
  progress: {
    almost_done: string;
    completing: string;
    step_of: string;
  };
  steps: {
    channels: {
      prompt: string;
      title: string;
    };
    complete: {
      learning_tip: string;
      next_steps: string;
      summary: string;
      title: string;
    };
    identity: {
      agent_name: string;
      title: string;
      user_name: string;
    };
    language: {
      en: string;
      prompt: string;
      pt: string;
      title: string;
    };
    provider: {
      api_key: string;
      prompt: string;
      title: string;
    };
    safety: {
      autonomous: string;
      balanced: string;
      conservative: string;
      prompt: string;
      title: string;
    };
  };
  welcome: {
    description: string;
    subtitle: string;
    title: string;
  };
}

export interface LegacyQuickstartTranslations {
  cancelled: string;
  channels: {
    discord_token: string;
    email_smtp: string;
    slack_token: string;
    telegram_token: string;
    telegram_users: string;
    title: string;
  };
  config_handling: {
    keep: string;
    prompt: string;
    reset: string;
    review: string;
  };
  config_issues: {
    doctor_hint: string;
    env_not_found: string;
    env_unreadable: string;
    no_api_keys: string;
    run_doctor: string;
    title: string;
  };
  existing_config: {
    channels: string;
    home: string;
    model: string;
    provider: string;
    title: string;
  };
  gateway: {
    installed: string;
    not_installed: string;
    reinstall: string;
    skip: string;
    start_cmd: string;
    title: string;
  };
  hatch: {
    browser: string;
    later: string;
    prompt: string;
    terminal: string;
    title: string;
  };
  headless: {
    cmd_apply: string;
    cmd_dry: string;
    cmd_json: string;
    docker_hint: string;
    message: string;
    non_interactive: string;
    or_run: string;
    ssh_hint: string;
  };
  home: {
    choose_custom: string;
    keep_current: string;
    path_prompt: string;
    prompt: string;
    use_isolated: string;
  };
  hooks: {
    hint: string;
    prompt: string;
    title: string;
  };
  marketplace: {
    help_info: string;
    help_install: string;
    help_list: string;
    help_publish: string;
    help_remove: string;
    help_search: string;
    help_title: string;
    help_update: string;
    info_not_found: string;
    install_already: string;
    install_from_file: string;
    install_from_repo: string;
    install_not_found: string;
    install_success: string;
    publish_exported: string;
    publish_invalid: string;
    publish_registered: string;
    publish_success: string;
    remove_not_installed: string;
    remove_success: string;
    search_no_results: string;
    search_results: string;
    update_not_installed: string;
    update_success: string;
  };
  memory: {
    custom: string;
    documents: string;
    downloads: string;
    local_metadata: string;
    local_summary: string;
    off: string;
    prompt: string;
    skip: string;
    title: string;
    vault_scope: string;
    whole_pc: string;
  };
  migration: {
    complete: string;
    path_prompt: string;
    prompt: string;
    skipped: string;
  };
  mode: {
    blank: string;
    blank_hint: string;
    complete: string;
    complete_hint: string;
    prompt_first_run: string;
    prompt_reconfigure: string;
    quickstart: string;
    quickstart_hint: string;
    safe: string;
    safe_hint: string;
  };
  provider: {
    all_providers: string;
    api_key_prompt: string;
    auto_detected: string;
    auto_selected: string;
    manual_prompt: string;
    models_prompt: string;
    more: string;
    none_found: string;
    select_prompt: string;
    skip: string;
    skip_hint: string;
    test_failed: string;
    testing: string;
    verified: string;
  };
  search: {
    brave: string;
    google: string;
    local: string;
    prompt: string;
    skip: string;
    title: string;
  };
  section: {
    title: string;
  };
  security: {
    confirm_first_run: string;
    confirm_reconfigure: string;
    short: string;
  };
  skill_governance: {
    casual: string;
    casual_hint: string;
    governed: string;
    governed_hint: string;
    prompt: string;
  };
  summary: {
    backup: string;
    channels_label: string;
    env_updated: string;
    governance: string;
    memory_label: string;
    model: string;
    next_steps: string;
    provider: string;
    step_channels: string;
    step_chat: string;
    step_doctor: string;
    step_providers: string;
    title: string;
  };
  wake_detector: {
    args_prompt: string;
    command_prompt: string;
    custom_command: string;
    default_local: string;
    disabled: string;
    prompt: string;
  };
  welcome: {
    banner_line1: string;
    banner_line2: string;
    subtitle: string;
    title: string;
  };
}

export interface LegacyServicesTranslations {
  approval: {
    approved: string;
    auto_approved: string;
    expired: string;
    rejected: string;
    requested: string;
  };
  /**
   * Unified approval-card engine copy (approval consolidation, phase C2).
   * Mirrors the engine's `cards.*` keys; the English belt inside
   * ApprovalCardEngine stays as the missing-catalog fallback.
   */
  cards: {
    title: string;
    queueTitle: string;
    item: string;
    ref: string;
    useButtons: string;
    noButtons: string;
    listPending: string;
    actions: {
      approve: {
        once: string;
        session: string;
        workspace: string;
        persistent: string;
      };
      reject: string;
    };
  };
  codex_remote: {
    active: string;
    active_profile: string;
    active_profile_now: string;
    enabled: string;
    permission_label: string;
    profile: string;
    profile_management: string;
    profiles_title: string;
    recent_tail: string;
    registry_health: string;
    running: string;
    tracked_sessions: string;
    visibility: string;
  };
  contract: {
    access_description: string;
    agents_description: string;
    agents_input_description: string;
    agmobile_description: string;
    aigateway_description: string;
    auto_attachment_description: string;
    auto_description: string;
    auto_input_description: string;
    automations_description: string;
    autorepair_description: string;
    autorepair_mode_description: string;
    bootstrap_description: string;
    changes_description: string;
    choice_run: string;
    codexremote_description: string;
    command_unavailable: string;
    commands_description: string;
    commands_input_description: string;
    computer_description: string;
    computer_input_description: string;
    device_description: string;
    device_input_description: string;
    ecosystem_description: string;
    evals_description: string;
    export_description: string;
    fleet_description: string;
    governance_description: string;
    help_description: string;
    hub_description: string;
    invoke_description: string;
    invoke_input_description: string;
    learn_description: string;
    learnskill_description: string;
    learnskill_source_description: string;
    learning_description: string;
    memory_description: string;
    model_description: string;
    model_name_description: string;
    model_provider_description: string;
    models_description: string;
    or_connector: string;
    plan_attachment_description: string;
    plan_description: string;
    plan_input_description: string;
    qa_description: string;
    replayloop_description: string;
    report_description: string;
    rolloutqa_description: string;
    schedule_description: string;
    schedules_description: string;
    selfupdate_description: string;
    selfupdate_force_description: string;
    setupagent_description: string;
    skills_description: string;
    skills_input_description: string;
    stability_description: string;
    status_description: string;
    strong_description: string;
    strong_mode_description: string;
    task_attachment_description: string;
    task_description: string;
    task_input_description: string;
    this_surface: string;
    trust_description: string;
    unschedule_description: string;
    vision_description: string;
    vision_input_description: string;
    watchmode_description: string;
    workflow_description: string;
    workflow_input_description: string;
    workflow_mode_description: string;
  };
  desktop: {
    active_grant: string;
    active_profile: string;
    aligned: string;
    approve_with: string;
    cli: string;
    commands: string;
    companion_control_unavailable: string;
    current_mode: string;
    effective_mode: string;
    effective_mode_now: string;
    expected_base_profile: string;
    hidden_by_default: string;
    mode_escalation_unavailable: string;
    no_active_grant_created: string;
    none: string;
    nothing: string;
    outside_mode_baseline: string;
    pending_mode_escalation: string;
    possible_escalations: string;
    product_mode_unavailable: string;
    recommend_restart: string;
    reject_with: string;
    resource_plane_unavailable: string;
    use_doctor_desktop: string;
    visible_surfaces: string;
    workspace_optimizer_unavailable: string;
  };
  guided_fixes: {
    no_pending: string;
  };
  learning: {
    candidate_pending: string;
    memory_consolidated: string;
    nudge_applied: string;
    skill_created: string;
    skill_improved: string;
  };
  learning_loop: {
    badge_workflows: string;
    badge_zero: string;
    header: string;
    nudge_compacted: string;
    nudge_created: string;
    nudge_improved: string;
    nudge_promote: string;
    nudge_reuse: string;
    nudge_review: string;
    nudge_tools: string;
    one_liner: string;
    status_disabled: string;
    status_drafts: string;
    status_enabled: string;
    status_improved: string;
    status_last_trigger: string;
    status_none: string;
    status_promoted: string;
    status_top_tools: string;
  };
  live_smartness: {
    no_selected_provider: string;
    runtime_failure: string;
    runtime_multi_pass: string;
    runtime_multi_token_mismatch: string;
    runtime_probe_pass: string;
    runtime_probe_token_mismatch: string;
    runtime_tool_missing: string;
  };
  llm_roles: {
    force_strong_off: string;
    force_strong_on: string;
    setup_prompt_body: string;
    setup_prompt_reply_hint: string;
    setup_prompt_suggestion: string;
    setup_prompt_surface: string;
    status_header: string;
    unconfigured_strong: string;
  };
  memory_runtime: {
    auto_local_only: string;
    auto_synced: string;
    local_saved: string;
    mem0_saved: string;
  };
  operations: {
    apply_after_approval: string;
    automation_action_completed: string;
    governed_reports: string;
    governed_schedules: string;
    mutation_shortcuts: string;
    next_step: string;
    plan_label: string;
    policy_change: string;
    posture: string;
    trust_plane_adjustment_applied: string;
    trust_plane_blocked: string;
    trust_plane_preview: string;
    trust_plane_title: string;
    trust_plane_updated: string;
  };
  provider: {
    connected: string;
    disconnected: string;
    fallback_activated: string;
    model_switched: string;
  };
  pulse: {
    active_task: string;
    active_task_fallback: string;
    approval_reason: string;
    approvals_pending: string;
    ask_zavorth: string;
    has_pending_approvals: string;
    headline_active_task: string;
    headline_approvals: string;
    headline_learning: string;
    headline_needs_attention: string;
    headline_ready: string;
    high_risk_action_card: string;
    last_activity: string;
    learning_pending: string;
    learning_reason: string;
    learning_up_to_date: string;
    natural_input_reason: string;
    no_pending_approvals: string;
    profile_dev_label: string;
    profile_dev_struct_changes: string;
    profile_dev_struct_plan: string;
    profile_dev_struct_risks: string;
    profile_dev_struct_validation: string;
    profile_dev_summary: string;
    profile_dev_tone: string;
    profile_executive_label: string;
    profile_executive_struct_decision: string;
    profile_executive_struct_evidence: string;
    profile_executive_struct_impact: string;
    profile_executive_struct_risk: string;
    profile_executive_summary: string;
    profile_executive_tone: string;
    profile_label: string;
    profile_mentor_label: string;
    profile_mentor_struct_action: string;
    profile_mentor_struct_understood: string;
    profile_mentor_struct_validate: string;
    profile_mentor_struct_why: string;
    profile_mentor_summary: string;
    profile_mentor_tone: string;
    profile_short_label: string;
    profile_short_struct_next: string;
    profile_short_struct_result: string;
    profile_short_struct_risk: string;
    profile_short_summary: string;
    profile_short_tone: string;
    review_approval: string;
    review_approvals: string;
    review_learning: string;
    sandbox: string;
    trust_risk: string;
    workspace: string;
  };
  receipt: {
    action: string;
    approved_by: string;
    created: string;
    duration: string;
    result: string;
  };
  scheduler: {
    no_tasks: string;
    task_completed: string;
    task_created: string;
    task_failed: string;
    task_paused: string;
    task_removed: string;
    task_resumed: string;
    task_started: string;
  };
  scheduler_runtime: {
    auto_paused: string;
    trigger_failed: string;
  };
  session_node: {
    base_capabilities: string;
    category: string;
    channel_label: string;
    chat_label: string;
    completed_recently: string;
    could_not_dispatch_message: string;
    could_not_open_derived_session: string;
    could_not_queue_invocation: string;
    could_not_read_history: string;
    derived_session_opened: string;
    high: string;
    low: string;
    message_dispatched: string;
    next_step: string;
    no_additional_summary: string;
    no_additional_summary_after_send: string;
    no_capabilities_declared: string;
    no_node_selected_for_history: string;
    no_node_selected_for_queue: string;
    no_pending_invocations: string;
    no_recent_invocations: string;
    node_in_focus: string;
    node_mesh_capabilities: string;
    node_mesh_history: string;
    node_mesh_invocation_queued: string;
    node_mesh_profiles: string;
    node_mesh_queue: string;
    none: string;
    none_registered: string;
    official_spawn_partial: string;
    paired: string;
    pairing_draft_created: string;
    pending_unit: string;
    profile: string;
    queue: string;
    recent: string;
    recent_invocation: string;
    risk: string;
    session_label: string;
    session_plane_unavailable: string;
    suggested_bootstrap: string;
    task_created_label: string;
    transport: string;
    zavorth_node_mesh: string;
  };
  selfmod: {
    apply: {
      apply_failed_rollback: string;
      change_id_not_found: string;
      change_id_other_user: string;
      changeset_applied: string;
      changeset_failed: string;
      file_changed: string;
      rollback_completed: string;
      rollback_interrupted: string;
      validation_failed_again: string;
    };
    preview: {
      build_failed: string;
      change_blocked: string;
      changeset_validation_failed: string;
      deep_validation_blocked: string;
      inform_goal: string;
      no_safe_files: string;
      no_registry: string;
    };
  };
  slash: {
    active: string;
    apply: string;
    apply_requested: string;
    candidates: string;
    consensus_failed: string;
    empty: string;
    learn_skill_failed: string;
    learn_skill_usage_title: string;
    materialized: string;
    messages: string;
    next: string;
    preview_truncated: string;
    quarantine: string;
    redacted: string;
    session: string;
    session_export: string;
    session_export_empty: string;
    session_export_failed: string;
    session_model_cleared: string;
    session_model_failed: string;
    session_model_route: string;
    session_model_updated: string;
    source_kind: string;
    status: string;
    subsequent_turns_note: string;
    usage: string;
    usage_by_model: string;
    write_full_file: string;
  };
  surface: {
    actions: string;
    approval_pending: string;
    capability_awaiting: string;
    error_ai_gateway: string;
    error_bridge_mobile: string;
    error_channel_flow: string;
    error_channel_mesh: string;
    error_codex_remote: string;
    error_companion_plane: string;
    error_desktop_plane: string;
    error_hub_action: string;
    error_layered_memory: string;
    error_learning_plane: string;
    error_memory_plane: string;
    error_mode_escalation: string;
    error_plugin_flow: string;
    error_plugin_plane: string;
    error_product_mode: string;
    error_remote_plane: string;
    error_selfmod: string;
    error_session_plane: string;
    error_tenant_action: string;
    error_transport_flow: string;
    error_workflow: string;
    error_workspace_optimizer: string;
    no_recent_workflow: string;
    permission_not_found: string;
    status_pending: string;
    status_ready: string;
  };
  swarm: {
    synthesis_completed: string;
    synthesis_started: string;
    task_assigned: string;
    task_completed: string;
    task_failed: string;
  };
  swarm_runtime: {
    batch_failed: string;
  };
  voice: {
    listening: string;
    processing: string;
    transcription: string;
    tts_generated: string;
    tts_generating: string;
  };
}

/**
 * Builtin catalog copy for the unified `services` namespace. Structurally a
 * subset of the migrated legacy services section, so generator-translated
 * leaves stay interchangeable with the legacy data they supersede.
 */
export type ServicesTranslations = Pick<LegacyServicesTranslations, 'cards' | 'selfmod'>;
