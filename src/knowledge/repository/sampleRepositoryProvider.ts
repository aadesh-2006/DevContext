import { createInMemoryRepositoryProvider } from './inMemoryProvider';
import type { RepositorySnapshot, RepositorySourceProvider } from './types';

export const SAMPLE_REPOSITORY_ID = 'devcontext-sample';
export const SAMPLE_REPOSITORY_REF = 'main';
export const SAMPLE_SNAPSHOT_DISCLAIMER =
  'Sample repository snapshot (demo mode): synthetic TypeScript files used for demonstration only, not your connected repository.';

const SAMPLE_SNAPSHOT: RepositorySnapshot = {
  repositoryId: SAMPLE_REPOSITORY_ID,
  ref: SAMPLE_REPOSITORY_REF,
  complete: true,
  files: [
    {
      path: 'src/shared/logger.ts',
      content: 'export function logInfo(message: string): string {\n  return message;\n}\n',
    },
    {
      path: 'src/auth/session.ts',
      content:
        "import { logInfo } from '../shared/logger';\n\nexport function refreshSession(sessionId: string): string {\n  return logInfo(`refresh:${sessionId}`);\n}\n",
    },
    {
      path: 'src/api/authMiddleware.ts',
      content:
        "import { refreshSession } from '../auth/session';\n\nexport function requireAuth(token: string): string {\n  return refreshSession(token);\n}\n",
    },
    {
      path: 'src/workers/sessionCleanup.ts',
      content:
        "import { refreshSession } from '../auth/session';\n\nexport function cleanupExpiredSessions(): string {\n  return refreshSession('expired');\n}\n",
    },
    {
      path: 'src/api/routes.ts',
      content:
        "import { requireAuth } from './authMiddleware';\n\nexport function handleApiRequest(): string {\n  return requireAuth('active');\n}\n",
    },
    {
      path: 'src/billing/checkout.ts',
      content:
        "import { handleApiRequest } from '../api/routes';\n\nexport function startCheckout(): string {\n  return handleApiRequest();\n}\n",
    },
  ],
};

/**
 * Creates a deterministic, bounded (<10 KB) in-memory sample RepositorySourceProvider.
 * Built on createInMemoryRepositoryProvider so every fetch returns isolated cloned data.
 */
export function createSampleRepositoryProvider(): RepositorySourceProvider {
  return createInMemoryRepositoryProvider([SAMPLE_SNAPSHOT]);
}

const sharedSampleProvider = createSampleRepositoryProvider();

/**
 * Returns the shared immutable sample RepositorySourceProvider for opt-in demo mode.
 * Safe across invocations because createInMemoryRepositoryProvider deep-clones on fetch.
 */
export function getSampleRepositoryProvider(): RepositorySourceProvider {
  return sharedSampleProvider;
}
