export interface ThemeColorPalette {
  name: string
  primary: string
  background: string
  surface?: string
  accent: string
  glow?: string
  border: string
}

export interface ThemeSkinDefinition {
  id: string
  label: string
  description?: string
  palette: ThemeColorPalette
}
