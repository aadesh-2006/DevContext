import { describe, expect, it } from 'vitest';
import { normalizeConfluencePage } from '../src/normalization/confluenceNormalizer';

describe('normalizeConfluencePage', () => {
  it('normalizes a Confluence REST v2 page with JSON-stringified atlas_doc_format', () => {
    const adfJson = JSON.stringify({
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: 'Decision' }],
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Use Atlassian Forge as the primary platform.' }],
        },
      ],
    });

    const normalized = normalizeConfluencePage(
      {
        id: '987654',
        title: 'ADR 0001: Platform Direction',
        spaceId: '1001',
        status: 'current',
        version: { number: 4, createdAt: '2026-12-10T10:00:00.000Z' },
        body: {
          atlas_doc_format: {
            value: adfJson,
          },
        },
      },
      { url: 'https://acme.atlassian.net/wiki/spaces/ENG/pages/987654' }
    );

    expect(normalized).toEqual({
      id: '987654',
      title: 'ADR 0001: Platform Direction',
      spaceId: '1001',
      status: 'current',
      versionNumber: 4,
      lastUpdatedAt: '2026-12-10T10:00:00.000Z',
      url: 'https://acme.atlassian.net/wiki/spaces/ENG/pages/987654',
      excerpt: 'Decision\nUse Atlassian Forge as the primary platform.',
    });
  });

  it('handles malformed JSON, missing body, and excerpt truncation safely', () => {
    const malformed = normalizeConfluencePage({
      id: '100',
      title: 'Broken Body',
      body: { atlas_doc_format: { value: '{not-valid-json' } },
    });
    expect(malformed.excerpt).toBeNull();
    expect(malformed.versionNumber).toBeNull();

    const longText = 'A'.repeat(600);
    const truncated = normalizeConfluencePage(
      {
        id: '101',
        title: 'Long Page',
        body: {
          atlas_doc_format: {
            value: {
              type: 'doc',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: longText }] }],
            },
          },
        },
      },
      { maxExcerptChars: 20 }
    );
    expect(truncated.excerpt).toBe(`${'A'.repeat(20)}…`);
  });

  it('applies defaults for missing title, spaceId, status, and returns null excerpt for non-positive maxExcerptChars', () => {
    const normalized = normalizeConfluencePage({
      id: '200',
      body: {
        atlas_doc_format: {
          value: {
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Some content' }] }],
          },
        },
      },
    });

    expect(normalized.title).toBe('Untitled Page');
    expect(normalized.spaceId).toBeNull();
    expect(normalized.status).toBe('current');
    expect(normalized.excerpt).toBe('Some content');

    const zeroMax = normalizeConfluencePage(
      {
        id: '201',
        title: 'Zero Max',
        body: {
          atlas_doc_format: {
            value: {
              type: 'doc',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hidden' }] }],
            },
          },
        },
      },
      { maxExcerptChars: 0 }
    );
    expect(zeroMax.excerpt).toBeNull();

    const negativeMax = normalizeConfluencePage(
      {
        id: '202',
        title: 'Negative Max',
        body: {
          atlas_doc_format: {
            value: {
              type: 'doc',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hidden' }] }],
            },
          },
        },
      },
      { maxExcerptChars: -5 }
    );
    expect(negativeMax.excerpt).toBeNull();
  });
});
