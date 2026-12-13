import type { CodeDependencyGraph, PathAliasRule, SourceFileInput } from '../codeGraph/types';

export type ExclusionReason =
  | 'empty_path'
  | 'ignored_directory'
  | 'unsupported_extension'
  | 'exceeds_max_size'
  | 'exceeds_max_files';

export type TruncationReason = 'max_files' | 'max_file_size';

export interface SourceFilterOptions {
  maxFiles?: number;
  maxFileSizeBytes?: number;
  ignoredDirs?: string[];
}

export interface ExcludedFileRecord {
  path: string;
  reason: ExclusionReason;
}

export interface SourceFilterResult {
  files: SourceFileInput[];
  excluded: ExcludedFileRecord[];
  truncated: boolean;
  truncationReasons: TruncationReason[];
  totalInputFiles: number;
}

export interface RepositorySnapshot {
  repositoryId: string;
  ref: string;
  files: SourceFileInput[];
  aliases?: PathAliasRule[];
  /** Indicates whether the upstream provider delivered a complete repository snapshot. */
  complete: boolean;
  truncationReasons?: string[];
}

export interface RepositoryFetchParams {
  repositoryId: string;
  ref: string;
}

export interface RepositorySourceProvider {
  fetchSnapshot(params: RepositoryFetchParams): Promise<RepositorySnapshot>;
}

export interface SnapshotGraphResult {
  graph: CodeDependencyGraph;
  aliases: PathAliasRule[];
  filterResult: SourceFilterResult;
  snapshotComplete: boolean;
  truncationReasons: string[];
}
