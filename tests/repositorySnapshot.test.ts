import { describe, expect, it } from 'vitest';
import {
  buildGraphFromSnapshot,
  createInMemoryRepositoryProvider,
  extractPathAliasesFromTsConfig,
  filterRepositorySourceFiles,
  getSampleRepositoryProvider,
  SAMPLE_REPOSITORY_ID,
  SAMPLE_REPOSITORY_REF,
} from '../src/knowledge/repository';

describe('filterRepositorySourceFiles', () => {
  it('excludes ignored directories, unsupported extensions, and empty paths with observable metadata', () => {
    const result = filterRepositorySourceFiles([
      { path: '', content: '' },
      { path: 'node_modules/pkg/index.ts', content: 'export const a = 1;' },
      { path: 'dist/index.js', content: 'console.log(1);' },
      { path: 'build/app.js', content: 'console.log(2);' },
      { path: '.git/hooks/pre-commit.js', content: 'console.log(3);' },
      { path: 'coverage/lcov.js', content: 'console.log(4);' },
      { path: 'README.md', content: '# Docs' },
      { path: 'src\\main.ts', content: 'export const ok = true;' },
    ]);

    expect(result.truncated).toBe(false);
    expect(result.truncationReasons).toEqual([]);
    expect(result.totalInputFiles).toBe(8);
    expect(result.files).toEqual([{ path: 'src/main.ts', content: 'export const ok = true;' }]);
    expect(result.excluded).toEqual([
      { path: '', reason: 'empty_path' },
      { path: 'node_modules/pkg/index.ts', reason: 'ignored_directory' },
      { path: 'dist/index.js', reason: 'ignored_directory' },
      { path: 'build/app.js', reason: 'ignored_directory' },
      { path: '.git/hooks/pre-commit.js', reason: 'ignored_directory' },
      { path: 'coverage/lcov.js', reason: 'ignored_directory' },
      { path: 'README.md', reason: 'unsupported_extension' },
    ]);
  });

  it('enforces maxFileSizeBytes and maxFiles and marks snapshot truncated', () => {
    const result = filterRepositorySourceFiles(
      [
        { path: 'src/tooBig.ts', content: 'x'.repeat(100) },
        { path: 'src/a.ts', content: 'export const a = 1;' },
        { path: 'src/b.ts', content: 'export const b = 2;' },
        { path: 'src/c.ts', content: 'export const c = 3;' },
      ],
      { maxFileSizeBytes: 50, maxFiles: 2 }
    );

    expect(result.truncated).toBe(true);
    expect(result.truncationReasons).toEqual(['max_file_size', 'max_files']);
    expect(result.files.map((f) => f.path)).toEqual(['src/a.ts', 'src/b.ts']);
    expect(result.excluded).toEqual([
      { path: 'src/tooBig.ts', reason: 'exceeds_max_size' },
      { path: 'src/c.ts', reason: 'exceeds_max_files' },
    ]);
  });
});

describe('extractPathAliasesFromTsConfig', () => {
  it('parses JSONC comments, trailing commas, baseUrl, and wildcard/exact paths', () => {
    const tsconfig = `{
      // Line comment with URL "https://example.com/a//b"
      "compilerOptions": {
        /* Block comment */
        "baseUrl": "./src",
        "paths": {
          "@/*": ["*"],
          "@shared/*": ["../shared/*"],
          "@config": ["config/index.ts"],
          "@invalid/*/*": ["bad/*/pattern/*"],
        },
      },
    }`;

    expect(extractPathAliasesFromTsConfig(tsconfig)).toEqual([
      { prefix: '@/', targetPrefix: 'src/' },
      { prefix: '@shared/', targetPrefix: 'shared/' },
      { prefix: '@config', targetPrefix: 'src/config/index.ts' },
    ]);
  });

  it('resolves aliases relative to nested tsconfigPath and handles malformed JSON safely', () => {
    const nestedConfig = `{
      "compilerOptions": {
        "baseUrl": ".",
        "paths": {
          "@ui/*": ["src/*"]
        }
      }
    }`;
    expect(extractPathAliasesFromTsConfig(nestedConfig, 'packages/web/tsconfig.json')).toEqual([
      { prefix: '@ui/', targetPrefix: 'packages/web/src/' },
    ]);

    expect(extractPathAliasesFromTsConfig('{ broken json')).toEqual([]);
    expect(extractPathAliasesFromTsConfig('')).toEqual([]);
  });
});

describe('createInMemoryRepositoryProvider & buildGraphFromSnapshot', () => {
  it('builds graph using tsconfig aliases, applies alias precedence, and propagates completeness', async () => {
    const provider = createInMemoryRepositoryProvider([
      {
        repositoryId: 'acme/devcontext',
        ref: 'main',
        complete: true,
        files: [
          {
            path: 'tsconfig.json',
            content: `{
              "compilerOptions": {
                "baseUrl": ".",
                "paths": {
                  "@shared/*": ["wrong-dir/*"],
                  "@core/*": ["src/core/*"]
                }
              }
            }`,
          },
          { path: 'shared/types.ts', content: `export interface User { id: string; }` },
          { path: 'src/core/auth.ts', content: `import type { User } from '@shared/types';` },
          { path: 'src/app.ts', content: `import '@core/auth';` },
          { path: 'node_modules/x/index.ts', content: `export const x = 1;` },
        ],
        aliases: [{ prefix: '@shared/', targetPrefix: 'from-snapshot/' }],
      },
    ]);

    const snapshot = await provider.fetchSnapshot({
      repositoryId: 'acme/devcontext',
      ref: 'main',
    });

    const result = buildGraphFromSnapshot(snapshot, {
      additionalAliases: [{ prefix: '@shared/', targetPrefix: 'shared/' }],
    });

    // additionalAliases overrides snapshot.aliases and tsconfig.json for @shared/
    expect(result.aliases).toEqual([
      { prefix: '@shared/', targetPrefix: 'shared/' },
      { prefix: '@core/', targetPrefix: 'src/core/' },
    ]);
    expect(result.snapshotComplete).toBe(true);
    expect(result.truncationReasons).toEqual([]);
    expect(result.graph.adjacencyOut['src/core/auth.ts']).toEqual(['shared/types.ts']);
    expect(result.graph.adjacencyOut['src/app.ts']).toEqual(['src/core/auth.ts']);
  });

  it('propagates incomplete snapshot status from provider or filter truncation', () => {
    const result = buildGraphFromSnapshot(
      {
        repositoryId: 'acme/repo',
        ref: 'pr-1',
        complete: false,
        truncationReasons: ['provider_rate_limit'],
        files: [
          { path: 'src/a.ts', content: 'export const a = 1;' },
          { path: 'src/b.ts', content: 'export const b = 2;' },
        ],
      },
      { filter: { maxFiles: 1 } }
    );

    expect(result.snapshotComplete).toBe(false);
    expect(result.truncationReasons).toEqual(['max_files', 'provider_rate_limit']);
  });

  it('provides a bounded, isolated sample repository snapshot that does not leak mutations', async () => {
    const provider = getSampleRepositoryProvider();
    const first = await provider.fetchSnapshot({
      repositoryId: SAMPLE_REPOSITORY_ID,
      ref: SAMPLE_REPOSITORY_REF,
    });

    const totalBytes = first.files.reduce((sum, f) => sum + f.content.length, 0);
    expect(first.repositoryId).toBe('devcontext-sample');
    expect(first.ref).toBe('main');
    expect(first.complete).toBe(true);
    expect(totalBytes).toBeLessThan(10_000);

    // Mutate fetched snapshot and verify subsequent fetch is unaffected
    first.files[0].content = 'MUTATED';
    first.files.push({ path: 'src/hacked.ts', content: '' });

    const second = await provider.fetchSnapshot({
      repositoryId: SAMPLE_REPOSITORY_ID,
      ref: SAMPLE_REPOSITORY_REF,
    });
    expect(second.files.some((f) => f.path === 'src/hacked.ts')).toBe(false);
    expect(second.files[0].content).not.toBe('MUTATED');
  });
});
