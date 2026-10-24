import {
  SiAirtable,
  SiAsana,
  SiAtlassian,
  SiDatadog,
  SiDiscord,
  SiFigma,
  SiGithub,
  SiGitlab,
  SiGmail,
  SiGooglecalendar,
  SiGoogledrive,
  SiGooglesheets,
  SiHuggingface,
  SiIntercom,
  SiJira,
  SiLinear,
  SiN8n,
  SiNetlify,
  SiNotion,
  SiPaypal,
  SiPostgresql,
  SiSentry,
  SiSpotify,
  SiSquare,
  SiStripe,
  SiSupabase,
  SiTelegram,
  SiTodoist,
  SiUnrealengine,
  SiVercel,
  SiWebflow,
  SiYoutube,
  SiZapier
} from '@icons-pack/react-simple-icons'
import { IconBrandSlack } from '@tabler/icons-react'
import type { ComponentType, SVGProps } from 'react'

export interface McpBrand {
  Icon: ComponentType<SVGProps<SVGSVGElement>>
  color: string
  monochrome?: boolean
}

export const MCP_BRAND_ICONS: Record<string, McpBrand> = {
  airtable: { Icon: SiAirtable, color: '#18BFFF' },
  asana: { Icon: SiAsana, color: '#F06A6A' },
  atlassian: { Icon: SiAtlassian, color: '#0052CC' },
  datadog: { Icon: SiDatadog, color: '#632CA6' },
  discord: { Icon: SiDiscord, color: '#5865F2' },
  figma: { Icon: SiFigma, color: '#F24E1E' },
  github: { Icon: SiGithub, color: '#181717', monochrome: true },
  gitlab: { Icon: SiGitlab, color: '#FC6D26' },
  gmail: { Icon: SiGmail, color: '#EA4335' },
  googlecalendar: { Icon: SiGooglecalendar, color: '#4285F4' },
  'google-calendar': { Icon: SiGooglecalendar, color: '#4285F4' },
  googledrive: { Icon: SiGoogledrive, color: '#4285F4' },
  'google-drive': { Icon: SiGoogledrive, color: '#4285F4' },
  googlesheets: { Icon: SiGooglesheets, color: '#34A853' },
  hugging_face: { Icon: SiHuggingface, color: '#FFD21E' },
  huggingface: { Icon: SiHuggingface, color: '#FFD21E' },
  intercom: { Icon: SiIntercom, color: '#6AFDEF' },
  jira: { Icon: SiJira, color: '#0052CC' },
  linear: { Icon: SiLinear, color: '#5E6AD2' },
  n8n: { Icon: SiN8n, color: '#EA4B71' },
  netlify: { Icon: SiNetlify, color: '#00C7B7' },
  notion: { Icon: SiNotion, color: '#000000', monochrome: true },
  paypal: { Icon: SiPaypal, color: '#003087' },
  postgres: { Icon: SiPostgresql, color: '#4169E1' },
  postgresql: { Icon: SiPostgresql, color: '#4169E1' },
  sentry: { Icon: SiSentry, color: '#362D59' },
  slack: { Icon: IconBrandSlack as ComponentType<SVGProps<SVGSVGElement>>, color: '#4A154B' },
  spotify: { Icon: SiSpotify, color: '#1DB954' },
  square: { Icon: SiSquare, color: '#3E4348', monochrome: true },
  stripe: { Icon: SiStripe, color: '#635BFF' },
  supabase: { Icon: SiSupabase, color: '#3FCF8E' },
  telegram: { Icon: SiTelegram, color: '#26A5E4' },
  todoist: { Icon: SiTodoist, color: '#E44332' },
  'unreal-engine': { Icon: SiUnrealengine, color: '#0E1128', monochrome: true },
  vercel: { Icon: SiVercel, color: '#000000', monochrome: true },
  webflow: { Icon: SiWebflow, color: '#146EF5' },
  youtube: { Icon: SiYoutube, color: '#FF0000' },
  zapier: { Icon: SiZapier, color: '#FF4A00' }
}

export const brandGlyphStyle = (brand: McpBrand): { color: string } | undefined =>
  brand.monochrome ? undefined : { color: brand.color }

const normalizeIdentifier = (val: string): string => val.toLowerCase().replace(/[^a-z0-9]/g, '')

export const brandFor = (name: string): McpBrand | null => {
  const targetKey = normalizeIdentifier(name)
  if (!targetKey) {
    return null
  }

  const entries = Object.entries(MCP_BRAND_ICONS)

  return (
    entries.find(([k]) => normalizeIdentifier(k) === targetKey)?.[1] ??
    entries.find(([k]) => targetKey.includes(normalizeIdentifier(k)))?.[1] ??
    null
  )
}
