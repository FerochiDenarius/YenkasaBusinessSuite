import type { RuntimeWorkspace, IndustryRuntime } from './industry-runtime-contract';

export const independentIndustry = 'BEVERAGE_WATER_MANUFACTURING';

export function createRuntimeFactory(
  legacy: (workspace: RuntimeWorkspace) => IndustryRuntime,
  executable: (workspace: RuntimeWorkspace) => IndustryRuntime,
  independentEnabled: boolean,
): (workspace: RuntimeWorkspace) => IndustryRuntime {
  return workspace => {
    if (workspace.industryId !== independentIndustry) return legacy(workspace);
    if (!independentEnabled) throw new Error('Independent industry runtime is not enabled');
    return executable(workspace);
  };
}
