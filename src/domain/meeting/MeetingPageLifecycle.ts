import type { MeetingProviderProfile } from './MeetingProviderCatalog.js';
import {
  createMeetingOwnershipPrelude,
  MEETING_LIFECYCLE_GLOBAL,
  SLACK_JOIN_SETTLE_MS,
} from './MeetingPageOwnership.js';

export interface MeetingPageHealth {
  readonly url: string;
  readonly title: string;
  readonly inCall: boolean;
  readonly meetingEnded: boolean;
  readonly loginRequired: boolean;
  readonly lobbyWaiting: boolean;
  readonly captioning: boolean;
  readonly joinRequested: boolean;
  readonly microphonePermission?: 'granted' | 'denied' | 'prompt';
  readonly microphoneInputs?: readonly string[];
  readonly manualAction?: { readonly code: string; readonly message: string };
  readonly notes: readonly string[];
}

export function createMeetingLifecycleScript(
  profile: MeetingProviderProfile,
  options: {
    readonly sessionId: string;
    readonly guestName: string;
    readonly allowMicrophone: boolean;
    readonly autoJoin: boolean;
    readonly meetingUrl?: string;
  },
): string {
  return `async () => {
    const selectors = ${JSON.stringify(profile.selectors)};
    const providerId = ${JSON.stringify(profile.id)};
    const displayName = ${JSON.stringify(profile.label)};
    const sessionId = ${JSON.stringify(options.sessionId)};
    const guestName = ${JSON.stringify(options.guestName)};
    const allowMicrophone = ${JSON.stringify(options.allowMicrophone)};
    const autoJoin = ${JSON.stringify(options.autoJoin)};
    const globalName = ${JSON.stringify(MEETING_LIFECYCLE_GLOBAL)};
    const state = window[globalName]?.sessionId === sessionId
      ? window[globalName]
      : { sessionId, actions: {}, notes: [], joinRequestedAt: 0, leavePending: false };
    window[globalName] = state;
    ${createMeetingOwnershipPrelude(profile, options.sessionId, options.meetingUrl)}
    const clean = (value) => String(value || '').replace(/\\s+/gu, ' ').trim();
    const label = (node) => [
      node?.getAttribute?.('aria-label'),
      node?.getAttribute?.('data-tooltip'),
      node?.getAttribute?.('title'),
      node?.placeholder,
      node?.innerText,
      node?.textContent,
    ].filter(Boolean).join(' ').trim();
    const visible = (node) => Boolean(
      node && node.isConnected !== false && !node.hidden && !node.disabled &&
      node.getAttribute?.('aria-hidden') !== 'true' &&
      node.getAttribute?.('aria-disabled') !== 'true' &&
      node.getClientRects?.().length
    );
    const all = (query, root = document) => [...root.querySelectorAll(query)].filter(visible);
    const first = (values = []) => {
      for (const selector of values || []) {
        const node = all(selector)[0];
        if (node) return node;
      }
      return undefined;
    };
    const textControl = (pattern, root = document) =>
      all('button, a, [role="button"], [role="menuitem"]', root)
        .find((node) => pattern.test(label(node)));
    const once = (name, node, note) => {
      if (!node || state.actions[name]) return false;
      node.click();
      state.actions[name] = true;
      state.notes.push(note);
      return true;
    };
    const notesBefore = state.notes.length;
    const bodyText = clean(document.body?.innerText || document.body?.textContent);
    const host = location.hostname.toLowerCase();
    let microphonePermission;
    let microphoneInputs;
    let permissionProbeError;
    if (navigator.permissions?.query) {
      try {
        microphonePermission = (await navigator.permissions.query({ name: 'microphone' })).state;
      } catch (error) {
        permissionProbeError = String(error?.message || error);
      }
    }
    if (allowMicrophone && navigator.mediaDevices?.enumerateDevices) {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        microphoneInputs = devices.filter((device) => device.kind === 'audioinput')
          .map((device) => device.label || 'Unnamed audio input').slice(0, 32);
      } catch (error) {
        permissionProbeError = String(error?.message || error);
      }
    }
    const leave = first(selectors.leave) || textControl(/leave call|leave meeting|leave huddle/i);
    const inCallControl = leave || first(selectors.inCall) ||
      (providerId === 'google-meet' ? textControl(/leave call/i) : undefined);
    const membership = first(selectors.membership);
    const preview = first(selectors.preview);
    const confirmation = first(selectors.confirmation);
    const multiDevice = first(selectors.multiDevice);
    const slackSession = providerId === 'slack-huddles';
    const trackedSlackSession = ${JSON.stringify(profile.id === 'slack-huddles' && Boolean(options.meetingUrl))};
    const currentSlackLocation = trackedSlackSession ? parseSlackHuddleLocation(location.href) : undefined;
    if (trackedSlackSession && state.bindable === undefined && currentSlackLocation && meetingPageLocationMatches()) {
      state.bindable = !inCallControl;
    }
    if (trackedSlackSession && !state.workspaceTeam && currentSlackLocation?.team && state.bindable &&
      membership && inCallControl && !preview && !confirmation && !multiDevice) {
      state.workspaceTeam = currentSlackLocation.team;
    }
    const identityConflict = trackedSlackSession && !meetingPageLocationMatches();
    const inCall = Boolean(inCallControl && (
      !slackSession || (state.bindable === true && membership && !preview && !confirmation && !multiDevice &&
        meetingPageLocationMatches() && meetingPageWorkspaceBound())
    ));
    const joinSettling = Boolean(trackedSlackSession && state.joinRequestedAt &&
      Date.now() - state.joinRequestedAt < ${SLACK_JOIN_SETTLE_MS});
    const otherCallConflict = Boolean(trackedSlackSession && inCallControl && !inCall && !joinSettling &&
      !confirmation && !multiDevice);
    const sessionConflict = identityConflict || otherCallConflict;
    const canMutateSession = !sessionConflict && !confirmation && !multiDevice && !state.leavePending;
    const authorityHolds = () => {
      if (!canMutateSession) return false;
      if (!trackedSlackSession) return true;
      if (!meetingPageLocationMatches() || first(selectors.confirmation) || first(selectors.multiDevice)) return false;
      const liveControl = first(selectors.leave) || first(selectors.inCall);
      if (preview) return first(selectors.preview) === preview && !liveControl;
      if (inCall) return meetingPageOwned();
      return !liveControl || joinSettling;
    };
    if (inCall && trackedSlackSession) state.joinRequestedAt = 0;
    const postCall = first(selectors.postCall);
    const meetingEnded = Boolean(postCall) || (!inCall && /meeting (?:has )?ended|call (?:has )?ended|this huddle has ended/i.test(bodyText));
    const signInControl = first(selectors.signIn);
    const loginRequired = !inCall && (
      host === 'accounts.google.com' || host === 'login.microsoftonline.com' || host === 'login.live.com' ||
      /zoom\\.us\\/signin|slack\\.com\\/(?:signin|workspace-signin)/i.test(location.href) ||
      /use your google account|to continue to google meet|choose an account|find your workspace|sign in to (?:join|continue)|entre para continuar/i.test(bodyText) ||
      Boolean(signInControl && /sign in|log in|email|password/i.test(label(signInControl) + ' ' + bodyText.slice(0, 1000)))
    );
    const permissionNode = first(selectors.permissionPrompt);
    const permissionText = /permission needed|microphone problem|allow.*(?:microphone|camera)|blocked.*(?:microphone|camera)|permission.*(?:microphone|camera)/i.test(bodyText);
    const lobbyWaiting = !inCall && Boolean(first(selectors.lobby)) ||
      (!inCall && /waiting (?:for .* )?(?:to (?:join|let you in)|for approval)|host will let you in|request to join/i.test(bodyText));
    const passcodeRequired = !inCall && Boolean(first([
      'input[type="password"]',
      'input[id*="passcode" i]',
      'input[name*="passcode" i]',
      'input[aria-label*="passcode" i]',
    ]));
    const captchaRequired = !inCall && Boolean(first([
      'iframe[src*="recaptcha" i]',
      'iframe[title*="captcha" i]',
      '.g-recaptcha',
      '[data-sitekey]',
      '[class*="captcha" i]',
    ]));
    const continueBrowser = first(selectors.continueInBrowser) ||
      textControl(/join from browser|continue on this browser|join on the web|use the web app|continue without the app/i);
    if (!inCall && !loginRequired && continueBrowser && authorityHolds()) {
      once('continue-browser', continueBrowser, 'Continued in the browser client.');
    }
    const guestInput = first(selectors.guestName) || all('input').find((input) =>
      /enter your name|type your name|your name|display name/i.test(label(input))
    );
    if (!inCall && autoJoin && guestInput && !guestInput.value && authorityHolds()) {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      guestInput.focus();
      if (setter) setter.call(guestInput, guestName);
      else guestInput.value = guestName;
      guestInput.dispatchEvent(new Event('input', { bubbles: true }));
      guestInput.dispatchEvent(new Event('change', { bubbles: true }));
      state.notes.push('Filled the guest display name.');
    }
    const microphone = (preview ? first(selectors.previewMicrophone) : undefined) ||
      first(selectors.microphone) || textControl(/turn (?:off|on) microphone|mute my microphone|unmute my microphone/i);
    const camera = first(selectors.camera);
    const controlState = (node, kind) => {
      const text = label(node);
      if (kind === 'microphone') {
        if (/turn off microphone|mute my microphone/i.test(text)) return 'on';
        if (/turn on microphone|unmute my microphone/i.test(text)) return 'off';
      }
      if (kind === 'camera') {
        if (/turn off camera|stop video/i.test(text)) return 'on';
        if (/turn on camera|start video/i.test(text)) return 'off';
      }
      const checked = node?.getAttribute?.('aria-checked') ?? node?.getAttribute?.('aria-pressed');
      if (checked === 'true') return 'on';
      if (checked === 'false') return 'off';
      return undefined;
    };
    const findJoin = () => first(selectors.join) || textControl(
      providerId === 'google-meet' ? /join now|ask to join/i :
        providerId === 'slack-huddles' ? /^join huddle$/i : /join now|join meeting|ask to join/i
    );
    if (authorityHolds()) {
      if (!allowMicrophone) {
        const withoutDevices = textControl(/continue without (?:audio or video|microphone(?: and camera)?)|join without (?:audio|microphone)|not now/i);
        if (!inCall && withoutDevices) once('without-devices', withoutDevices, 'Continued without meeting devices for transcribe mode.');
      }
      const microphoneState = controlState(microphone, 'microphone');
      if (!inCall && microphoneState === 'on') {
        microphone.click();
        state.notes.push('Muted the meeting microphone before joining.');
      } else if (!allowMicrophone && microphoneState === 'on') {
        microphone.click();
        state.notes.push('Muted the meeting microphone for transcribe mode.');
      } else if (allowMicrophone && inCall && microphoneState === 'off') {
        once('enable-microphone', microphone, 'Enabled the isolated synthetic Meeting microphone for realtime participation.');
      }
      if (controlState(camera, 'camera') === 'on') {
        camera.click();
        state.notes.push('Turned off the meeting camera.');
      }
      const captionsOff = first(selectors.captionsOff);
      const captions = first(selectors.captions) || textControl(/turn on captions|show captions/i);
      if (inCall && !captionsOff && captions) once('captions', captions, 'Enabled provider captions for transcription.');
    }
    const blocked = loginRequired || meetingEnded || passcodeRequired || captchaRequired || !canMutateSession ||
      (allowMicrophone && (microphonePermission === 'denied' || permissionNode || permissionText));
    if (!inCall && autoJoin && !blocked && !lobbyWaiting) {
      const join = findJoin();
      if (join && authorityHolds() && once('join', join, 'Requested to join the meeting.') && trackedSlackSession) {
        state.joinRequestedAt = Date.now();
      }
    }
    let manualAction;
    if (loginRequired) {
      manualAction = { code: 'login_required', message: 'Sign in to ' + displayName + ' in the persistent Zavorth browser profile, then retry.' };
    } else if (passcodeRequired) {
      manualAction = { code: 'meeting_passcode_required', message: 'This meeting requires a passcode. Use a provider join URL that includes the passcode, then retry.' };
    } else if (captchaRequired) {
      manualAction = { code: 'captcha_required', message: 'Complete the provider verification in the Zavorth browser, then retry.' };
    } else if (multiDevice) {
      manualAction = { code: 'meeting_session_conflict', message: 'This ' + displayName + ' account is already in a huddle on another device. Resolve the device prompt, then retry.' };
    } else if (confirmation) {
      manualAction = { code: 'meeting_confirmation_required', message: 'Complete the ' + displayName + ' confirmation, then retry.' };
    } else if (sessionConflict) {
      manualAction = { code: 'meeting_session_conflict', message: 'The tracked ' + displayName + ' tab no longer proves ownership of the requested call. Return to the requested huddle and resolve any other active call, then retry.' };
    } else if (allowMicrophone && microphonePermission === 'denied') {
      manualAction = { code: 'microphone_permission_required', message: 'Allow microphone access for ' + displayName + ' in the browser and operating system, then retry.' };
    } else if (allowMicrophone && (permissionNode || permissionText)) {
      manualAction = { code: 'media_permission_required', message: 'Resolve the meeting device permission prompt in the Zavorth browser, then retry.' };
    } else if (lobbyWaiting) {
      manualAction = { code: 'admission_required', message: 'Ask the host to admit the Zavorth participant.' };
    }
    return {
      url: location.href,
      title: document.title,
      inCall: inCall && meetingPageOwned(),
      meetingEnded,
      loginRequired,
      lobbyWaiting: Boolean(lobbyWaiting),
      captioning: Boolean(first(selectors.captionRows)),
      joinRequested: Boolean(state.actions.join),
      ...(microphonePermission ? { microphonePermission } : {}),
      ...(microphoneInputs ? { microphoneInputs } : {}),
      ...(manualAction ? { manualAction } : {}),
      notes: [
        ...state.notes.slice(notesBefore),
        ...(permissionProbeError ? ['Media permission probe: ' + permissionProbeError] : []),
      ],
    };
  }`;
}

export function createMeetingLeaveScript(
  profile: MeetingProviderProfile,
  options: { readonly sessionId?: string; readonly meetingUrl?: string } = {},
): string {
  return `async () => {
    const selectors = ${JSON.stringify(profile.selectors)};
    ${createMeetingOwnershipPrelude(profile, options.sessionId || '', options.meetingUrl)}
    const visible = (node) => Boolean(node && node.isConnected !== false && !node.disabled && node.getClientRects?.().length);
    const first = (values = []) => {
      for (const selector of values || []) {
        const node = [...document.querySelectorAll(selector)].find(visible);
        if (node) return node;
      }
      return undefined;
    };
    const textControl = (pattern) => [...document.querySelectorAll('button, a, [role="button"]')]
      .find((node) => visible(node) && pattern.test([
        node.getAttribute?.('aria-label'), node.getAttribute?.('title'), node.innerText, node.textContent,
      ].filter(Boolean).join(' ')));
    const canLeave = meetingPageOwned() && !first(selectors.confirmation) && !first(selectors.multiDevice);
    const leave = canLeave ? first(selectors.leave) || textControl(/leave call|leave meeting|leave huddle/i) : undefined;
    if (leave) {
      leave.click();
      const lifecycle = window[${JSON.stringify(MEETING_LIFECYCLE_GLOBAL)}];
      if (lifecycle) lifecycle.leavePending = true;
      await new Promise((resolve) => setTimeout(resolve, 150));
      const authorityHolds = meetingPageLocationMatches() && meetingPageWorkspaceBound() &&
        (!lifecycle || lifecycle.sessionId === ${JSON.stringify(options.sessionId || '')}) &&
        !first(selectors.multiDevice);
      const confirmation = authorityHolds
        ? first(selectors.leaveConfirmation) || textControl(/^leave meeting$|^leave$/i)
        : undefined;
      confirmation?.click();
      return { leaveRequested: true };
    }
    return { leaveRequested: false };
  }`;
}
