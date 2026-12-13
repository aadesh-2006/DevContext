import { normalizeRepoPath } from '../codeGraph';
import type { PathAliasRule } from '../codeGraph/types';

/**
 * Strips // and /* *\/ comments while preserving string literals,
 * then removes trailing commas before } or ] for safe JSONC parsing.
 */
function sanitizeJsonc(raw: string): string {
  const out: string[] = [];
  let i = 0;
  const len = raw.length;

  while (i < len) {
    const ch = raw[i];
    const next = raw[i + 1];

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && raw[i] !== '\n') {
        i += 1;
      }
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(raw[i] === '*' && raw[i + 1] === '/')) {
        if (raw[i] === '\n') {
          out.push('\n');
        }
        i += 1;
      }
      if (i < len) {
        i += 2;
      }
      continue;
    }

    if (ch === '"') {
      out.push(ch);
      i += 1;
      while (i < len) {
        const cur = raw[i];
        out.push(cur);
        i += 1;
        if (cur === '\\' && i < len) {
          out.push(raw[i]);
          i += 1;
          continue;
        }
        if (cur === '"') {
          break;
        }
      }
      continue;
    }

    out.push(ch);
    i += 1;
  }

  return out.join('').replace(/,\s*([}\]])/g, '$1');
}

function dirnamePosix(filePath: string): string {
  const normalized = normalizeRepoPath(filePath);
  const idx = normalized.lastIndexOf('/');
  return idx === -1 ? '' : normalized.slice(0, idx);
}

function parseAliasPattern(pattern: string): { prefix: string; isWildcard: boolean } | null {
  const wildcardCount = (pattern.match(/\*/g) ?? []).length;
  if (wildcardCount > 1) {
    return null;
  }
  if (wildcardCount === 1) {
    if (!pattern.endsWith('/*') && pattern !== '*') {
      return null;
    }
    const prefix = pattern.slice(0, -1); // keeps trailing '/' for "@app/*" -> "@app/"
    return prefix ? { prefix, isWildcard: true } : null;
  }
  return pattern.trim() ? { prefix: pattern.trim(), isWildcard: false } : null;
}

function resolveTargetPrefix(
  rawTarget: string,
  isWildcard: boolean,
  configDir: string,
  baseUrl: string
): string | null {
  const wildcardCount = (rawTarget.match(/\*/g) ?? []).length;
  if (wildcardCount > 1 || (isWildcard && !rawTarget.endsWith('/*') && rawTarget !== '*')) {
    return null;
  }
  if (!isWildcard && wildcardCount > 0) {
    return null;
  }

  const targetStem = isWildcard ? rawTarget.slice(0, -1) : rawTarget;
  const parts = [configDir, baseUrl, targetStem].filter((p) => p.length > 0);
  const joined = normalizeRepoPath(parts.join('/'));

  if (!joined) {
    return '';
  }
  return isWildcard && !joined.endsWith('/') ? `${joined}/` : joined;
}

/**
 * Purely extracts single-wildcard and exact `compilerOptions.paths` alias rules
 * from a `tsconfig.json` (JSONC) string. Never throws on malformed config.
 */
export function extractPathAliasesFromTsConfig(
  tsconfigContent: string,
  tsconfigPath: string = 'tsconfig.json'
): PathAliasRule[] {
  if (typeof tsconfigContent !== 'string' || tsconfigContent.trim().length === 0) {
    return [];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(sanitizeJsonc(tsconfigContent));
  } catch {
    return [];
  }

  if (!parsed || typeof parsed !== 'object') {
    return [];
  }

  const compilerOptions = (parsed as { compilerOptions?: unknown }).compilerOptions;
  if (!compilerOptions || typeof compilerOptions !== 'object') {
    return [];
  }

  const rawBaseUrl = (compilerOptions as { baseUrl?: unknown }).baseUrl;
  const baseUrl = typeof rawBaseUrl === 'string' ? rawBaseUrl.trim() : '';
  const rawPaths = (compilerOptions as { paths?: unknown }).paths;
  if (!rawPaths || typeof rawPaths !== 'object') {
    return [];
  }

  const configDir = dirnamePosix(tsconfigPath);
  const rules: PathAliasRule[] = [];
  const seenPrefixes = new Set<string>();

  for (const [pattern, targets] of Object.entries(rawPaths as Record<string, unknown>)) {
    if (!Array.isArray(targets) || targets.length === 0) {
      continue;
    }

    const parsedPattern = parseAliasPattern(pattern);
    if (!parsedPattern) {
      continue;
    }

    const firstValidTarget = targets.find((t): t is string => typeof t === 'string' && t.trim().length > 0);
    if (!firstValidTarget) {
      continue;
    }

    const targetPrefix = resolveTargetPrefix(
      firstValidTarget.trim(),
      parsedPattern.isWildcard,
      configDir,
      baseUrl
    );
    if (targetPrefix === null || seenPrefixes.has(parsedPattern.prefix)) {
      continue;
    }

    seenPrefixes.add(parsedPattern.prefix);
    rules.push({
      prefix: parsedPattern.prefix,
      targetPrefix,
    });
  }

  return rules;
}
