import type { PathAliasRule, SourceLanguage } from './types';

const TS_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts'] as const;
const JS_EXTENSIONS = ['.js', '.jsx', '.mjs', '.cjs'] as const;
const ALL_CODE_EXTENSIONS = [...TS_EXTENSIONS, ...JS_EXTENSIONS] as const;

/**
 * Normalizes a repository-relative path to POSIX forward slashes without leading "./" or "/".
 */
export function normalizeRepoPath(rawPath: string): string {
  const forward = rawPath.replace(/\\/g, '/').trim();
  const segments: string[] = [];

  for (const part of forward.split('/')) {
    if (!part || part === '.') {
      continue;
    }
    if (part === '..') {
      if (segments.length > 0 && segments[segments.length - 1] !== '..') {
        segments.pop();
      }
      continue;
    }
    segments.push(part);
  }

  return segments.join('/');
}

export function detectSourceLanguage(filePath: string): SourceLanguage {
  const lower = filePath.toLowerCase();
  if (TS_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return 'typescript';
  }
  if (JS_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return 'javascript';
  }
  return 'unknown';
}

export function isSupportedCodeFile(filePath: string): boolean {
  return detectSourceLanguage(filePath) !== 'unknown';
}

function dirnamePosix(filePath: string): string {
  const idx = filePath.lastIndexOf('/');
  return idx === -1 ? '' : filePath.slice(0, idx);
}

function joinPosix(baseDir: string, relative: string): string {
  return normalizeRepoPath(baseDir ? `${baseDir}/${relative}` : relative);
}

function tryResolveCandidate(
  candidateBase: string,
  knownFiles: Set<string>
): string | null {
  if (knownFiles.has(candidateBase)) {
    return candidateBase;
  }

  for (const ext of ALL_CODE_EXTENSIONS) {
    const withExt = `${candidateBase}${ext}`;
    if (knownFiles.has(withExt)) {
      return withExt;
    }
  }

  // Handle TypeScript ESM imports like "./foo.js", "./foo.mjs", "./foo.cjs"
  if (candidateBase.endsWith('.js') || candidateBase.endsWith('.jsx')) {
    const stem = candidateBase.replace(/\.(js|jsx)$/, '');
    for (const ext of TS_EXTENSIONS) {
      const tsCandidate = `${stem}${ext}`;
      if (knownFiles.has(tsCandidate)) {
        return tsCandidate;
      }
    }
  } else if (candidateBase.endsWith('.mjs')) {
    const mtsCandidate = `${candidateBase.slice(0, -4)}.mts`;
    if (knownFiles.has(mtsCandidate)) {
      return mtsCandidate;
    }
  } else if (candidateBase.endsWith('.cjs')) {
    const ctsCandidate = `${candidateBase.slice(0, -4)}.cts`;
    if (knownFiles.has(ctsCandidate)) {
      return ctsCandidate;
    }
  }

  for (const ext of ALL_CODE_EXTENSIONS) {
    const indexCandidate = `${candidateBase}/index${ext}`;
    if (knownFiles.has(indexCandidate)) {
      return indexCandidate;
    }
  }

  return null;
}

/**
 * Matches a specifier against a PathAliasRule respecting segment boundaries.
 * Returns the remainder path (without leading slash) if matched, or null otherwise.
 */
export function matchAliasPrefix(specifier: string, alias: PathAliasRule): string | null {
  if (!alias.prefix) {
    return null;
  }

  if (alias.prefix.endsWith('/')) {
    return specifier.startsWith(alias.prefix) ? specifier.slice(alias.prefix.length) : null;
  }

  if (specifier === alias.prefix) {
    return '';
  }

  const withSlash = `${alias.prefix}/`;
  if (specifier.startsWith(withSlash)) {
    return specifier.slice(withSlash.length);
  }

  return null;
}

/**
 * Resolves a relative or aliased import specifier against known repository file paths.
 * Returns null for external packages (e.g. "react") or unresolved/missing targets.
 */
export function resolveImportSpecifier(params: {
  fromFile: string;
  specifier: string;
  knownFiles: Set<string>;
  aliases?: PathAliasRule[];
}): string | null {
  const { fromFile, specifier, knownFiles, aliases = [] } = params;
  const trimmed = specifier.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith('./') || trimmed.startsWith('../') || trimmed === '.' || trimmed === '..') {
    const baseDir = dirnamePosix(fromFile);
    const candidateBase = joinPosix(baseDir, trimmed);
    return tryResolveCandidate(candidateBase, knownFiles);
  }

  for (const alias of aliases) {
    const rest = matchAliasPrefix(trimmed, alias);
    if (rest !== null) {
      const baseTarget = alias.targetPrefix.endsWith('/') || !rest
        ? `${alias.targetPrefix}${rest}`
        : `${alias.targetPrefix}/${rest}`;
      const candidateBase = normalizeRepoPath(baseTarget);
      const resolved = tryResolveCandidate(candidateBase, knownFiles);
      if (resolved) {
        return resolved;
      }
    }
  }

  return null;
}
