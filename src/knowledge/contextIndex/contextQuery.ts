import type {
  ChangeDocCorrelationResult,
  ChunkSearchResult,
  FileDocCorrelation,
  SearchChunksOptions,
  UnifiedContextIndex,
} from './types';

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'into',
  'onto',
  'are',
  'was',
  'not',
]);

const GENERIC_CODE_TOKENS = new Set([
  'src',
  'lib',
  'app',
  'dist',
  'build',
  'index',
  'types',
  'type',
  'utils',
  'util',
  'helpers',
  'helper',
  'common',
  'shared',
  'test',
  'tests',
  'spec',
  'ts',
  'tsx',
  'mts',
  'cts',
  'js',
  'jsx',
  'mjs',
  'cjs',
]);

const DEFAULT_SEARCH_LIMIT = 10;

/**
 * Splits camelCase/PascalCase and non-alphanumeric boundaries into normalized lowercase tokens.
 */
export function tokenizeText(text: string): string[] {
  if (typeof text !== 'string' || text.trim().length === 0) {
    return [];
  }

  const splitCamel = text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');

  const rawTokens = splitCamel.toLowerCase().split(/[^a-z0-9]+/);
  return rawTokens.filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

function extractFileCorrelationTokens(filePath: string): string[] {
  const tokens = tokenizeText(filePath);
  return Array.from(
    new Set(tokens.filter((token) => token.length >= 3 && !GENERIC_CODE_TOKENS.has(token)))
  ).sort();
}

/**
 * Performs deterministic keyword/token-overlap search across UnifiedContextIndex chunks.
 */
export function searchContextChunks(
  index: UnifiedContextIndex,
  query: string,
  options: SearchChunksOptions = {}
): ChunkSearchResult[] {
  if (typeof query !== 'string' || query.trim().length === 0) {
    return [];
  }

  const limit = options.limit ?? DEFAULT_SEARCH_LIMIT;
  if (limit <= 0) {
    return [];
  }

  const queryTokens = Array.from(new Set(tokenizeText(query))).sort();
  if (queryTokens.length === 0) {
    return [];
  }

  const allowedSources = options.sources ? new Set(options.sources) : null;
  const results: ChunkSearchResult[] = [];

  for (const chunk of index.chunks) {
    if (allowedSources && !allowedSources.has(chunk.source)) {
      continue;
    }

    const bodyTokens = tokenizeText(chunk.text);
    const titleTokenSet = new Set(tokenizeText(chunk.title));
    if (bodyTokens.length === 0 && titleTokenSet.size === 0) {
      continue;
    }

    const termFreq = new Map<string, number>();
    for (const token of bodyTokens) {
      termFreq.set(token, (termFreq.get(token) ?? 0) + 1);
    }

    const matchedTokens: string[] = [];
    let totalOccurrences = 0;
    let titleMatches = 0;

    for (const qToken of queryTokens) {
      const freq = termFreq.get(qToken) ?? 0;
      const inTitle = titleTokenSet.has(qToken);
      if (freq > 0 || inTitle) {
        matchedTokens.push(qToken);
        totalOccurrences += freq;
        if (inTitle) {
          titleMatches += 1;
        }
      }
    }

    if (matchedTokens.length === 0) {
      continue;
    }

    const coverage = matchedTokens.length / queryTokens.length;
    const tfBonus = Math.min(totalOccurrences, 10) * 0.05;
    const titleBonus = titleMatches * 0.25;
    const score = Number((coverage + tfBonus + titleBonus).toFixed(4));

    results.push({
      chunk,
      entity: index.entities[chunk.entityId] ?? null,
      score,
      matchedTokens,
    });
  }

  results.sort((a, b) => b.score - a.score || a.chunk.id.localeCompare(b.chunk.id));
  return results.slice(0, limit);
}

/**
 * Lexically correlates changed and downstream affected files against Jira and Confluence chunks.
 * Distinguishes matched, unmatched, and insufficient-evidence cases without claiming that
 * lexically unmatched files are undocumented.
 */
export function correlateChangesWithDocs(
  index: UnifiedContextIndex
): ChangeDocCorrelationResult {
  const docChunks = index.chunks
    .filter(
      (chunk) =>
        chunk.source === 'jira_issue' ||
        chunk.source === 'jira_comment' ||
        chunk.source === 'confluence_page'
    )
    .map((chunk) => ({
      entityId: chunk.entityId,
      tokenSet: new Set(tokenizeText(chunk.text)),
    }));

  const changedSet = new Set(index.changedFiles);
  const targets: Array<{ filePath: string; role: 'changed' | 'affected' }> = [];

  for (const filePath of index.changedFiles) {
    targets.push({ filePath, role: 'changed' });
  }
  for (const filePath of index.affectedFiles) {
    if (!changedSet.has(filePath)) {
      targets.push({ filePath, role: 'affected' });
    }
  }

  const correlations: FileDocCorrelation[] = [];
  let matchedCount = 0;
  let unmatchedCount = 0;
  let insufficientEvidenceCount = 0;

  for (const target of targets) {
    const fileTokens = extractFileCorrelationTokens(target.filePath);
    if (docChunks.length === 0 || fileTokens.length === 0) {
      insufficientEvidenceCount += 1;
      correlations.push({
        filePath: target.filePath,
        role: target.role,
        status: 'insufficient_evidence',
        matchedTokens: [],
        matchedEntityIds: [],
      });
      continue;
    }

    const matchedTokenSet = new Set<string>();
    const matchedEntitySet = new Set<string>();

    for (const token of fileTokens) {
      for (const doc of docChunks) {
        if (doc.tokenSet.has(token)) {
          matchedTokenSet.add(token);
          matchedEntitySet.add(doc.entityId);
        }
      }
    }

    if (matchedTokenSet.size > 0) {
      matchedCount += 1;
      correlations.push({
        filePath: target.filePath,
        role: target.role,
        status: 'matched',
        matchedTokens: Array.from(matchedTokenSet).sort(),
        matchedEntityIds: Array.from(matchedEntitySet).sort(),
      });
    } else {
      unmatchedCount += 1;
      correlations.push({
        filePath: target.filePath,
        role: target.role,
        status: 'unmatched',
        matchedTokens: [],
        matchedEntityIds: [],
      });
    }
  }

  const notes: string[] = [
    'Correlation is based on lexical token matching; unmatched status does not prove a module is undocumented.',
  ];
  if (!index.snapshotComplete) {
    notes.push('Underlying repository snapshot is incomplete or truncated; correlation results are partial.');
  }

  return {
    correlations,
    matchedCount,
    unmatchedCount,
    insufficientEvidenceCount,
    snapshotComplete: index.snapshotComplete,
    truncationReasons: [...index.truncationReasons],
    notes,
  };
}
