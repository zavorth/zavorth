/**
 * Universal Localization Surface Contracts.
 *
 * Defines strictly typed UI, channel, provider, and tool surface structures.
 */

export interface CommonTranslations {
  save: string;
  saving: string;
  cancel: string;
  close: string;
  confirm: string;
  delete: string;
  refresh: string;
  retry: string;
  search: string;
  loading: string;
  create: string;
  creating: string;
  clear: string;
  enabled: string;
  disabled: string;
  active: string;
  inactive: string;
  status: string;
  actions: string;
  details: string;
  error: string;
  success: string;
  none: string;
}

export interface AppTranslations {
  title: string;
  tagline: string;
  chat: string;
  files: string;
  approvals: string;
  memory: string;
  plugins: string;
  channels: string;
  settings: string;
  workboard: string;
  automations: string;
  analytics: string;
}

export interface ChatTranslations {
  placeholder: string;
  send: string;
  stop: string;
  clearHistory: string;
  emptyState: string;
  tokens: string;
  thinking: string;
  errorOccurred: string;
}

export interface ChannelTranslations {
  title: string;
  description: string;
  primaryChannel: string;
  telegram: string;
  discord: string;
  slack: string;
  whatsapp: string;
  web: string;
  notConfigured: string;
  connected: string;
  disconnected: string;
}

export interface ProviderInterviewObservationTranslations {
  title: string;
  desc: string;
  choice: Record<string, string>;
}

export interface ProviderInterviewSection {
  choices: {
    title: string;
  };
  unreachable: ProviderInterviewObservationTranslations;
  tlsFailure: ProviderInterviewObservationTranslations;
  authRejected: ProviderInterviewObservationTranslations;
  forbidden: ProviderInterviewObservationTranslations;
  nonJson: ProviderInterviewObservationTranslations;
  noModelListing: ProviderInterviewObservationTranslations;
  unexpectedEnvelope: ProviderInterviewObservationTranslations;
}

export interface ProviderTranslations {
  title: string;
  description: string;
  primaryProvider: string;
  primaryModel: string;
  fallbackModel: string;
  apiKey: string;
  saveRoute: string;
  savedSuccessfully: string;
  saveFailed: string;
  interview?: ProviderInterviewSection;
}

export interface MnemosTranslations {
  title: string;
  description: string;
  searchFacts: string;
  recall: string;
  forget: string;
  totalFacts: string;
  noFactsRecorded: string;
}

export interface KanbanTranslations {
  title: string;
  description: string;
  backlog: string;
  inProgress: string;
  review: string;
  autoRepairLane: string;
  done: string;
  createTask: string;
  taskTitle: string;
  priority: string;
}

export interface AutoRepairTranslations {
  title: string;
  description: string;
  resolvingFailure: string;
  patchApplied: string;
  testsPassing: string;
  rollbackRecovered: string;
  incidentHistory: string;
}

export interface CodeGraphTranslations {
  title: string;
  description: string;
  symbolsIndexed: string;
  callGraph: string;
  impactAnalysis: string;
  callerDependencies: string;
}

export interface DiffReviewTranslations {
  title: string;
  description: string;
  riskRating: string;
  securityAudit: string;
  secretCheck: string;
  breakingChanges: string;
  approved: string;
  rejected: string;
}

export interface ApprovalTranslations {
  title: string;
  description: string;
  pendingApprovals: string;
  approve: string;
  reject: string;
  riskLevel: string;
  commandPreview: string;
  noPendingApprovals: string;
}

export interface SettingsTranslations {
  title: string;
  language: string;
  theme: string;
  logLevel: string;
  resetDefaults: string;
}

export interface ChannelApprovalPromptTranslations {
  entry: string;
  hint: string;
  clarificationNeeded: string;
}

export interface ChannelApprovalReceiptTranslations {
  approved: string;
  denied: string;
  notFound: string;
  resolvedApprovedElsewhere: string;
  resolvedDeniedElsewhere: string;
}

export interface ChannelApprovalBulkTranslations {
  approvedAll: string;
  deniedAll: string;
  approvedPartial: string;
  deniedPartial: string;
  notFound: string;
}

export interface ChannelApprovalOtherTranslations {
  armed: string;
  deniedWithReason: string;
  referencedNotFound: string;
}

export interface ChannelApprovalChoicesTranslations {
  once: string;
  session: string;
  always: string;
  defer: string;
  deny: string;
  other: string;
  header: string;
  descriptions: {
    once: string;
    session: string;
    always: string;
    defer: string;
    deny: string;
    other: string;
  };
}

export interface ChannelApprovalTranslations {
  prompt: ChannelApprovalPromptTranslations;
  receipt: ChannelApprovalReceiptTranslations;
  bulk: ChannelApprovalBulkTranslations;
  other: ChannelApprovalOtherTranslations;
  choices: ChannelApprovalChoicesTranslations;
}

export interface ConnectionTranslations {
  title: string;
  connectedSuccess: string;
  disconnectedSuccess: string;
  alreadyConnected: string;
  notConnected: string;
  unrecognizedTarget: string;
  rateLimitExceeded: string;
  apiKeyPrompt: string;
  localPathPrompt: string;
  oauthDeviceCodePrompt: string;
  catalogTitle: string;
  noActiveConnections: string;
  usageConnect: string;
  usageDisconnect: string;
  handshakeInProgress: string;
  pathVerificationFailed: string;
  apiKeyVerificationFailed: string;
  oauthClickLink: string;
  oauthEnded: string;
  activeConnectionsHeader: string;
  catalogEmpty: string;
  statusHeader: string;
  statusEmpty: string;
  guidanceLabel: string;
  reconnectHint: string;
  disconnectHint: string;
  localPathVerifiedSuffix: string;
  credentialsVaultSuffix: string;
  secretStoreFailed: string;
  deviceCodeFlowInstructions: string;
  missingDeviceVerificationUrl: string;
  oauthConnectedSuccess: string;
  oauthExchangeFailed: string;
  oauthListenerFailed: string;
  oauthConfigActive: string;
  catalogConnectHint: string;
  statusLabel: string;
  healthLabel: string;
  authLabel: string;
  connectedAtLabel: string;
  disconnectServiceHint: string;
}

export interface BotTranslations {
  toneUpdated: string;
  memoryInspected: string;
  memoryCleared: string;
  pipelineStarted: string;
  invalidSyntax: string;
  personaNotFound: string;
}

export interface CommandsTranslations {
  redeem: {
    title: string;
    missing_summary: string;
    missing_code: string;
    failed_title: string;
    success_title: string;
    permissions_granted: string;
    view_menu: string;
    usage_title: string;
    success: string;
    failed: string;
  };
}

export interface LegacyCliTranslations {
  chat: {
    assistant: string;
    empty_input: string;
    error: string;
    interrupted: string;
    thinking: string;
    you: string;
  };
  doctor: {
    checking: string;
    fail: string;
    pass: string;
    summary: string;
    title: string;
    warn: string;
  };
  errors: {
    channel_connection_failed: string;
    channel_not_configured: string;
    config_invalid: string;
    config_not_found: string;
    file_not_found: string;
    invalid_option: string;
    missing_argument: string;
    network_error: string;
    permission_denied: string;
    provider_connection_failed: string;
    provider_not_configured: string;
    runtime_already_running: string;
    runtime_not_started: string;
    timeout: string;
    unknown_command: string;
  };
  help: {
    commands: string;
    examples: string;
    more_info: string;
    options: string;
    title: string;
    usage: string;
  };
  instance: {
    already_exists: string;
    commands: {
      create: string;
      current: string;
      delete: string;
      list: string;
      switch: string;
    };
    created: string;
    created_at: string;
    current_default: string;
    current_instance: string;
    delete_active: string;
    deleted: string;
    description: string;
    env_hint: string;
    example_1: string;
    example_2: string;
    example_3: string;
    examples: string;
    has_config: string;
    has_creds: string;
    has_memory: string;
    invalid_name: string;
    list_header: string;
    list_marker: string;
    name_required: string;
    not_found: string;
    switch_hint: string;
    switch_no_change: string;
    switch_not_found: string;
    switched: string;
    title: string;
    unknown_action: string;
    usage: string;
    use_hint: string;
  };
  sessions: {
    costPartial: string;
    costUnknown: string;
  };
  setup: {
    api_key_prompt: string;
    cancelled: string;
    channel_select: string;
    language_select: string;
    provider_select: string;
    success: string;
    title: string;
  };
  start: {
    failed: string;
    started: string;
    starting: string;
    stopped: string;
    stopping: string;
  };
  status: {
    agent_state: string;
    autonomy: string;
    cognition: string;
    diagnose: string;
    do_now: string;
    eyebrow: string;
    general: string;
    memory_episodic: string;
    memory_procedural: string;
    memory_semantic: string;
    no_autonomy: string;
    pressure_critical: string;
    pressure_elevated: string;
    pressure_healthy: string;
    provider: string;
    recall_pressure: string;
    resources: string;
    sessions: string;
    state_pending: string;
    state_ready: string;
    title: string;
  };
  welcome: string;
  welcome_anonymous: string;
}

export interface LegacyCommonTranslations {
  actions: {
    approve: string;
    back: string;
    cancel: string;
    close: string;
    confirm: string;
    copy: string;
    create: string;
    defer: string;
    delete: string;
    edit: string;
    export: string;
    filter: string;
    import: string;
    next: string;
    open: string;
    paste: string;
    redo: string;
    refresh: string;
    reject: string;
    restart: string;
    retry: string;
    save: string;
    search: string;
    sort: string;
    start: string;
    stop: string;
    undo: string;
    update: string;
  };
  app: {
    mascot: string;
    name: string;
    tagline: string;
  };
  status: {
    active: string;
    blocked: string;
    error: string;
    idle: string;
    loading: string;
    offline: string;
    online: string;
    paused: string;
    ready: string;
    success: string;
    warning: string;
  };
  time: {
    days_ago: string;
    hours_ago: string;
    in_days: string;
    in_hours: string;
    in_minutes: string;
    in_seconds: string;
    minutes_ago: string;
    now: string;
    seconds_ago: string;
    today: string;
    tomorrow: string;
    yesterday: string;
  };
  units: {
    bytes: string;
    days: string;
    gigabytes: string;
    hours: string;
    kilobytes: string;
    megabytes: string;
    milliseconds: string;
    minutes: string;
    seconds: string;
  };
}

export interface LegacyDashboardTranslations {
  actions: {
    cancel: string;
    confirm: string;
    copy: string;
    delete: string;
    dismiss: string;
    edit: string;
    paste: string;
    retry: string;
    save: string;
  };
  chat: {
    attachments: string;
    clear: string;
    clearHistory: string;
    export: string;
    history: string;
    import: string;
    maxTokens: string;
    model: string;
    newConversation: string;
    placeholder: string;
    search: string;
    send: string;
    settings: string;
    streaming: string;
    systemPrompt: string;
    temperature: string;
    title: string;
  };
  errors: {
    forbidden: string;
    generic: string;
    network: string;
    notFound: string;
    timeout: string;
    unauthorized: string;
    validation: string;
  };
  home: {
    subtitle: string;
    welcome: string;
  };
  labels: {
    assistant: string;
    cost: string;
    model: string;
    system: string;
    timestamp: string;
    tokens: string;
    user: string;
  };
  notifications: {
    error: string;
    info: string;
    messageReceived: string;
    taskCompleted: string;
    warning: string;
  };
  sidebar: {
    about: string;
    conversations: string;
    help: string;
    newChat: string;
    settings: string;
  };
  status: {
    away: string;
    busy: string;
    connecting: string;
    disconnected: string;
    offline: string;
    online: string;
  };
}
