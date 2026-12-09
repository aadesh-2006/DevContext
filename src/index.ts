import Resolver from '@forge/resolver';
import { buildHealthStatus } from './resolvers/health';

const resolver = new Resolver();

resolver.define('getHealthStatus', async () => {
  return buildHealthStatus();
});

export const handler = resolver.getDefinitions();
