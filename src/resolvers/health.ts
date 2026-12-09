import { HealthStatusResponse } from '../../shared/types';
import { getAppInfo } from '../config/appInfo';

/**
 * Builds a structured health and diagnostic response for the DevContext Forge backend.
 */
export function buildHealthStatus(now: Date = new Date()): HealthStatusResponse {
  const { name, version } = getAppInfo();

  return {
    appName: name,
    appVersion: version,
    status: 'ok',
    timestamp: now.toISOString(),
    message: 'Forge backend resolver is reachable and operating normally.',
  };
}
