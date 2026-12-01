import type { MeetingProviderProfile } from './MeetingProviderCatalog.js';

export const MEETING_LIFECYCLE_GLOBAL = '__zavorthMeetingLifecycle';
export const SLACK_JOIN_SETTLE_MS = 30_000;

export interface SlackHuddleLocation {
  readonly team?: string;
  readonly channel: string;
}

export function slackHuddleLocation(rawUrl: string): SlackHuddleLocation | undefined {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      !/(?:^|\.)slack\.com$/i.test(url.hostname)) return undefined;
    const huddle = url.pathname.match(/^\/huddle\/(?:([TE][A-Z0-9]{8,})\/)?([CGD][A-Z0-9]{8,})\/?$/);
    const client = url.hostname === 'app.slack.com'
      ? url.pathname.match(/^\/client\/([TE][A-Z0-9]{8,})\/([CGD][A-Z0-9]{8,})(?:\/.*)?$/)
      : undefined;
    const match = huddle || client;
    if (!match) return undefined;
    return {
      ...(match[1] ? { team: match[1] } : {}),
      channel: match[2],
    };
  } catch {
    return undefined;
  }
}

export function createMeetingOwnershipPrelude(
  profile: MeetingProviderProfile,
  sessionId: string,
  meetingUrl?: string,
): string {
  const expected = profile.id === 'slack-huddles' && meetingUrl
    ? slackHuddleLocation(meetingUrl)
    : undefined;
  if (!expected) {
    return `
      const meetingPageLocationMatches = () => true;
      const meetingPageWorkspaceBound = () => true;
      const meetingPageOwned = () => {
        const lifecycle = window[${JSON.stringify(MEETING_LIFECYCLE_GLOBAL)}];
        return !lifecycle || (lifecycle.sessionId === ${JSON.stringify(sessionId)} && lifecycle.leavePending !== true);
      };
    `;
  }
  return `
    const expectedSlackLocation = ${JSON.stringify(expected)};
    const parseSlackHuddleLocation = ${slackHuddleLocation.toString()};
    const meetingLifecycleState = () => window[${JSON.stringify(MEETING_LIFECYCLE_GLOBAL)}];
    const meetingPageLocationMatches = () => {
      const current = parseSlackHuddleLocation(location.href);
      if (!current || current.channel !== expectedSlackLocation.channel) return false;
      if (expectedSlackLocation.team) return current.team === expectedSlackLocation.team;
      const boundTeam = meetingLifecycleState()?.workspaceTeam;
      return !boundTeam || current.team === boundTeam;
    };
    const meetingPageWorkspaceBound = () => {
      const current = parseSlackHuddleLocation(location.href);
      if (!current || current.channel !== expectedSlackLocation.channel) return false;
      if (expectedSlackLocation.team) return current.team === expectedSlackLocation.team;
      return Boolean(current.team && meetingLifecycleState()?.workspaceTeam === current.team);
    };
    const meetingPageOwned = () => {
      const lifecycle = meetingLifecycleState();
      if (lifecycle?.sessionId !== ${JSON.stringify(sessionId)} || lifecycle.bindable === false ||
        lifecycle.leavePending === true) return false;
      if (!meetingPageLocationMatches() || !meetingPageWorkspaceBound()) return false;
      const member = ${JSON.stringify(profile.selectors.membership || [])}.some((selector) =>
        [...document.querySelectorAll(selector)].some((node) =>
          node?.isConnected !== false && !node?.hidden && node?.getAttribute?.('aria-hidden') !== 'true'
        )
      );
      return member;
    };
  `;
}
