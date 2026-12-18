import { describe, expect, it } from 'vitest';
import { buildHealthStatus } from '../src/resolvers/health';
import { getAppInfo } from '../src/config/appInfo';
import pkg from '../package.json';

describe('getAppInfo', () => {
  it('falls back to package.json version outside Forge runtime', () => {
    const info = getAppInfo({
      getRuntimeAppContext: () => {
        throw new Error('Not in Forge runtime');
      },
    });
    expect(info.name).toBe('DevContext');
    expect(info.version).toBe(pkg.version);
    expect(info.versionSource).toBe('package_fallback');
  });

  it('prefers Forge runtime appVersion when available', () => {
    const info = getAppInfo({
      getRuntimeAppContext: () => ({ appVersion: '3.0.0' }),
    });
    expect(info).toEqual({
      name: 'DevContext',
      version: '3.0.0',
      versionSource: 'forge_runtime',
    });
  });
});

describe('buildHealthStatus', () => {
  it('returns a structured ok health response with ISO timestamp', () => {
    const fixedDate = new Date('2026-12-10T00:00:00.000Z');
    const result = buildHealthStatus(fixedDate, {
      getRuntimeAppContext: () => ({ appVersion: '3.0.0' }),
    });

    expect(result).toEqual({
      appName: 'DevContext',
      appVersion: '3.0.0',
      versionSource: 'forge_runtime',
      status: 'ok',
      timestamp: '2026-12-10T00:00:00.000Z',
      message: 'Forge backend resolver is reachable and operating normally.',
    });
  });

  it('falls back to package version when runtime context is unavailable', () => {
    const result = buildHealthStatus();
    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
    expect(result.status).toBe('ok');
    expect(result.appVersion).toBe(pkg.version);
    expect(result.versionSource).toBe('package_fallback');
  });
});
