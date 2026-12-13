import type { NormalizedConfluencePage } from '../../shared/types';
import type { RawConfluencePage } from '../integrations/confluence/confluenceClient';
import { extractAdfText } from './adfExtractor';

const DEFAULT_MAX_EXCERPT_CHARS = 500;

function parseAtlasDocFormat(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }
    try {
      return JSON.parse(trimmed) as unknown;
    } catch {
      return null;
    }
  }

  if (typeof value === 'object') {
    return value;
  }

  return null;
}

function truncateExcerpt(text: string | null, maxChars: number): string | null {
  if (!text || maxChars <= 0) {
    return null;
  }
  if (text.length <= maxChars) {
    return text;
  }
  const sliced = text.slice(0, maxChars).trimEnd();
  return `${sliced}…`;
}

/**
 * Pure transformation from raw Confluence REST v2 page JSON into DevContext's canonical model.
 */
export function normalizeConfluencePage(
  raw: RawConfluencePage,
  options: {
    url?: string;
    maxExcerptChars?: number;
  } = {}
): NormalizedConfluencePage {
  const maxChars = options.maxExcerptChars ?? DEFAULT_MAX_EXCERPT_CHARS;
  const adfDocument = parseAtlasDocFormat(raw.body?.atlas_doc_format?.value);
  const fullText = extractAdfText(adfDocument);
  const excerpt = truncateExcerpt(fullText, maxChars);

  return {
    id: raw.id ?? '',
    title: raw.title ?? 'Untitled Page',
    spaceId: typeof raw.spaceId === 'string' && raw.spaceId.trim() ? raw.spaceId.trim() : null,
    status: typeof raw.status === 'string' && raw.status.trim() ? raw.status.trim() : 'current',
    versionNumber: typeof raw.version?.number === 'number' ? raw.version.number : null,
    lastUpdatedAt:
      typeof raw.version?.createdAt === 'string' && raw.version.createdAt.trim()
        ? raw.version.createdAt.trim()
        : null,
    url: options.url,
    excerpt,
  };
}
