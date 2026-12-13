import { describe, expect, it } from 'vitest';
import { buildCodeDependencyGraph } from '../src/knowledge/codeGraph';
import { analyzeChangeSetImpact } from '../src/knowledge/impact';

describe('analyzeChangeSetImpact', () => {
  it('aggregates direct/transitive dependents across multiple changed files and excludes changed files', () => {
    const graph = buildCodeDependencyGraph([
      { path: 'src/core/a.ts', content: `export const a = 1;` },
      { path: 'src/core/b.ts', content: `import { a } from './a';\nexport const b = a;` },
      { path: 'src/service/s1.ts', content: `import { a } from '../core/a';\nimport { b } from '../core/b';` },
      { path: 'src/ui/p1.ts', content: `import '../service/s1';` },
      { path: 'src/ui/p2.ts', content: `import '../core/b';` },
    ]);

    // Both a.ts and b.ts are changed; b.ts must NOT appear in downstream affectedFiles
    const impact = analyzeChangeSetImpact(graph, ['src\\core\\b.ts', 'src/core/a.ts', 'src/deleted.ts']);

    expect(impact.changedFiles).toEqual(['src/core/a.ts', 'src/core/b.ts', 'src/deleted.ts']);
    expect(impact.missingFiles).toEqual(['src/deleted.ts']);
    expect(impact.directDependents).toEqual(['src/service/s1.ts', 'src/ui/p2.ts']);
    expect(impact.transitiveDependents).toEqual(['src/service/s1.ts', 'src/ui/p1.ts', 'src/ui/p2.ts']);
    expect(impact.affectedFiles).toEqual(['src/service/s1.ts', 'src/ui/p1.ts', 'src/ui/p2.ts']);
    expect(impact.hasCycle).toBe(false);
    expect(impact.riskLevel).toBe('medium'); // 3 affectedFiles >= mediumAffectedFiles (3)
    expect(impact.snapshotComplete).toBe(true);
  });

  it('classifies low, medium (by changed file count), and high (by fan-out or cycle) risk deterministically', () => {
    const smallGraph = buildCodeDependencyGraph([
      { path: 'src/a.ts', content: 'export const a = 1;' },
      { path: 'src/b.ts', content: 'export const b = 2;' },
      { path: 'src/c.ts', content: 'export const c = 3;' },
      { path: 'src/d.ts', content: 'export const d = 4;' },
      { path: 'src/consumer.ts', content: `import './a';` },
    ]);

    const lowImpact = analyzeChangeSetImpact(smallGraph, ['src/a.ts']);
    expect(lowImpact.riskLevel).toBe('low');

    const mediumByChangedCount = analyzeChangeSetImpact(smallGraph, [
      'src/a.ts',
      'src/b.ts',
      'src/c.ts',
      'src/d.ts',
    ]);
    expect(mediumByChangedCount.riskLevel).toBe('medium');

    // High risk by >= 10 affected files
    const manyFiles = [{ path: 'src/hub.ts', content: 'export const hub = 1;' }];
    for (let i = 0; i < 10; i += 1) {
      manyFiles.push({ path: `src/leaf${i}.ts`, content: `import './hub';` });
    }
    const fanOutGraph = buildCodeDependencyGraph(manyFiles);
    const highFanOut = analyzeChangeSetImpact(fanOutGraph, ['src/hub.ts']);
    expect(highFanOut.affectedFiles).toHaveLength(10);
    expect(highFanOut.riskLevel).toBe('high');

    // High risk by reachable cycle
    const cycleGraph = buildCodeDependencyGraph([
      { path: 'src/x.ts', content: `import './y';` },
      { path: 'src/y.ts', content: `import './x';` },
    ]);
    const cycleImpact = analyzeChangeSetImpact(cycleGraph, ['src/x.ts'], {
      snapshotComplete: false,
      truncationReasons: ['max_files'],
    });
    expect(cycleImpact.hasCycle).toBe(true);
    expect(cycleImpact.riskLevel).toBe('high');
    expect(cycleImpact.snapshotComplete).toBe(false);
    expect(cycleImpact.truncationReasons).toEqual(['max_files']);
    expect(cycleImpact.riskReasons).toContain(
      'Analysis is based on an incomplete or truncated repository snapshot.'
    );
  });
});
