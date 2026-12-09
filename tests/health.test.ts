import { describe, expect, it } from 'vitest';
import { buildHealthStatus } from '../src/resolvers/health';
import { getAppInfo } from '../src/config/appInfo';
import pkg from '../package.json';

describe('getAppInfo', () => {
  it('returns the DevContext name and package.json version', () => {
    const info = getAppInfo();
    expect(info.name).toBe('DevContext');
    expect(info.version).toBe(pkg.version);
  });
});

describe('buildHealthStatus', () => {
  it('returns a structured ok health response with ISO timestamp', () => {
    const fixedDate = new Date('2026-12-10T00:00:00.000Z');
    const result = buildHealthStatus(fixedDate);

    expect(result).toEqual({
      appName: 'DevContext',
      appVersion: pkg.version,
      status: 'ok',
      timestamp: '2026-12-10T00:00:00.000Z',
      message: 'Forge backend resolver is reachable and operating normally.',
    });
  });

  it('produces a valid ISO-8601 timestamp when called without arguments', () => {
    const result = buildHealthStatus();
    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
    expect(result.status).toBe('ok');
  });
});
