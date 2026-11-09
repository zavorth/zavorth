import {
  createDreamingViewPropertiesFixture,
  fullDreamingViewAccess as fullAccessFixture,
  mountDreamingViewIntoContainer,
  setupDreamingTestI18n,
} from "../../../domains/agents/memory/testing/AgentMemoryTestSupport.ts";

export const fullDreamingViewAccess = fullAccessFixture;
export const createDreamingViewProps = createDreamingViewPropertiesFixture;
export const installDreamingViewTestTranslations = setupDreamingTestI18n;
export const renderDreamingView = mountDreamingViewIntoContainer;
