import { normalizeRepoPath } from './pathResolver';
import type { BlastRadiusResult, CodeDependencyGraph } from './types';

type VisitState = 1 | 2; // 1 = visiting (on active stack), 2 = visited

/**
 * O(V + E) three-state DFS from `startFile` collecting all reachable nodes (excluding
 * `startFile` itself) and detecting any cycle anywhere in the reachable subgraph.
 */
function collectReachable(
  adjacency: Record<string, string[]>,
  startFile: string
): { reachable: string[]; hasCycle: boolean } {
  const normalized = normalizeRepoPath(startFile);
  const state = new Map<string, VisitState>();
  const reachable = new Set<string>();
  let hasCycle = false;

  // Iterative DFS using explicit frames to avoid call-stack overflow on deep graphs
  const dfs = (root: string) => {
    state.set(root, 1);
    const stack: Array<{ node: string; neighbors: string[]; index: number }> = [
      { node: root, neighbors: adjacency[root] ?? [], index: 0 },
    ];

    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      if (frame.index >= frame.neighbors.length) {
        state.set(frame.node, 2);
        stack.pop();
        continue;
      }

      const next = frame.neighbors[frame.index];
      frame.index += 1;

      if (next !== normalized) {
        reachable.add(next);
      }

      const nextState = state.get(next);
      if (nextState === 1) {
        hasCycle = true;
      } else if (nextState === undefined) {
        state.set(next, 1);
        stack.push({ node: next, neighbors: adjacency[next] ?? [], index: 0 });
      }
    }
  };

  dfs(normalized);

  return {
    reachable: Array.from(reachable).sort(),
    hasCycle,
  };
}

export function getDirectDependencies(
  graph: CodeDependencyGraph,
  filePath: string
): string[] {
  const normalized = normalizeRepoPath(filePath);
  return [...(graph.adjacencyOut[normalized] ?? [])];
}

export function getTransitiveDependencies(
  graph: CodeDependencyGraph,
  filePath: string
): string[] {
  return collectReachable(graph.adjacencyOut, filePath).reachable;
}

export function getDirectDependents(
  graph: CodeDependencyGraph,
  filePath: string
): string[] {
  const normalized = normalizeRepoPath(filePath);
  return [...(graph.adjacencyIn[normalized] ?? [])];
}

export function getTransitiveDependents(
  graph: CodeDependencyGraph,
  filePath: string
): string[] {
  return collectReachable(graph.adjacencyIn, filePath).reachable;
}

/**
 * Computes direct/transitive dependencies, direct/transitive dependents (blast radius),
 * cycle presence in reachable subgraphs, and unresolved imports for a target file.
 */
export function analyzeBlastRadius(
  graph: CodeDependencyGraph,
  filePath: string
): BlastRadiusResult {
  const normalized = normalizeRepoPath(filePath);
  const node = graph.nodes[normalized];

  if (!node) {
    return {
      targetFile: normalized,
      exists: false,
      directDependencies: [],
      transitiveDependencies: [],
      directDependents: [],
      transitiveDependents: [],
      hasCycle: false,
      unresolvedImports: [],
    };
  }

  const outResult = collectReachable(graph.adjacencyOut, normalized);
  const inResult = collectReachable(graph.adjacencyIn, normalized);

  return {
    targetFile: normalized,
    exists: true,
    directDependencies: getDirectDependencies(graph, normalized),
    transitiveDependencies: outResult.reachable,
    directDependents: getDirectDependents(graph, normalized),
    transitiveDependents: inResult.reachable,
    hasCycle: outResult.hasCycle || inResult.hasCycle,
    unresolvedImports: [...node.unresolvedImports],
  };
}
