import { isSupportedCodeFile, normalizeRepoPath } from '../codeGraph';
import type { SourceFileInput } from '../codeGraph/types';
import type {
  ExcludedFileRecord,
  SourceFilterOptions,
  SourceFilterResult,
  TruncationReason,
} from './types';

export const DEFAULT_IGNORED_DIRS = [
  'node_modules',
  'dist',
  'build',
  '.git',
  'coverage',
] as const;

export const DEFAULT_MAX_FILES = 500;
export const DEFAULT_MAX_FILE_SIZE_BYTES = 256 * 1024; // 256 KB

function hasIgnoredDirectory(normalizedPath: string, ignoredSet: Set<string>): boolean {
  const segments = normalizedPath.split('/');
  // Check directory segments (all segments except the final filename)
  for (let i = 0; i < segments.length - 1; i += 1) {
    if (ignoredSet.has(segments[i])) {
      return true;
    }
  }
  return false;
}

/**
 * Filters repository files to supported TS/JS modules, excluding ignored directories,
 * oversized files, and files beyond `maxFiles`, while recording every exclusion.
 */
export function filterRepositorySourceFiles(
  files: SourceFileInput[],
  options: SourceFilterOptions = {}
): SourceFilterResult {
  const maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES;
  const maxFileSizeBytes = options.maxFileSizeBytes ?? DEFAULT_MAX_FILE_SIZE_BYTES;
  const ignoredSet = new Set(options.ignoredDirs ?? DEFAULT_IGNORED_DIRS);

  const accepted: SourceFileInput[] = [];
  const excluded: ExcludedFileRecord[] = [];
  const truncationSet = new Set<TruncationReason>();
  const seenAccepted = new Set<string>();

  for (const file of files) {
    const normalizedPath = normalizeRepoPath(file.path);
    if (!normalizedPath) {
      excluded.push({ path: file.path, reason: 'empty_path' });
      continue;
    }

    if (hasIgnoredDirectory(normalizedPath, ignoredSet)) {
      excluded.push({ path: normalizedPath, reason: 'ignored_directory' });
      continue;
    }

    if (!isSupportedCodeFile(normalizedPath)) {
      excluded.push({ path: normalizedPath, reason: 'unsupported_extension' });
      continue;
    }

    const sizeBytes = Buffer.byteLength(file.content ?? '', 'utf8');
    if (sizeBytes > maxFileSizeBytes) {
      excluded.push({ path: normalizedPath, reason: 'exceeds_max_size' });
      truncationSet.add('max_file_size');
      continue;
    }

    if (accepted.length >= maxFiles && !seenAccepted.has(normalizedPath)) {
      excluded.push({ path: normalizedPath, reason: 'exceeds_max_files' });
      truncationSet.add('max_files');
      continue;
    }

    seenAccepted.add(normalizedPath);
    accepted.push({ path: normalizedPath, content: file.content });
  }

  const truncationReasons = Array.from(truncationSet).sort();

  return {
    files: accepted,
    excluded,
    truncated: truncationReasons.length > 0,
    truncationReasons,
    totalInputFiles: files.length,
  };
}
