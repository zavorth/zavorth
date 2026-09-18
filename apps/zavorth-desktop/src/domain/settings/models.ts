export type AppearanceMode = 'system' | 'dark' | 'light'

export interface TranslucencySettings {
  enabled: boolean
  mode: 'glass' | 'clear'
  level: number
}

export interface DesktopPreferences {
  skin: string
  appearance: AppearanceMode
  translucency: TranslucencySettings
  soundEffects: boolean
  fontSize: number
  developerMode: boolean
}
