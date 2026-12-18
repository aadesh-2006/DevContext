import { describe, expect, it } from 'vitest';
import {
  parseInlineMarkdown,
  parseMarkdownBlocks,
} from '../static/frontend/src/markdown';

describe('incident draft Markdown parser', () => {
  it('parses headings, lists, inline code, bold, and emphasis without literal Markdown syntax', () => {
    const draft = [
      '# Incident Triage Summary: KAN-1',
      '- **Summary:** Production outage',
      '- *Note: Jira changelog is unavailable.*',
      '',
      '## Timeline',
      '- `2026-12-10T01:00:00.000Z` — Status: `Open` -> `In Progress`',
    ].join('\n');

    const blocks = parseMarkdownBlocks(draft);
    expect(blocks).toHaveLength(4);
    expect(blocks[0]).toEqual({
      kind: 'heading',
      level: 1,
      tokens: [{ kind: 'text', text: 'Incident Triage Summary: KAN-1' }],
    });
    expect(blocks[1]).toEqual({
      kind: 'list',
      items: [
        [
          { kind: 'bold', text: 'Summary:' },
          { kind: 'text', text: ' Production outage' },
        ],
        [{ kind: 'italic', text: 'Note: Jira changelog is unavailable.' }],
      ],
    });
    expect(blocks[2]).toEqual({
      kind: 'heading',
      level: 2,
      tokens: [{ kind: 'text', text: 'Timeline' }],
    });
    expect(blocks[3]).toEqual({
      kind: 'list',
      items: [
        [
          { kind: 'code', text: '2026-12-10T01:00:00.000Z' },
          { kind: 'text', text: ' — Status: ' },
          { kind: 'code', text: 'Open' },
          { kind: 'text', text: ' -> ' },
          { kind: 'code', text: 'In Progress' },
        ],
      ],
    });
  });

  it('preserves raw HTML-like text as plain text tokens without interpreting tags', () => {
    const tokens = parseInlineMarkdown('Alert <script>alert(1)</script> in **auth**');
    expect(tokens).toEqual([
      { kind: 'text', text: 'Alert <script>alert(1)</script> in ' },
      { kind: 'bold', text: 'auth' },
    ]);
  });
});
