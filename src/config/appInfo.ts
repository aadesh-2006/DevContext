import pkg from '../../package.json';

export interface AppInfo {
  name: string;
  version: string;
}

/**
 * Reads application metadata from package.json.
 * Kept pure and immutable so no tenant-specific state is shared across invocations.
 */
export function getAppInfo(): AppInfo {
  return {
    name: 'DevContext',
    version: typeof pkg.version === 'string' && pkg.version.length > 0 ? pkg.version : '0.0.0',
  };
}
