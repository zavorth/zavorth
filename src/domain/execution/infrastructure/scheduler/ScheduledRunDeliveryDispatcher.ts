import { logger } from '../../../../logger.js';
import { safeFetch } from '../../../../domain/security/SafeFetchService.js';
import { UrlSafetyService } from '../../../../domain/security/UrlSafetyService.js';
import type { ZavorthScheduledTaskRunRecord } from '../../../../contracts/scheduler/ZavorthScheduledTaskContract.js';

/**
 * Delivers a finished scheduler run to a real webhook destination. The
 * delivery outbox keeps the audit record; this dispatcher performs the
 * outbound POST so webhook-configured tasks still reach the outside world
 * exactly as the retired scheduler did.
 */
export class ScheduledRunDeliveryDispatcher {
  public static async dispatchWebhook(
    run: Pick<ZavorthScheduledTaskRunRecord, 'id' | 'taskId' | 'status' | 'output' | 'error' | 'durationMs' | 'startedAt' | 'completedAt'>,
    webhookUrl: string,
  ): Promise<boolean> {
    const urlSafety = new UrlSafetyService();
    const securityCheck = await urlSafety.checkUrl(webhookUrl);
    if (!securityCheck.safe) {
      logger.warn(`[SchedulerDelivery] Webhook blocked by security policy: ${securityCheck.reason}`);
      return false;
    }

    try {
      const response = await safeFetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventType: 'scheduled_run.completed',
          timestamp: new Date().toISOString(),
          run,
        }),
      }, { serviceName: 'SchedulerWebhook' });

      return response.ok;
    } catch (error: unknown) {
      logger.error(
        `[SchedulerDelivery] Webhook HTTP error: ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
  }
}
