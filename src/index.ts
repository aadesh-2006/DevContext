import Resolver from '@forge/resolver';
import { handleAnalyzeChangeImpact } from './resolvers/changeImpact';
import { buildHealthStatus } from './resolvers/health';
import { handleGetIssueContext } from './resolvers/issueContext';

const resolver = new Resolver();

resolver.define('getHealthStatus', async () => {
  return buildHealthStatus();
});

resolver.define('getIssueContext', async (req) => {
  return handleGetIssueContext(req);
});

resolver.define('analyzeChangeImpact', async (req) => {
  return handleAnalyzeChangeImpact(req);
});

export const handler = resolver.getDefinitions();
