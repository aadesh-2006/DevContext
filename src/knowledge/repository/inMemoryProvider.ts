import type {
  RepositoryFetchParams,
  RepositorySnapshot,
  RepositorySourceProvider,
} from './types';

/**
 * In-memory RepositorySourceProvider for deterministic testing and offline analysis.
 */
export function createInMemoryRepositoryProvider(
  snapshots: RepositorySnapshot[]
): RepositorySourceProvider {
  const index = new Map<string, RepositorySnapshot>();
  for (const snap of snapshots) {
    index.set(`${snap.repositoryId}@${snap.ref}`, {
      ...snap,
      files: snap.files.map((f) => ({ ...f })),
      aliases: snap.aliases ? snap.aliases.map((a) => ({ ...a })) : undefined,
      truncationReasons: snap.truncationReasons ? [...snap.truncationReasons] : undefined,
    });
  }

  return {
    async fetchSnapshot(params: RepositoryFetchParams): Promise<RepositorySnapshot> {
      const found = index.get(`${params.repositoryId}@${params.ref}`);
      if (!found) {
        throw new Error(
          `Repository snapshot not found for ${params.repositoryId}@${params.ref}.`
        );
      }
      return {
        ...found,
        files: found.files.map((f) => ({ ...f })),
        aliases: found.aliases ? found.aliases.map((a) => ({ ...a })) : undefined,
        truncationReasons: found.truncationReasons ? [...found.truncationReasons] : undefined,
      };
    },
  };
}
