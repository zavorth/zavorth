import type { ZavorthAdaptiveLearningSnapshot } from '../../contracts/native/ZavorthAdaptiveLearningOsContract.js';
import {
  ADAPTIVE_LEARNING_EN,
  ADAPTIVE_LEARNING_PT_BR,
  type AdaptiveLearningCatalog,
} from '../../i18n/catalogs/adaptiveLearningCatalogs.js';

export type ZavorthAdaptiveLearningRenderOptions = {
  locale?: string | null;
};

type Catalog = AdaptiveLearningCatalog;

export class ZavorthAdaptiveLearningI18nService {
  public render(snapshot: ZavorthAdaptiveLearningSnapshot, options: ZavorthAdaptiveLearningRenderOptions = {}): string {
    const catalog = this.catalogFor(options.locale);
    return [
      catalog.title,
      '',
      `${catalog.status}=${snapshot.status}`,
      `${catalog.green}=${snapshot.summary.greenAutoApplied} ${catalog.autoApplied}`,
      `${catalog.yellow}=${snapshot.summary.yellowDigestItems} ${catalog.digestItems}`,
      `${catalog.red}=${snapshot.summary.redApprovalRequired} ${catalog.approvalItems}`,
      `${catalog.userModel}=${snapshot.summary.userModelRecords} ${catalog.evidenceRecords}`,
      `${catalog.shadowSkills}=${snapshot.summary.shadowSkillDrafts} ${catalog.drafts}`,
      '',
      catalog.policy,
      catalog.greenPolicy,
      catalog.yellowPolicy,
      catalog.redPolicy,
      '',
      `${catalog.qa}: ${snapshot.commands.check}`,
    ].join('\n');
  }

  private catalogFor(locale: string | null | undefined): Catalog {
    const normalized = String(locale || 'en').trim().toLowerCase().replaceAll('_', '-');
    try {
      if (new Intl.Locale(normalized).language === 'pt') return ADAPTIVE_LEARNING_PT_BR;
    } catch {
      if (normalized === 'pt') return ADAPTIVE_LEARNING_PT_BR;
    }
    return ADAPTIVE_LEARNING_EN;
  }
}
