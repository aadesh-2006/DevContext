import type { ReactNode } from 'react';
import {
  parseMarkdownBlocks,
  type InlineMarkdownToken,
} from './markdown';

function renderInlineTokens(tokens: InlineMarkdownToken[], keyPrefix: string): ReactNode[] {
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (token.kind) {
      case 'code':
        return (
          <code key={key} className="md-code">
            {token.text}
          </code>
        );
      case 'bold':
        return <strong key={key}>{token.text}</strong>;
      case 'italic':
        return <em key={key}>{token.text}</em>;
      case 'text':
        return <span key={key}>{token.text}</span>;
    }
  });
}

export function MarkdownPreview({ content }: { content: string }) {
  const blocks = parseMarkdownBlocks(content);

  return (
    <div className="markdown-preview">
      {blocks.map((block, idx) => {
        const key = `md-block-${idx}`;
        if (block.kind === 'heading') {
          if (block.level === 1) {
            return (
              <h4 key={key} className="md-h1">
                {renderInlineTokens(block.tokens, key)}
              </h4>
            );
          }
          if (block.level === 2) {
            return (
              <h5 key={key} className="md-h2">
                {renderInlineTokens(block.tokens, key)}
              </h5>
            );
          }
          return (
            <h6 key={key} className="md-h3">
              {renderInlineTokens(block.tokens, key)}
            </h6>
          );
        }

        if (block.kind === 'list') {
          return (
            <ul key={key} className="md-list">
              {block.items.map((itemTokens, itemIdx) => (
                <li key={`${key}-item-${itemIdx}`}>
                  {renderInlineTokens(itemTokens, `${key}-item-${itemIdx}`)}
                </li>
              ))}
            </ul>
          );
        }

        return (
          <p key={key} className="md-paragraph">
            {renderInlineTokens(block.tokens, key)}
          </p>
        );
      })}
    </div>
  );
}
