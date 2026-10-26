import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { config as runtimeConfig } from '../shared/config/index.js';
import { AutoSkillCreatorTool } from '../domain/ecosystem/tools/AutoSkillCreatorTool.js';
import { UseLearnedSkillTool } from '../domain/ecosystem/tools/UseLearnedSkillTool.js';
import { SkillFeedbackCollectorTool } from '../domain/ecosystem/tools/SkillFeedbackCollectorTool.js';
import { PluginRecommendTool } from '../domain/ecosystem/tools/PluginRecommendTool.js';
import { PluginSuggestTool } from '../domain/ecosystem/tools/PluginSuggestTool.js';
import { ZavorthPluginSdkTool } from '../domain/ecosystem/tools/ZavorthPluginSdkTool.js';
import { ZavorthSkillMarketplaceTool } from '../domain/ecosystem/tools/ZavorthSkillMarketplaceTool.js';
import { ZavorthAgentGovernanceTool } from '../domain/ecosystem/tools/ZavorthAgentGovernanceTool.js';
import { SkillsListTool, SkillsViewTool, SkillsManageTool } from '../domain/ecosystem/tools/SkillsToolset.js';
import { SecurityGuidanceService } from '../domain/security/SecurityGuidanceService.js';
import { AutoSkillGeneratorService } from '../domain/ecosystem/skills/AutoSkillGeneratorService.js';

export function registerPluginSkillTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new AutoSkillCreatorTool());
  toolRegistry.register(new UseLearnedSkillTool());
  toolRegistry.register(new SkillFeedbackCollectorTool());
  toolRegistry.register(
    new PluginRecommendTool({
      projectRoot: runtimeConfig?.projectRoot || process.env.ZAVORTH_PROJECT_ROOT || process.cwd(),
    }),
  );
  toolRegistry.register(
    new PluginSuggestTool({
      projectRoot: runtimeConfig?.projectRoot || process.env.ZAVORTH_PROJECT_ROOT || process.cwd(),
    }),
  );
  toolRegistry.register(new ZavorthPluginSdkTool());
  toolRegistry.register(new SecurityGuidanceService());
}

export function registerPluginMarketplaceTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new ZavorthSkillMarketplaceTool());
  toolRegistry.register(new ZavorthAgentGovernanceTool());
  toolRegistry.register(new SkillsListTool(), undefined);
  toolRegistry.register(new SkillsViewTool(), undefined);
  toolRegistry.register(new SkillsManageTool(), undefined);
}

export function createAutoSkillGeneratorService(): AutoSkillGeneratorService {
  return new AutoSkillGeneratorService();
}
