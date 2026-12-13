/**
 * Pure data contracts for Milestone 3A: Static Code Dependency Graph (v1).
 * Intentionally decoupled from Jira, Confluence, Bitbucket, and Forge APIs.
 */

export type SourceLanguage = 'typescript' | 'javascript' | 'unknown';

export type DependencyKind =
  | 'es_import'
  | 'es_reexport'
  | 'dynamic_import'
  | 'commonjs_require';

export interface SourceFileInput {
  path: string;
  content: string;
}

export interface PathAliasRule {
  /** Alias prefix, e.g. "@shared/" or "@/" */
  prefix: string;
  /** Target repository-relative prefix, e.g. "shared/" or "src/" */
  targetPrefix: string;
}

export interface RawImportSpecifier {
  specifier: string;
  kind: DependencyKind;
}

export interface CodeGraphNode {
  id: string;
  path: string;
  language: SourceLanguage;
  supported: boolean;
  unresolvedImports: string[];
}

export interface CodeGraphEdge {
  from: string;
  to: string;
  kind: DependencyKind;
  specifier: string;
}

export interface CodeDependencyGraph {
  nodes: Record<string, CodeGraphNode>;
  edges: CodeGraphEdge[];
  /** Map from file path -> sorted unique direct dependency file paths */
  adjacencyOut: Record<string, string[]>;
  /** Map from file path -> sorted unique direct dependent file paths */
  adjacencyIn: Record<string, string[]>;
}

export interface BlastRadiusResult {
  targetFile: string;
  exists: boolean;
  directDependencies: string[];
  transitiveDependencies: string[];
  directDependents: string[];
  transitiveDependents: string[];
  hasCycle: boolean;
  unresolvedImports: string[];
}
