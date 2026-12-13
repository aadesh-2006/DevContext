import { parseSourceImports } from './importParser';
import {
  detectSourceLanguage,
  matchAliasPrefix,
  normalizeRepoPath,
  resolveImportSpecifier,
} from './pathResolver';
import type {
  CodeDependencyGraph,
  CodeGraphEdge,
  CodeGraphNode,
  PathAliasRule,
  SourceFileInput,
} from './types';

function isInternalOrAliasedSpecifier(specifier: string, aliases: PathAliasRule[]): boolean {
  if (
    specifier.startsWith('./') ||
    specifier.startsWith('../') ||
    specifier === '.' ||
    specifier === '..'
  ) {
    return true;
  }
  return aliases.some((alias) => matchAliasPrefix(specifier, alias) !== null);
}

/**
 * Purely constructs a directed CodeDependencyGraph from an array of source files.
 */
export function buildCodeDependencyGraph(
  files: SourceFileInput[],
  options: { aliases?: PathAliasRule[] } = {}
): CodeDependencyGraph {
  const aliases = options.aliases ?? [];
  const normalizedFiles = new Map<string, string>();

  for (const file of files) {
    const normalizedPath = normalizeRepoPath(file.path);
    if (!normalizedPath) {
      continue;
    }
    normalizedFiles.set(normalizedPath, file.content);
  }

  const knownFiles = new Set<string>(normalizedFiles.keys());
  const nodes: Record<string, CodeGraphNode> = {};
  const edges: CodeGraphEdge[] = [];
  const edgeKeys = new Set<string>();
  const outSets = new Map<string, Set<string>>();
  const inSets = new Map<string, Set<string>>();

  for (const filePath of knownFiles) {
    outSets.set(filePath, new Set<string>());
    inSets.set(filePath, new Set<string>());
  }

  for (const [filePath, content] of normalizedFiles.entries()) {
    const parsed = parseSourceImports(filePath, content);
    const unresolvedSet = new Set<string>();

    for (const imp of parsed.imports) {
      const targetPath = resolveImportSpecifier({
        fromFile: filePath,
        specifier: imp.specifier,
        knownFiles,
        aliases,
      });

      if (!targetPath) {
        if (isInternalOrAliasedSpecifier(imp.specifier, aliases)) {
          unresolvedSet.add(imp.specifier);
        }
        continue;
      }

      const edgeKey = `${filePath}->${targetPath}:${imp.kind}`;
      if (!edgeKeys.has(edgeKey)) {
        edgeKeys.add(edgeKey);
        edges.push({
          from: filePath,
          to: targetPath,
          kind: imp.kind,
          specifier: imp.specifier,
        });
      }

      outSets.get(filePath)?.add(targetPath);
      inSets.get(targetPath)?.add(filePath);
    }

    nodes[filePath] = {
      id: filePath,
      path: filePath,
      language: detectSourceLanguage(filePath),
      supported: parsed.supported,
      unresolvedImports: Array.from(unresolvedSet).sort(),
    };
  }

  const adjacencyOut: Record<string, string[]> = {};
  const adjacencyIn: Record<string, string[]> = {};

  for (const filePath of knownFiles) {
    adjacencyOut[filePath] = Array.from(outSets.get(filePath) ?? []).sort();
    adjacencyIn[filePath] = Array.from(inSets.get(filePath) ?? []).sort();
  }

  edges.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));

  return {
    nodes,
    edges,
    adjacencyOut,
    adjacencyIn,
  };
}
