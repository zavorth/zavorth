import { NextResponse } from 'next/server';
import { OnboardingApplicationService } from '../../../../domain/onboarding/application/services/OnboardingApplicationService.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

function getService(): OnboardingApplicationService {
  return new OnboardingApplicationService({ projectRoot: process.cwd() });
}

export async function GET() {
  try {
    const service = getService();
    const snapshot = service.getSnapshot('local-user');
    const discovery = await service.discoverProviders();
    const plugins = await service.discoverPlugins();

    return NextResponse.json({
      success: true,
      snapshot,
      discovery,
      plugins,
    });
  } catch (error: unknown) {
    const err = asErrorLike(error);
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      profileId?: string;
      provider?: {
        providerId: string;
        modelId?: string | null;
        configuredAt: string;
        source: 'discovered_env' | 'discovered_loopback' | 'user_selected' | 'imported';
      };
      language?: string;
      surface?: 'desktop' | 'telegram' | 'web' | 'cli' | 'channel';
      allowLearning?: boolean;
    };

    const service = getService();
    const action = String(body.action || '').trim().toLowerCase();

    switch (action) {
      case 'select_profile': {
        if (!body.profileId) {
          return NextResponse.json({ success: false, error: 'profileId is required' }, { status: 400 });
        }
        const snapshot = service.selectProfile({ userId: 'local-user', profileId: body.profileId });
        return NextResponse.json({ success: true, snapshot });
      }

      case 'auto_link': {
        const snapshot = await service.autoLinkBestProvider('local-user');
        return NextResponse.json({ success: true, snapshot: snapshot || service.getSnapshot('local-user') });
      }

      case 'link_provider': {
        if (!body.provider) {
          return NextResponse.json({ success: false, error: 'provider is required' }, { status: 400 });
        }
        const snapshot = service.linkProvider({ userId: 'local-user', provider: body.provider });
        return NextResponse.json({ success: true, snapshot });
      }

      case 'skip': {
        const snapshot = service.skip('local-user');
        return NextResponse.json({ success: true, snapshot });
      }

      case 'reset': {
        const snapshot = service.reset('local-user');
        return NextResponse.json({ success: true, snapshot });
      }

      case 'complete': {
        const snapshot = service.complete({
          userId: 'local-user',
          surface: body.surface,
          language: body.language,
          allowLearning: body.allowLearning,
        });
        return NextResponse.json({ success: true, snapshot });
      }

      default:
        return NextResponse.json(
          { success: false, error: `Unsupported onboarding action: "${action}"` },
          { status: 400 },
        );
    }
  } catch (error: unknown) {
    const err = asErrorLike(error);
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500 },
    );
  }
}
