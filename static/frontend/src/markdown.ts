export type InlineMarkdownToken =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'italic'; text: string }
  | { kind: 'code'; text: string };

export type MarkdownBlock =
  | { kind: 'heading'; level: 1 | 2 | 3; tokens: InlineMarkdownToken[] }
  | { kind: 'list'; items: InlineMarkdownToken[][] }
  | { kind: 'paragraph'; tokens: InlineMarkdownToken[] };

const INLINE_TOKEN_RE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;

/**
 * Parses inline Markdown (`code`, **bold**, *italic*) into safe plain-text tokens.
 * Never interprets raw HTML tags.
 */
export function parseInlineMarkdown(text: string): InlineMarkdownToken[] {
  const tokens: InlineMarkdownToken[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(INLINE_TOKEN_RE)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      tokens.push({ kind: 'text', text: text.slice(lastIndex, index) });
    }

    const raw = match[0];
    if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ kind: 'code', text: raw.slice(1, -1) });
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ kind: 'bold', text: raw.slice(2, -2) });
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push({ kind: 'italic', text: raw.slice(1, -1) });
    }

    lastIndex = index + raw.length;
  }

  if (lastIndex < text.length) {
    tokens.push({ kind: 'text', text: text.slice(lastIndex) });
  }

  return tokens.length > 0 ? tokens : [{ kind: 'text', text }];
}

/**
 * Parses a subset of Markdown (headings, unordered `- ` lists, and paragraphs)
 * into structured blocks for safe React rendering.
 */
export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let listItems: InlineMarkdownToken[][] = [];

  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push({ kind: 'list', items: listItems });
      listItems = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      flushList();
      const level = headingMatch[1].length as 1 | 2 | 3;
      blocks.push({
        kind: 'heading',
        level,
        tokens: parseInlineMarkdown(headingMatch[2]),
      });
      continue;
    }

    if (line.startsWith('- ')) {
      listItems.push(parseInlineMarkdown(line.slice(2)));
      continue;
    }

    flushList();
    blocks.push({ kind: 'paragraph', tokens: parseInlineMarkdown(line) });
  }

  flushList();
  return blocks;
}
