import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MarkdownPreview } from '../static/frontend/src/MarkdownPreview';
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

describe('MarkdownPreview component rendering', () => {
  it('renders headings, unordered lists, bold, italic, and inline code as safe HTML', () => {
    const draft = [
      '# Incident Triage Summary: KAN-1',
      '- **Summary:** Production outage',
      '- *Note: Jira changelog is unavailable.*',
      '',
      '## Timeline',
      '- `2026-12-10T01:00:00.000Z` — Status: `Open` -> `In Progress`',
      '',
      '### Next Steps',
      'Confirm root cause manually.',
    ].join('\n');

    const html = renderToStaticMarkup(createElement(MarkdownPreview, { content: draft }));

    expect(html).toContain('<h4 class="md-h1"><span>Incident Triage Summary: KAN-1</span></h4>');
    expect(html).toContain('<h5 class="md-h2"><span>Timeline</span></h5>');
    expect(html).toContain('<h6 class="md-h3"><span>Next Steps</span></h6>');
    expect(html).toContain('<ul class="md-list">');
    expect(html).toContain('<li><strong>Summary:</strong><span> Production outage</span></li>');
    expect(html).toContain('<li><em>Note: Jira changelog is unavailable.</em></li>');
    expect(html).toContain('<code class="md-code">2026-12-10T01:00:00.000Z</code>');
    expect(html).toContain('<p class="md-paragraph"><span>Confirm root cause manually.</span></p>');
  });

  it('escapes HTML-like and script payloads without injecting executable tags', () => {
    const malicious = '# Alert <img src=x onerror=alert(1)>\n- <script>alert("xss")</script> in **auth**';
    const html = renderToStaticMarkup(createElement(MarkdownPreview, { content: malicious }));

    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img ');
    expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('<strong>auth</strong>');
  });

  it('renders lists and inline tokens without React key warnings', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      renderToStaticMarkup(
        createElement(MarkdownPreview, {
          content: '# Summary\n- **Item 1:** `code`\n- *Item 2*',
        })
      );
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
