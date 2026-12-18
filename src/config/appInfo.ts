import { getAppContext } from '@forge/api';
import pkg from '../../package.json';

export interface AppInfo {
  name: string;
  version: string;
  versionSource: 'forge_runtime' | 'package_fallback';
}

export interface AppInfoDeps {
  getRuntimeAppContext?: () => { appVersion?: string };
}

/**
 * Reads application metadata from Forge runtime AppContext when available,
 * falling back to package.json outside Forge invocations (e.g., local unit tests).
 * Kept pure and immutable so no tenant-specific state is shared across invocations.
 */
export function getAppInfo(deps: AppInfoDeps = {}): AppInfo {
  const provider = deps.getRuntimeAppContext ?? (() => getAppContext());
  try {
    const runtimeContext = provider();
    if (
      runtimeContext &&
      typeof runtimeContext.appVersion === 'string' &&
      runtimeContext.appVersion.trim().length > 0
    ) {
      return {
        name: 'DevContext',
        version: runtimeContext.appVersion.trim(),
        versionSource: 'forge_runtime',
      };
    }
  } catch {
    // Expected outside Forge runtime (e.g. local Vitest tests).
  }

  return {
    name: 'DevContext',
    version: typeof pkg.version === 'string' && pkg.version.length > 0 ? pkg.version : '0.0.0',
    versionSource: 'package_fallback',
  };
}
