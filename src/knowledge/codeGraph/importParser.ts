import { isSupportedCodeFile } from './pathResolver';
import type { DependencyKind, RawImportSpecifier } from './types';

export interface ParsedSourceImports {
  supported: boolean;
  imports: RawImportSpecifier[];
}

/**
 * Replaces // and /* ... *\/ comments with spaces while preserving string/template literals
 * so commented-out imports are not falsely extracted.
 */
function stripCommentsPreservingStrings(source: string): string {
  const out: string[] = [];
  let i = 0;
  const len = source.length;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    // Single-line comment
    if (ch === '/' && next === '/') {
      out.push(' ', ' ');
      i += 2;
      while (i < len && source[i] !== '\n') {
        out.push(' ');
        i += 1;
      }
      continue;
    }

    // Multi-line comment
    if (ch === '/' && next === '*') {
      out.push(' ', ' ');
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
        out.push(source[i] === '\n' ? '\n' : ' ');
        i += 1;
      }
      if (i < len) {
        out.push(' ', ' ');
        i += 2;
      }
      continue;
    }

    // String or template literal
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      out.push(ch);
      i += 1;
      while (i < len) {
        const cur = source[i];
        out.push(cur);
        i += 1;
        if (cur === '\\' && i < len) {
          out.push(source[i]);
          i += 1;
          continue;
        }
        if (cur === quote) {
          break;
        }
      }
      continue;
    }

    out.push(ch);
    i += 1;
  }

  return out.join('');
}

const ES_NAMED_IMPORT_RE =
  /(?:^|[;\n])\s*import\s+(?:type\s+)?[^;'"]+?\s+from\s+['"]([^'"]+)['"]/g;
const ES_SIDE_EFFECT_IMPORT_RE = /(?:^|[;\n])\s*import\s+['"]([^'"]+)['"]/g;
const ES_EXPORT_FROM_RE =
  /(?:^|[;\n])\s*export\s+(?:type\s+)?(?:\*(?:\s+as\s+[\w$]+)?|\{[^;'"]*?\})\s+from\s+['"]([^'"]+)['"]/g;
const DYNAMIC_IMPORT_RE = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const REQUIRE_CALL_RE = /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

/**
 * Extracts static ES imports/re-exports, static dynamic imports, and static CommonJS require()
 * specifiers from TypeScript/JavaScript source text.
 * Unsupported file types return `{ supported: false, imports: [] }`.
 */
export function parseSourceImports(filePath: string, content: string): ParsedSourceImports {
  if (!isSupportedCodeFile(filePath)) {
    return { supported: false, imports: [] };
  }

  if (typeof content !== 'string' || content.trim().length === 0) {
    return { supported: true, imports: [] };
  }

  const sanitized = stripCommentsPreservingStrings(content);
  const imports: RawImportSpecifier[] = [];
  const seen = new Set<string>();

  const addMatch = (specifier: string | undefined, kind: DependencyKind) => {
    if (!specifier) {
      return;
    }
    const trimmed = specifier.trim();
    if (!trimmed) {
      return;
    }
    const key = `${kind}:${trimmed}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    imports.push({ specifier: trimmed, kind });
  };

  for (const match of sanitized.matchAll(ES_NAMED_IMPORT_RE)) {
    addMatch(match[1], 'es_import');
  }
  for (const match of sanitized.matchAll(ES_SIDE_EFFECT_IMPORT_RE)) {
    addMatch(match[1], 'es_import');
  }
  for (const match of sanitized.matchAll(ES_EXPORT_FROM_RE)) {
    addMatch(match[1], 'es_reexport');
  }
  for (const match of sanitized.matchAll(DYNAMIC_IMPORT_RE)) {
    addMatch(match[1], 'dynamic_import');
  }
  for (const match of sanitized.matchAll(REQUIRE_CALL_RE)) {
    addMatch(match[1], 'commonjs_require');
  }

  return { supported: true, imports };
}
