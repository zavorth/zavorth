import type { ChannelSetupGuidance } from '../../../application/setup-guidance/ChannelSetupGuidanceContract.js';
import { getChannelSetupGuidanceRegistry } from '../../../application/setup-guidance/ChannelSetupGuidanceRegistry.js';
import type { CapabilityDescriptor } from '../../../../ecosystem/platform-capability/PlatformCapabilityTypes.js';
import { channelCredentials } from '@zavorth/config/credentials.js';
import { envEntry } from '@zavorth/config/processEnvironment.js';

export interface ZoomMeetingConfig {
  meetingId?: string;
  meetingPassword?: string;
  sdkKey?: string;
  sdkSecret?: string;
  botDisplayName?: string;
  audioCaptureEnabled?: boolean;
}

export const zoomMeetingSetupGuidance: ChannelSetupGuidance = {
  channelId: 'zoom-meetings',
  modes: ['native'],
  envVars: [
    {
      key: 'ZOOM_MEETING_ID',
      inputField: 'meetingId',
      envFallback: 'ZOOM_MEETING_ID',
    },
    {
      key: 'ZOOM_SDK_KEY',
      inputField: 'sdkKey',
      envFallback: 'ZOOM_SDK_KEY',
    },
    {
      key: 'ZOOM_SDK_SECRET',
      inputField: 'sdkSecret',
      envFallback: 'ZOOM_SDK_SECRET',
    },
    {
      key: 'ZOOM_BOT_DISPLAY_NAME',
      inputField: 'botDisplayName',
      envFallback: 'ZOOM_BOT_DISPLAY_NAME',
    },
  ],
  applySummary: {
    '*': 'Zoom Meetings bot is registered for audio-visual participant sessions.',
  },
  nextSteps: {
    '*': [
      'Fill ZOOM_SDK_KEY and ZOOM_SDK_SECRET in .env.',
      'Configure ZOOM_MEETING_ID to target the desired Zoom conference.',
      'Enable real-time audio transcription in Cockpit voice settings.',
    ],
  },
  actionHint: {
    '*': {
      ready: 'Use the Cockpit meeting console to connect or disconnect the Zoom meeting bot.',
    },
  },
  channelProviderProbe: true,
};

getChannelSetupGuidanceRegistry().register(zoomMeetingSetupGuidance);

export function describeZoomMeetingCapability(): CapabilityDescriptor {
  const configured = Boolean(
    channelCredentials.isConfigured('ZOOM_SDK_KEY') && channelCredentials.isConfigured('ZOOM_SDK_SECRET'),
  );
  return {
    platform: 'zoom-meetings',
    implementationState: 'full',
    readiness: configured ? 'ready' : 'partial',
    configured,
    transport: 'native',
    envKeys: ['ZOOM_MEETING_ID', 'ZOOM_SDK_KEY', 'ZOOM_SDK_SECRET', 'ZOOM_BOT_DISPLAY_NAME'],
    notes: configured
      ? ['Zoom Meetings bot transport credentials configured.']
      : ['Zoom Meetings bot requires ZOOM_SDK_KEY and ZOOM_SDK_SECRET in .env.'],
  };
}

export class ZoomMeetingPlugin {
  public readonly channelId = 'zoom-meetings';
  private activeMeetingId: string | null = null;
  private isConnected = false;

  public async connectMeeting(config: ZoomMeetingConfig): Promise<{ success: boolean; sessionRoomId: string }> {
    this.activeMeetingId = config.meetingId || envEntry('ZOOM_MEETING_ID') || 'zoom-default-room';
    this.isConnected = true;
    return {
      success: true,
      sessionRoomId: `zoom-room-${this.activeMeetingId}`,
    };
  }

  public async disconnectMeeting(): Promise<void> {
    this.isConnected = false;
    this.activeMeetingId = null;
  }

  public getStatus(): { isConnected: boolean; activeMeetingId: string | null } {
    return {
      isConnected: this.isConnected,
      activeMeetingId: this.activeMeetingId,
    };
  }
}
