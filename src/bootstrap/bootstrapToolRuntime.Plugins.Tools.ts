import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { config as runtimeConfig } from '../config/index.js';
import { AutoSkillCreatorTool } from '../tools/AutoSkillCreatorTool.js';
import { UseLearnedSkillTool } from '../tools/UseLearnedSkillTool.js';
import { SkillFeedbackCollectorTool } from '../tools/SkillFeedbackCollectorTool.js';
import { PluginRecommendTool } from '../tools/PluginRecommendTool.js';
import { PluginSuggestTool } from '../tools/PluginSuggestTool.js';
import { ZavorthPluginSdkTool } from '../tools/ZavorthPluginSdkTool.js';
import { ZavorthSkillMarketplaceTool } from '../tools/ZavorthSkillMarketplaceTool.js';
import { ZavorthAgentGovernanceTool } from '../tools/ZavorthAgentGovernanceTool.js';
import { SkillsListTool, SkillsViewTool, SkillsManageTool } from '../tools/SkillsToolset.js';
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
