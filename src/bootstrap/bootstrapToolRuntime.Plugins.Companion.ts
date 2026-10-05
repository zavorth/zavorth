import { CompanionIOSService } from '../services/plugins/CompanionIOSService.js';
import { CompanionAndroidService } from '../services/plugins/CompanionAndroidService.js';

export function createCompanionIOSService(): CompanionIOSService {
  return new CompanionIOSService();
}

export function createCompanionAndroidService(): CompanionAndroidService {
  return new CompanionAndroidService();
}
