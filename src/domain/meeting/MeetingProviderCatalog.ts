import net from 'node:net';
import { slackHuddleLocation } from './MeetingPageOwnership.js';

export interface MeetingProviderProfile {
  readonly id: 'google-meet' | 'zoom-meetings' | 'teams-meetings' | 'slack-huddles';
  readonly label: string;
  readonly hosts: readonly string[];
  readonly loginUrl: string;
  readonly selectors: {
    readonly continueInBrowser?: readonly string[];
    readonly guestName?: readonly string[];
    readonly join: readonly string[];
    readonly leave: readonly string[];
    readonly leaveConfirmation?: readonly string[];
    readonly inCall?: readonly string[];
    readonly membership?: readonly string[];
    readonly channelHeader?: readonly string[];
    readonly preview?: readonly string[];
    readonly previewMicrophone?: readonly string[];
    readonly confirmation?: readonly string[];
    readonly multiDevice?: readonly string[];
    readonly postCall?: readonly string[];
    readonly lobby?: readonly string[];
    readonly signIn?: readonly string[];
    readonly permissionPrompt?: readonly string[];
    readonly microphone?: readonly string[];
    readonly camera?: readonly string[];
    readonly captions?: readonly string[];
    readonly captionsOff?: readonly string[];
    readonly captionRows: readonly string[];
    readonly captionAuthor?: readonly string[];
    readonly captionText?: readonly string[];
  };
}

export const MEETING_PROVIDER_PROFILES: readonly MeetingProviderProfile[] = [
  {
    id: 'google-meet',
    label: 'Google Meet',
    hosts: ['meet.google.com'],
    loginUrl: 'https://meet.google.com/',
    selectors: {
      guestName: ['input[aria-label="Your name" i]', 'input[placeholder="Your name" i]'],
      join: [],
      leave: [],
      postCall: ['[data-meeting-ended="true"]'],
      lobby: [],
      signIn: ['form[action*="ServiceLogin" i]'],
      permissionPrompt: ['[data-permission-error="microphone"]'],
      microphone: [],
      camera: [],
      captions: [],
      captionsOff: [],
      captionRows: ['div[jsname="dsyhDe"]', 'div[jsname="tgaKEf"]'],
      captionText: ['div[jsname="tgaKEf"]'],
    },
  },
  {
    id: 'zoom-meetings',
    label: 'Zoom',
    hosts: ['zoom.us', 'zoom.com'],
    loginUrl: 'https://zoom.us/signin',
    selectors: {
      guestName: ['input#input-for-name'],
      join: ['button.preview-join-button'],
      leave: ['button[aria-label="Leave" i]'],
      leaveConfirmation: [
        'button.leave-meeting-options__btn',
        'button.zm-btn--danger',
        'button[aria-label="Leave Meeting" i]',
      ],
      postCall: ['.meeting-ended', '.post-meeting', '.leave-meeting-page'],
      lobby: ['.waiting-room-container', '[class*="waiting-room" i]', '[class*="waitingRoom"]'],
      signIn: ['a[href*="/signin"]', 'button[aria-label*="sign in" i]', 'form[action*="signin" i]', 'input[name="email"][type="email"]'],
      permissionPrompt: ['.pepc-permission-dialog'],
      microphone: [
        'button#preview-audio-control-button',
        'button[aria-label="mute my microphone" i]',
        'button[aria-label="unmute my microphone" i]',
      ],
      camera: ['button#preview-video-control-button', 'button.send-video-container__btn'],
      captions: [
        'a[aria-label*="Show Captions" i]',
        'a[aria-label="Captions" i]',
        '[role="button"][aria-label="Captions" i]',
      ],
      captionsOff: ['a[aria-label*="Hide Captions" i]'],
      captionRows: ['#live-transcription-subtitle'],
      captionAuthor: [
        '.zmu-data-selector-item__icon',
        '.live-transcription-subtitle__speaker',
        '[class*="transcription"][class*="speaker"]',
      ],
      captionText: [
        '.live-transcription-subtitle__item',
        '.live-transcription-subtitle__text',
        '[class*="transcription"][class*="text"]',
        '.live-transcription-subtitle__box',
      ],
    },
  },
  {
    id: 'teams-meetings',
    label: 'Microsoft Teams',
    hosts: ['teams.microsoft.com', 'teams.live.com'],
    loginUrl: 'https://teams.microsoft.com/v2/',
    selectors: {
      continueInBrowser: [
        '[data-tid="joinOnWeb"]',
        '[data-tid="joinOnWebButton"]',
        'button[data-tid="continue-on-browser"]',
      ],
      guestName: [
        'input[data-tid="prejoin-display-name-input"]',
        '[data-tid="prejoin-display-name-input"] input',
        'input[data-tid="guest-name-input"]',
      ],
      join: [
        'button[data-tid="prejoin-join-button"]',
        '[data-tid="prejoin-join-button"] button',
        'button[data-tid="join-now"]',
        'button[data-tid="join-button"]',
      ],
      leave: [
        'button#hangup-button',
        'button[data-tid="call-hangup"]',
        '[data-tid="call-hangup"] button',
        'button[data-tid="hangup-button"]',
        'button[data-tid="call-hangup-button"]',
      ],
      leaveConfirmation: [
        'button[data-tid="confirm-leave-button"]',
        'button[data-tid="leave-meeting-confirm"]',
        'button[data-tid="leave-call-confirm"]',
      ],
      postCall: [
        'button[data-tid="anon-meeting-end-screen-rejoin-button"]',
        '[data-tid="call-ended-screen"]',
        '[data-tid="post-call-screen"]',
        'button[data-tid="prejoin-rejoin-button"]',
      ],
      lobby: ['[data-tid="lobby-screen"]', '[data-tid="lobby-waiting-screen"]'],
      signIn: [
        'button[data-tid="signin-button"]',
        'button[data-tid="sign-in-button"]',
        '[data-tid="auth-signin"]',
        'input[name="loginfmt"]',
        'form[action*="login" i]',
      ],
      permissionPrompt: [
        '[data-tid="device-permission-prompt"]',
        '[data-tid="media-permission-prompt"]',
        '[data-tid="browser-permission-error"]',
      ],
      microphone: [
        'button[data-tid="toggle-mute"]',
        '[data-tid="toggle-mute"] button',
        'input[data-tid="toggle-mute"]',
        '[data-tid="toggle-mute"][role="switch"]',
        'button[data-tid="microphone-button"]',
      ],
      camera: [
        'button[data-tid="toggle-video"]',
        '[data-tid="toggle-video"] button',
        'input[data-tid="toggle-video"]',
        '[data-tid="toggle-video"][role="switch"]',
        'button[data-tid="camera-button"]',
      ],
      captions: ['button#closed-captions-button', '[role="menuitem"][title*="captions" i]'],
      captionsOff: [
        'button[data-tid="closed-captions-turn-off-button"]',
        'button#captions-panel-dismiss-button',
      ],
      captionRows: ['div[role="log"]'],
      captionAuthor: ['[data-tid="author"]'],
      captionText: ['[data-tid="closed-caption-text"]'],
    },
  },
  {
    id: 'slack-huddles',
    label: 'Slack Huddles',
    hosts: ['slack.com'],
    loginUrl: 'https://app.slack.com/client',
    selectors: {
      preview: ['[data-qa="huddle_join_preview_modal"]'],
      previewMicrophone: ['[data-qa="huddle_join_preview_mic_button"]'],
      confirmation: [
        '[data-qa="huddle_join_modal"]',
        '[data-qa="huddle_in_thread_speed_bump_modal"]',
      ],
      multiDevice: [
        '[data-qa="huddle_multi_device_modal_switch_device"]',
        '[data-qa="huddle_multi_device_modal_use_both_device"]',
      ],
      join: ['[data-qa="huddle_join_preview_modal_go"]'],
      leave: [
        '[data-qa="huddle_toolbar__leave_button"]',
        '[data-qa="huddle_mini_player_leave_button"]',
      ],
      inCall: [
        '[data-qa="huddle_toolbar__leave_button"]',
        '[data-qa="huddle_mini_player_leave_button"]',
        '[data-qa="huddle_sidebar_footer"]',
        '[data-qa="huddle_toolbar_buttons_center"]',
      ],
      membership: ['.p-huddle_channel_header_button--in_huddle'],
      channelHeader: ['.p-huddle_channel_header_button__container'],
      lobby: [],
      signIn: ['form[action*="signin" i]', 'input[name="email"]', 'input[type="password"]'],
      microphone: [
        'button[role="switch"][aria-label="Microphone"]',
        '[data-qa="huddle_sidebar_footer_mute_button"]',
        '[data-qa="segmented-mute-button-main"]',
        'button[aria-describedby="microphone-info"]',
      ],
      camera: ['button[role="switch"][aria-label="Camera"]'],
      captionsOff: [],
      captionRows: [
        '.p-huddle_closed_caption_event__wrapper',
        '[data-qa="huddle_transcribe_event"]',
      ],
      captionAuthor: ['.p-huddle_closed_caption_event__member_name'],
      captionText: [
        '.p-huddle_closed_caption_event__event_text span[data-qa="huddle_closed_caption_event"]',
        '[data-qa="huddle_transcribe_event"]',
      ],
    },
  },
] as const;

export function meetingProviderProfile(providerId: string): MeetingProviderProfile {
  const profile = MEETING_PROVIDER_PROFILES.find((candidate) => candidate.id === providerId);
  if (!profile) throw new Error(`Unknown meeting provider "${providerId}".`);
  return profile;
}

export function meetingHostMatches(profile: MeetingProviderProfile, hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  return profile.hosts.some((candidate) => host === candidate || host.endsWith(`.${candidate}`));
}

/**
 * Explicit Meeting URL policy seam.
 *
 * Production defaults to the canonical provider catalog allowlist. Additional
 * hosts can only be injected through an explicit policy instance (tests,
 * enterprise deployments); there is no global insecure switch, and the policy
 * never relaxes the loopback/private-network protection.
 */
export interface MeetingUrlPolicy {
  readonly allowedHosts?: readonly string[];
}

export type MeetingUrlValidation =
  | { readonly ok: true; readonly url: URL; readonly normalizedUrl: string }
  | { readonly ok: false; readonly message: string };

/** True when the host belongs to a canonical provider or to an explicitly injected host. */
export function meetingHostAllowed(hostname: string, policy: MeetingUrlPolicy = {}): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return false;
  if (MEETING_PROVIDER_PROFILES.some((profile) => meetingHostMatches(profile, host))) return true;
  return (policy.allowedHosts ?? []).some((candidate) => {
    const allowed = candidate.trim().toLowerCase();
    return allowed.length > 0 && (host === allowed || host.endsWith(`.${allowed}`));
  });
}

/**
 * Unified Meeting URL policy shared by the gateway adapters and the canonical
 * runtime: HTTPS only, no embedded credentials, no loopback/private targets,
 * and only canonical provider hosts (plus hosts injected through the explicit
 * policy seam). Every rejection fails closed.
 */
export function validateMeetingProviderUrl(
  rawUrl: string,
  policy: MeetingUrlPolicy = {},
): MeetingUrlValidation {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, message: 'Invalid meeting URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, message: 'Meeting URL must use https:.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, message: 'Meeting URL must not contain embedded credentials.' };
  }
  if (isDisallowedPrivateIp(parsed.hostname)) {
    return { ok: false, message: 'Meeting URL host cannot target loopback or private network ranges.' };
  }
  if (!meetingHostAllowed(parsed.hostname, policy)) {
    return { ok: false, message: 'Meeting URL host is not an allowed meeting provider host.' };
  }
  const normalized = `${parsed.protocol}//${parsed.hostname.toLowerCase()}${parsed.port ? `:${parsed.port}` : ''}${parsed.pathname}`;
  return { ok: true, url: parsed, normalizedUrl: normalized };
}

/** Blocks loopback, link-local, and RFC1918 targets before any URL is used. */
function isDisallowedPrivateIp(host: string): boolean {
  const bare = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (!bare) return true;
  if (
    bare === 'localhost' ||
    bare.endsWith('.localhost') ||
    bare.endsWith('.local') ||
    bare.endsWith('.internal')
  ) {
    return true;
  }
  const ipKind = net.isIP(bare);
  if (ipKind === 4) {
    const parts = bare.split('.').map((part) => Number(part));
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    return false;
  }
  if (ipKind === 6) {
    if (bare === '::1' || bare === '::') return true;
    if (bare.startsWith('fc') || bare.startsWith('fd') || bare.startsWith('fe80:')) return true;
    if (bare.startsWith('::ffff:')) {
      return isDisallowedPrivateIp(bare.slice(7));
    }
  }
  return false;
}

export function normalizeProviderMeetingUrl(
  profile: MeetingProviderProfile,
  rawUrl: string,
): string {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error(`${profile.label} meeting URLs must use HTTPS.`);
  }
  if (parsed.username || parsed.password || !meetingHostMatches(profile, parsed.hostname)) {
    throw new Error(`The URL is not a supported ${profile.label} meeting URL.`);
  }
  if (profile.id === 'slack-huddles' && !slackHuddleLocation(parsed.toString())) {
    throw new Error('Use a Slack huddle or channel URL that includes an uppercase channel ID.');
  }
  parsed.hash = '';
  return parsed.toString();
}
