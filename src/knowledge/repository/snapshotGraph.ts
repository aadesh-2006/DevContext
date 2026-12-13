import { buildCodeDependencyGraph, normalizeRepoPath } from '../codeGraph';
import type { PathAliasRule } from '../codeGraph/types';
import { filterRepositorySourceFiles } from './sourceFilter';
import { extractPathAliasesFromTsConfig } from './tsconfigAliases';
import type { RepositorySnapshot, SnapshotGraphResult, SourceFilterOptions } from './types';

function mergeAliasesByPrecedence(groups: PathAliasRule[][]): PathAliasRule[] {
  const merged: PathAliasRule[] = [];
  const seen = new Set<string>();

  for (const group of groups) {
    for (const rule of group) {
      if (!rule.prefix || seen.has(rule.prefix)) {
        continue;
      }
      seen.add(rule.prefix);
      merged.push(rule);
    }
  }

  return merged;
}

/**
 * Filters a RepositorySnapshot, discovers `tsconfig.json` aliases, merges aliases
 * with precedence (additionalAliases > snapshot.aliases > tsconfig aliases),
 * builds the CodeDependencyGraph, and preserves snapshot completeness metadata.
 */
export function buildGraphFromSnapshot(
  snapshot: RepositorySnapshot,
  options: {
    filter?: SourceFilterOptions;
    additionalAliases?: PathAliasRule[];
    tsconfigPath?: string;
  } = {}
): SnapshotGraphResult {
  const targetTsConfigPath = normalizeRepoPath(options.tsconfigPath ?? 'tsconfig.json');
  const tsConfigFile = snapshot.files.find(
    (f) => normalizeRepoPath(f.path) === targetTsConfigPath
  );

  const discoveredAliases = tsConfigFile
    ? extractPathAliasesFromTsConfig(tsConfigFile.content, targetTsConfigPath)
    : [];

  const aliases = mergeAliasesByPrecedence([
    options.additionalAliases ?? [],
    snapshot.aliases ?? [],
    discoveredAliases,
  ]);

  const filterResult = filterRepositorySourceFiles(snapshot.files, options.filter);
  const graph = buildCodeDependencyGraph(filterResult.files, { aliases });

  const combinedReasons = Array.from(
    new Set([...(snapshot.truncationReasons ?? []), ...filterResult.truncationReasons])
  ).sort();

  const snapshotComplete = snapshot.complete && !filterResult.truncated;

  return {
    graph,
    aliases,
    filterResult,
    snapshotComplete,
    truncationReasons: combinedReasons,
  };
}
