/**
 * Shared types between the Forge TypeScript backend and React Custom UI frontend.
 */

export type HealthStatus = 'ok' | 'degraded' | 'error';

export interface HealthStatusResponse {
  appName: string;
  appVersion: string;
  status: HealthStatus;
  timestamp: string;
  message: string;
}
