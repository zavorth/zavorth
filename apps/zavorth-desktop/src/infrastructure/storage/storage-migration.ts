/**
 * Storage domain migration for Zavorth Desktop.
 *
 * Automatically migrates legacy local storage keys to canonical Zavorth semantic
 * domain keys on boot, ensuring zero data loss and persistent session lineage.
 */

export const STORAGE_KEY_MAP: Record<string, string> = {
  // Layout & Workspace
  'hermes.desktop.sidebarWidth': 'zavorth.workspace.sidebar_width',
  'hermes.desktop.sidebarCollapsed': 'zavorth.workspace.sidebar_collapsed',
  'hermes.desktop.sidebarSortMode': 'zavorth.workspace.sidebar_sort_mode',
  'hermes.desktop.sidebarShowArchived': 'zavorth.workspace.sidebar_show_archived',
  'hermes.desktop.sidebarProjectFilter': 'zavorth.workspace.sidebar_project_filter',
  'hermes.desktop.sidebarProfileFilter': 'zavorth.workspace.sidebar_profile_filter',
  'hermes.desktop.sidebarPrFilter': 'zavorth.workspace.sidebar_pr_filter',
  'hermes.desktop.workspaceOrder': 'zavorth.workspace.order',
  'hermes.desktop.workspaceParentOrder': 'zavorth.workspace.parent_order',
  'hermes.desktop.projectOrder': 'zavorth.projects.order',
  'hermes.desktop.workspaceCollapsed': 'zavorth.workspace.collapsed_nodes',
  'hermes.desktop.workspaceNodeOpen': 'zavorth.workspace.node_open',
  'hermes.desktop.dismissedAutoProjects': 'zavorth.projects.dismissed_auto',
  'hermes.desktop.dismissedWorktrees': 'zavorth.workspace.dismissed_worktrees',
  'hermes.desktop.panesFlipped': 'zavorth.workspace.panes_flipped',
  'hermes.desktop.rightRailActiveTab': 'zavorth.workspace.right_rail_tab',
  'hermes.desktop.removedWorktrees': 'zavorth.workspace.removed_worktrees',
  'hermes.desktop.layoutPresets.v2': 'zavorth.workspace.layout_presets.v2',
  'hermes.desktop.layoutPresets.v1': 'zavorth.workspace.layout_presets.v1',
  'hermes.desktop.paneStates.v1': 'zavorth.workspace.pane_states.v1',
  'hermes.desktop.routeTiles.v1': 'zavorth.workspace.route_tiles.v1',
  'hermes.desktop.tabStripDefault': 'zavorth.workspace.tabstrip_default',
  'hermes.desktop.sessionListDensity': 'zavorth.workspace.session_list_density',
  'hermes.desktop.statusbarVisible': 'zavorth.workspace.statusbar_visible',
  'hermes.desktop.statusbarHidden': 'zavorth.workspace.statusbar_hidden',
  'hermes.desktop.statusbarVisible.v2': 'zavorth.workspace.statusbar_visible.v2',
  'hermes.desktop.statusbarHidden.v2': 'zavorth.workspace.statusbar_hidden.v2',
  'hermes.desktop.workspace-cwd': 'zavorth.workspace.working_directory',
  'hermes.desktop.lastSessionId': 'zavorth.workspace.last_session_id',
  'hermes.desktop.lastRoute': 'zavorth.workspace.last_active_route',
  'hermes.desktop.hiddenStripTabs.v1': 'zavorth.workspace.hidden_strip_tabs',
  'hermes.desktop.titlebarAppActions': 'zavorth.workspace.titlebar_app_actions',

  // Orchestration & Sessions
  'hermes.desktop.sessionTiles.v1': 'zavorth.orchestration.session_cards.v1',
  'hermes.desktop.sessionTiles.v2': 'zavorth.canvas.session_matrix',
  'hermes.desktop.botChatSessions.v1': 'zavorth.orchestration.agent_threads.v1',
  'hermes.desktop.sessionColors': 'zavorth.orchestration.session_colors',
  'hermes.desktop.sessionSeenCounts': 'zavorth.orchestration.session_seen_counts',
  'hermes.desktop.unreadFinishedSessions': 'zavorth.orchestration.unread_finished_sessions',
  'hermes.desktop.sessionOwnerHints.v1': 'zavorth.orchestration.session_profile_affinity.v1',
  'hermes.desktop.sessionPreviews.v1': 'zavorth.orchestration.session_previews.v1',

  // Composer & LLM
  'hermes.desktop.composer.model': 'zavorth.composer.model',
  'hermes.desktop.composer.provider': 'zavorth.composer.provider',
  'hermes.desktop.composer.model.registry.local.default': 'zavorth.composer.model.registry.local.default',
  'hermes.desktop.composer.model-source': 'zavorth.composer.model_source',
  'hermes.desktop.composer.reasoning-effort': 'zavorth.composer.reasoning_effort',
  'hermes.desktop.composer.fast': 'zavorth.composer.fast_mode',
  'hermes.desktop.visible-models': 'zavorth.llm.visible_models',
  'hermes.desktop.model-presets': 'zavorth.llm.model_presets',
  'hermes.desktop.reasoning.collapsedByDefault': 'zavorth.composer.reasoning_collapsed',

  // Companion / Pet
  'hermes.desktop.pet-roam.v1': 'zavorth.companion.roam.v1',
  'hermes.desktop.pet-overlay-active.v1': 'zavorth.companion.overlay_active.v1',
  'hermes.desktop.pet-overlay-bounds.v1': 'zavorth.companion.overlay_bounds.v1',
  'hermes.desktop.petgen.provider': 'zavorth.companion.gen_provider',
  'hermes.desktop.petgen.remixConfirmed': 'zavorth.companion.remix_confirmed',

  // Profiles, Projects & VCS
  'hermes.desktop.profileRailVisible': 'zavorth.workspace.profile_rail_visible',
  'hermes.desktop.profileOrder': 'zavorth.profiles.order',
  'hermes.desktop.profileColors': 'zavorth.profiles.colors',
  'hermes.desktop.showAllProfiles': 'zavorth.profiles.show_all',
  'hermes.desktop.projectScope': 'zavorth.projects.active_scope',
  'hermes.desktop.prBranchBySession': 'zavorth.vcs.pr_branch_by_session',
  'hermes.desktop.prScannedSessions': 'zavorth.vcs.pr_scanned_sessions',
  'hermes.desktop.real-profile-prompt-dismissed': 'zavorth.profiles.real_consent_dismissed',

  // Review
  'hermes.desktop.reviewOpen': 'zavorth.review.drawer_open',
  'hermes.desktop.reviewCommitDefault': 'zavorth.review.commit_default',
  'hermes.desktop.reviewTreeMode': 'zavorth.review.tree_mode',
  'hermes.desktop.reviewSelectedPath': 'zavorth.review.selected_path',

  // Guidance, Tips, Tours
  'hermes.desktop.tips.last.v1': 'zavorth.guidance.tips_last.v1',
  'hermes.desktop.tips.next.v1': 'zavorth.guidance.tips_next.v1',
  'hermes.desktop.tours.v1': 'zavorth.guidance.tours.v1',
  'hermes.desktop.tutorials.lifetime.v1': 'zavorth.guidance.tutorials_lifetime.v1',

  // Voice & Media & Chat
  'hermes.desktop.autoSpeakReplies': 'zavorth.voice.auto_speak_replies',
  'hermes.desktop.reactions.v1': 'zavorth.social.reactions.v1',
  'hermes.desktop.vibeHearts.v1': 'zavorth.chat.vibe_hearts.v1',
  'hermes.desktop.threadScroll.v1': 'zavorth.chat.thread_scroll.v1',
  'hermes.desktop.toolView.technical': 'zavorth.chat.tool_view_technical',
  'hermes.desktop.toolDisclosure.v1': 'zavorth.chat.tool_disclosure.v1',
  'hermes.transcript-tail.v1': 'zavorth.ledger.transcript_tail.v1',
  'hermes.transcript-tail.v1-index': 'zavorth.ledger.transcript_tail.v1_index',
  'hermes.transcript-tail.v2-index': 'zavorth.ledger.transcript_tail.v2_index',
  'hermes.desktop.translucency.v2': 'zavorth.presentation.translucency.v2',
  'hermes.desktop.translucency.v1': 'zavorth.presentation.translucency.v1',
  'hermes.desktop.tips.rotation.v1': 'zavorth.guidance.tips_rotation.v1',
  'hermes.desktop.tips.retired.v1': 'zavorth.guidance.tips_retired.v1',
  'hermes.desktop.tips.shownAt.v1': 'zavorth.guidance.tips_shown_at.v1',
  'hermes.desktop.videoPlaybackSpeed': 'zavorth.presentation.video_playback_speed',
  'hermes.desktop.zoom.v1': 'zavorth.presentation.zoom.v1',
  'hermes.desktop.user-bubble-transparency.v1': 'zavorth.chat.bubble_transparency.v1',

  // Onboarding
  'hermes-onboarding-wizard-answers-v1': 'zavorth.onboarding.wizard_answers.v1',
  'hermes-onboarding-phase-v1': 'zavorth.onboarding.lifecycle_phase.v1',
  'hermes-desktop-onboarded-v1': 'zavorth.onboarding.completed.v1',

  // Presentation & Themes
  'hermes-desktop-backend-themes-v1': 'zavorth.theme.backend_catalog',
  'hermes-desktop-theme-v2': 'zavorth.theme.active_preset',
  'hermes-desktop-mode-v1': 'zavorth.theme.active_mode',
  'hermes-desktop-profile-themes-v1': 'zavorth.theme.profile_presets',
  'hermes-desktop-profile-modes-v1': 'zavorth.theme.profile_modes',
  'hermes-desktop-active-profile-v1': 'zavorth.theme.active_profile',
  'hermes-boot-background': 'zavorth.theme.boot_background',
  'hermes-boot-color-scheme': 'zavorth.theme.boot_color_scheme',
  'hermes-desktop-user-themes-v1': 'zavorth.theme.user_presets',

  // Plugins
  'hermes.plugin.hermes-bots.group-chats': 'zavorth.plugin.agents.group_channels',

  // Workspace layout & panes (F24.3 extension)
  'hermes.desktop.agentsGroupedByWorkspace': 'zavorth.workspace.agents_grouped',
  'hermes.desktop.sidebarAgentsGrouped.allProfiles': 'zavorth.workspace.agents_grouped_all_profiles',
  'hermes.desktop.sidebarCardRows': 'zavorth.workspace.sidebar_card_rows',
  'hermes.desktop.sidebarCronOpen': 'zavorth.workspace.sidebar_cron_open',
  'hermes.desktop.sidebarGrouping': 'zavorth.workspace.sidebar_grouping',
  'hermes.desktop.sidebarGrouping.allProfiles': 'zavorth.workspace.sidebar_grouping_all_profiles',
  'hermes.desktop.sidebarMessagingOpen': 'zavorth.workspace.sidebar_messaging_open',
  'hermes.desktop.sidebarRowMeta': 'zavorth.workspace.sidebar_row_meta',
  'hermes.desktop.sidebarShowAllSessions': 'zavorth.workspace.sidebar_show_all_sessions',
  'hermes.desktop.sidebarSortKey': 'zavorth.workspace.sidebar_sort_key',
  'hermes.desktop.sidebarStatusFilter': 'zavorth.workspace.sidebar_status_filter',
  'hermes.desktop.sidebar.gatewayGroups.v1': 'zavorth.workspace.gateway_groups.v1',
  'hermes.desktop.sessionOrder': 'zavorth.orchestration.session_order',
  'hermes.desktop.sessionOrder.manual': 'zavorth.orchestration.session_order_manual',
  'hermes.desktop.pinnedSessions': 'zavorth.orchestration.pinned_sessions',
  'hermes.desktop.pinnedSessions.remote.': 'zavorth.orchestration.pinned_sessions.remote.',
  'hermes.desktop.lastProfileByConnection': 'zavorth.orchestration.last_profile_by_connection',
  'hermes.desktop.layoutTree.v1': 'zavorth.workspace.layout_tree.v1',
  'hermes.desktop.layoutTree.v2': 'zavorth.workspace.layout_tree.v2',
  'hermes.desktop.layoutPreset.active': 'zavorth.workspace.layout_preset_active',
  'hermes.desktop.paneDockHeals.v1': 'zavorth.workspace.pane_dock_heals.v1',
  'hermes.desktop.paneShare.v1': 'zavorth.workspace.pane_share.v1',
  'hermes.desktop.dismissedPanes.v1': 'zavorth.workspace.dismissed_panes.v1',
  'hermes.desktop.floatingPanes.v1': 'zavorth.workspace.floating_panes.v1',
  'hermes.desktop.userPlacedPanes.v1': 'zavorth.workspace.user_placed_panes.v1',
  'hermes.desktop.terminalTakeover': 'zavorth.terminal.takeover',
  'hermes.desktop.terminals.v1': 'zavorth.terminal.sessions.v1',
  'hermes.desktop.files.showIgnored': 'zavorth.files.show_ignored',
  'hermes.desktop.gatewayRegistryState': 'zavorth.runtime.gateway_registry_state',
  'hermes.desktop.gatewaySurvivor': 'zavorth.runtime.gateway_survivor',

  // Composer popout & queue
  'hermes.desktop.composerPopout.enabled': 'zavorth.composer.popout_enabled',
  'hermes.desktop.composerPopout.gesturesEnabled': 'zavorth.composer.popout_gestures_enabled',
  'hermes.desktop.composerPopout.position': 'zavorth.composer.popout_position',
  'hermes.desktop.composerPopout.window.v1': 'zavorth.composer.popout_window.v1',
  'hermes.desktop.composerPopout.zones.v1': 'zavorth.composer.popout_zones.v1',
  'hermes.desktop.composerQueue.v1': 'zavorth.composer.queue.v1',

  // Presentation & UI prefs
  'hermes.desktop.backdrop.v1': 'zavorth.presentation.backdrop.v1',
  'hermes.desktop.completionSoundVariantId': 'zavorth.presentation.completion_sound_variant',
  'hermes.desktop.disableF12.v1': 'zavorth.presentation.disable_f12.v1',
  'hermes.desktop.hapticsMuted': 'zavorth.presentation.haptics_muted',
  'hermes.desktop.intro-splash.v1': 'zavorth.presentation.intro_splash.v1',
  'hermes.desktop.keepAwake.v1': 'zavorth.presentation.keep_awake.v1',
  'hermes.desktop.keybinds': 'zavorth.presentation.keybinds',
  'hermes.desktop.mdTableColumns.v1': 'zavorth.presentation.md_table_columns.v1',
  'hermes.desktop.pet-position.v2': 'zavorth.companion.position.v2',
  'hermes.desktop.previewTabs.v2': 'zavorth.preview.tabs.v2',
  'hermes.desktop.capabilities.catalogCardView': 'zavorth.capabilities.catalog_card_view',
  'hermes.desktop.capabilities.skillsSortDesc': 'zavorth.capabilities.skills_sort_desc',
  'hermes.desktop.capabilities.toolsetsSortDesc': 'zavorth.capabilities.toolsets_sort_desc',
  'hermes.desktop.collapsed-providers': 'zavorth.llm.collapsed_providers',
  'hermes.desktop.disabledPlugins.v1': 'zavorth.plugins.disabled.v1',
  'hermes.desktop.pluginDecisions.v2': 'zavorth.plugins.decisions.v2',
  'hermes.desktop.embed-allowed': 'zavorth.embed.allowed',
  'hermes.desktop.embed-mode': 'zavorth.embed.mode',
  'hermes.desktop.inflightTurnJournal.v1': 'zavorth.ledger.inflight_turn_journal.v1',
  'hermes.desktop.inflightTurnJournal.v2': 'zavorth.ledger.inflight_turn_journal.v2',
  'hermes.desktop.inflightTurnJournal.v2.migrated': 'zavorth.ledger.inflight_turn_journal.v2_migrated',
}

export const LEGACY_STORAGE_PREFIXES = {
  transcriptTail: 'hermes.transcript-tail.v2:',
  lastSessionId: 'hermes.desktop.lastSessionId.profile.',
  lastRoute: 'hermes.desktop.lastRoute.profile.',
  plugin: 'hermes.plugin.',
} as const

export function migrateLegacyStorage(): { migrated: number } {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { migrated: 0 }
  }

  let migrated = 0

  for (const [legacyKey, newKey] of Object.entries(STORAGE_KEY_MAP)) {
    const value = window.localStorage.getItem(legacyKey)
    if (value !== null) {
      if (window.localStorage.getItem(newKey) === null) {
        window.localStorage.setItem(newKey, value)
      }
      window.localStorage.removeItem(legacyKey)
      migrated++
    }
  }

  const allKeys = Object.keys(window.localStorage)
  for (const key of allKeys) {
    if (key.startsWith(LEGACY_STORAGE_PREFIXES.transcriptTail)) {
      const suffix = key.slice(LEGACY_STORAGE_PREFIXES.transcriptTail.length)
      const newKey = `zavorth.ledger.transcript_tail:${suffix}`
      const value = window.localStorage.getItem(key)
      if (value !== null) {
        if (window.localStorage.getItem(newKey) === null) {
          window.localStorage.setItem(newKey, value)
        }
        window.localStorage.removeItem(key)
        migrated++
      }
    } else if (key.startsWith(LEGACY_STORAGE_PREFIXES.lastSessionId)) {
      const suffix = key.slice(LEGACY_STORAGE_PREFIXES.lastSessionId.length)
      const newKey = `zavorth.workspace.last_session_id.profile.${suffix}`
      const value = window.localStorage.getItem(key)
      if (value !== null) {
        if (window.localStorage.getItem(newKey) === null) {
          window.localStorage.setItem(newKey, value)
        }
        window.localStorage.removeItem(key)
        migrated++
      }
    } else if (key.startsWith(LEGACY_STORAGE_PREFIXES.lastRoute)) {
      const suffix = key.slice(LEGACY_STORAGE_PREFIXES.lastRoute.length)
      const newKey = `zavorth.workspace.last_active_route.profile.${suffix}`
      const value = window.localStorage.getItem(key)
      if (value !== null) {
        if (window.localStorage.getItem(newKey) === null) {
          window.localStorage.setItem(newKey, value)
        }
        window.localStorage.removeItem(key)
        migrated++
      }
    } else if (key.startsWith(LEGACY_STORAGE_PREFIXES.plugin)) {
      const suffix = key.slice(LEGACY_STORAGE_PREFIXES.plugin.length)
      const newKey = `zavorth.plugin.${suffix}`
      const value = window.localStorage.getItem(key)
      if (value !== null) {
        if (window.localStorage.getItem(newKey) === null) {
          window.localStorage.setItem(newKey, value)
        }
        window.localStorage.removeItem(key)
        migrated++
      }
    }
  }

  return { migrated }
}
