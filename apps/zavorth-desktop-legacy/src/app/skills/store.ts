import { Codecs, persistentAtom } from '@/lib/persisted'

// Per-view sort direction for the Capabilities lists — persisted so each tab
// remembers most/least-used across navigations and restarts.
export const $skillsSortDesc = persistentAtom('zavorth.capabilities.skills_sort_desc', true, Codecs.bool)
export const $toolsetsSortDesc = persistentAtom('zavorth.capabilities.toolsets_sort_desc', true, Codecs.bool)

// One browsing layout across Skills and Plugins; Installed keeps its own list.
export const $catalogCardView = persistentAtom('zavorth.capabilities.catalog_card_view', true, Codecs.bool)
