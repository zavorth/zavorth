import { CompanionIOSService } from '../domain/channels/companion/CompanionIOSService.js';
import { CompanionAndroidService } from '../domain/channels/companion/CompanionAndroidService.js';

export function createCompanionIOSService(): CompanionIOSService {
  return new CompanionIOSService();
}

export function createCompanionAndroidService(): CompanionAndroidService {
  return new CompanionAndroidService();
}
