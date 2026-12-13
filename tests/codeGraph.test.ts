import { describe, expect, it } from 'vitest';
import {
  analyzeBlastRadius,
  buildCodeDependencyGraph,
  getDirectDependencies,
  getDirectDependents,
  getTransitiveDependencies,
  getTransitiveDependents,
  parseSourceImports,
} from '../src/knowledge/codeGraph';

describe('parseSourceImports', () => {
  it('extracts ES imports, re-exports, dynamic imports, and require() while ignoring comments', () => {
    const code = `
      // import { ignored } from './commented-out';
      /*
        export * from './block-commented';
        require('./also-commented');
      */
      import React from 'react';
      import type { User } from './types';
      import {
        formatName,
        formatDate,
      } from '../utils/format';
      import './polyfills';
      export { helper } from './helper';
      export * from './reexport-all';
      const lazy = () => import('./lazyPanel');
      const legacy = require('./legacyCommonJs');
      const textWithFakeImport = "not a real import";
    `;

    const parsed = parseSourceImports('src/components/Profile.tsx', code);
    expect(parsed.supported).toBe(true);
    expect(parsed.imports).toEqual([
      { specifier: 'react', kind: 'es_import' },
      { specifier: './types', kind: 'es_import' },
      { specifier: '../utils/format', kind: 'es_import' },
      { specifier: './polyfills', kind: 'es_import' },
      { specifier: './helper', kind: 'es_reexport' },
      { specifier: './reexport-all', kind: 'es_reexport' },
      { specifier: './lazyPanel', kind: 'dynamic_import' },
      { specifier: './legacyCommonJs', kind: 'commonjs_require' },
    ]);
  });

  it('deduplicates identical imports and handles unsupported or malformed files safely', () => {
    const dupCode = `
      import { a } from './shared';
      import { b } from './shared';
    `;
    expect(parseSourceImports('src/a.ts', dupCode).imports).toEqual([
      { specifier: './shared', kind: 'es_import' },
    ]);

    expect(parseSourceImports('README.md', 'import "./foo";')).toEqual({
      supported: false,
      imports: [],
    });

    const malformed = `
      import { broken from './validTarget';
      const x = ((( ;;;
    `;
    expect(parseSourceImports('src/broken.ts', malformed).supported).toBe(true);
  });
});

describe('buildCodeDependencyGraph & queries', () => {
  it('resolves relative, index, ESM .js->.ts, and aliased imports and computes blast radius', () => {
    const files = [
      {
        path: 'shared/types.ts',
        content: `export interface Issue { id: string; }`,
      },
      {
        path: 'src/utils/index.ts',
        content: `export * from './format';`,
      },
      {
        path: 'src/utils/format.ts',
        content: `import type { Issue } from '@shared/types';\nexport const fmt = (i: Issue) => i.id;`,
      },
      {
        path: 'src/services/issueService.ts',
        content: `
          import { fmt } from '../utils';
          import { missing } from './doesNotExist';
          import 'external-pkg';
          export const run = () => fmt({ id: '1' });
        `,
      },
      {
        path: 'src/resolvers/panel.ts',
        content: `
          import { run } from '@/services/issueService.js';
          export const handler = () => run();
        `,
      },
      {
        path: 'src/resolvers/otherConsumer.ts',
        content: `import { fmt } from '../utils/format';\nexport const other = fmt;`,
      },
      {
        path: 'docs/README.md',
        content: `# Docs`,
      },
    ];

    const graph = buildCodeDependencyGraph(files, {
      aliases: [
        { prefix: '@shared/', targetPrefix: 'shared/' },
        { prefix: '@/', targetPrefix: 'src/' },
      ],
    });

    expect(graph.nodes['docs/README.md'].supported).toBe(false);
    expect(graph.nodes['src/services/issueService.ts'].unresolvedImports).toEqual([
      './doesNotExist',
    ]);

    expect(getDirectDependencies(graph, 'src/services/issueService.ts')).toEqual([
      'src/utils/index.ts',
    ]);
    expect(getTransitiveDependencies(graph, 'src/resolvers/panel.ts')).toEqual([
      'shared/types.ts',
      'src/services/issueService.ts',
      'src/utils/format.ts',
      'src/utils/index.ts',
    ]);

    expect(getDirectDependents(graph, 'src/utils/format.ts')).toEqual([
      'src/resolvers/otherConsumer.ts',
      'src/utils/index.ts',
    ]);
    expect(getTransitiveDependents(graph, 'shared/types.ts')).toEqual([
      'src/resolvers/otherConsumer.ts',
      'src/resolvers/panel.ts',
      'src/services/issueService.ts',
      'src/utils/format.ts',
      'src/utils/index.ts',
    ]);

    const blast = analyzeBlastRadius(graph, 'shared/types.ts');
    expect(blast).toEqual({
      targetFile: 'shared/types.ts',
      exists: true,
      directDependencies: [],
      transitiveDependencies: [],
      directDependents: ['src/utils/format.ts'],
      transitiveDependents: [
        'src/resolvers/otherConsumer.ts',
        'src/resolvers/panel.ts',
        'src/services/issueService.ts',
        'src/utils/format.ts',
        'src/utils/index.ts',
      ],
      hasCycle: false,
      unresolvedImports: [],
    });

    expect(analyzeBlastRadius(graph, 'src/nonexistent.ts')).toEqual({
      targetFile: 'src/nonexistent.ts',
      exists: false,
      directDependencies: [],
      transitiveDependencies: [],
      directDependents: [],
      transitiveDependents: [],
      hasCycle: false,
      unresolvedImports: [],
    });
  });

  it('handles circular dependencies safely without infinite recursion', () => {
    const graph = buildCodeDependencyGraph([
      { path: 'src/a.ts', content: `import { b } from './b';\nexport const a = b;` },
      { path: 'src/b.ts', content: `import { c } from './c';\nexport const b = c;` },
      { path: 'src/c.ts', content: `import { a } from './a';\nexport const c = a;` },
    ]);

    const blast = analyzeBlastRadius(graph, 'src/a.ts');
    expect(blast.hasCycle).toBe(true);
    expect(blast.directDependencies).toEqual(['src/b.ts']);
    expect(blast.transitiveDependencies).toEqual(['src/b.ts', 'src/c.ts']);
    expect(blast.directDependents).toEqual(['src/c.ts']);
    expect(blast.transitiveDependents).toEqual(['src/b.ts', 'src/c.ts']);
  });

  it('ignores computed dynamic imports as static dependencies', () => {
    const code = `
      const target = './secret';
      const a = import(target);
      const b = import(\`./dir/\${target}\`);
      import { staticDep } from './staticDep';
    `;
    expect(parseSourceImports('src/entry.ts', code).imports).toEqual([
      { specifier: './staticDep', kind: 'es_import' },
    ]);
  });

  it('detects cycles reachable from a non-cycle target and self-import cycles', () => {
    const reachableCycleGraph = buildCodeDependencyGraph([
      { path: 'src/entry.ts', content: `import { b } from './b';` },
      { path: 'src/b.ts', content: `import { c } from './c';` },
      { path: 'src/c.ts', content: `import { b } from './b';` },
    ]);

    const entryBlast = analyzeBlastRadius(reachableCycleGraph, 'src/entry.ts');
    expect(entryBlast.hasCycle).toBe(true);
    expect(entryBlast.transitiveDependencies).toEqual(['src/b.ts', 'src/c.ts']);

    const selfCycleGraph = buildCodeDependencyGraph([
      { path: 'src/self.ts', content: `import './self';` },
    ]);
    const selfBlast = analyzeBlastRadius(selfCycleGraph, 'src/self.ts');
    expect(selfBlast.hasCycle).toBe(true);
    expect(selfBlast.directDependencies).toEqual(['src/self.ts']);
    expect(selfBlast.transitiveDependencies).toEqual([]);
  });

  it('normalizes Windows backslashes, ignores empty paths, and resolves .mjs/.cjs to .mts/.cts', () => {
    const graph = buildCodeDependencyGraph([
      { path: '', content: `import './a';` },
      { path: '   ', content: `import './a';` },
      { path: 'src\\esmMod.mts', content: `export const esm = 1;` },
      { path: 'src\\cjsMod.cts', content: `export const cjs = 2;` },
      {
        path: 'src\\consumer.ts',
        content: `
          import { esm } from './esmMod.mjs';
          const c = require('./cjsMod.cjs');
        `,
      },
    ]);

    expect(Object.keys(graph.nodes).sort()).toEqual([
      'src/cjsMod.cts',
      'src/consumer.ts',
      'src/esmMod.mts',
    ]);
    expect(getDirectDependencies(graph, 'src\\consumer.ts')).toEqual([
      'src/cjsMod.cts',
      'src/esmMod.mts',
    ]);
  });

  it('enforces alias segment boundaries without false-matching @apple/pkg', () => {
    const graph = buildCodeDependencyGraph(
      [
        { path: 'src/app/index.ts', content: `export const app = 1;` },
        { path: 'src/app/utils.ts', content: `export const util = 2;` },
        {
          path: 'src/main.ts',
          content: `
            import { app } from '@app';
            import { util } from '@app/utils';
            import apple from '@apple/pkg';
          `,
        },
      ],
      {
        aliases: [{ prefix: '@app', targetPrefix: 'src/app' }],
      }
    );

    expect(getDirectDependencies(graph, 'src/main.ts')).toEqual([
      'src/app/index.ts',
      'src/app/utils.ts',
    ]);
    expect(graph.nodes['src/main.ts'].unresolvedImports).toEqual([]);
  });
});
