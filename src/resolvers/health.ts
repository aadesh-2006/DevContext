import { HealthStatusResponse } from '../../shared/types';
import { getAppInfo } from '../config/appInfo';

/**
 * Builds a structured health and diagnostic response for the DevContext Forge backend.
 */
export function buildHealthStatus(
  now: Date = new Date(),
  deps?: { getRuntimeAppContext?: () => { appVersion?: string } }
): HealthStatusResponse {
  const { name, version, versionSource } = getAppInfo(deps);

  return {
    appName: name,
    appVersion: version,
    versionSource,
    status: 'ok',
    timestamp: now.toISOString(),
    message: 'Forge backend resolver is reachable and operating normally.',
  };
}
