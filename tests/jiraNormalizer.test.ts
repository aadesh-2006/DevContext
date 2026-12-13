import { describe, expect, it } from 'vitest';
import { extractAdfText, normalizeJiraIssue } from '../src/normalization/jiraNormalizer';
import type { RawJiraIssue } from '../src/integrations/jira/jiraClient';

describe('extractAdfText', () => {
  it('returns null for null, undefined, or empty ADF documents', () => {
    expect(extractAdfText(null)).toBeNull();
    expect(extractAdfText(undefined)).toBeNull();
    expect(extractAdfText({ type: 'doc', version: 1, content: [] })).toBeNull();
  });

  it('extracts headings, paragraphs, lists, mentions, inlineCards, and codeBlocks', () => {
    const adf = {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: 'Overview' }],
        },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Assigned to ' },
            { type: 'mention', attrs: { id: '123', text: '@Aadesh' } },
            { type: 'text', text: ' — see ' },
            { type: 'inlineCard', attrs: { url: 'https://example.atlassian.net/wiki/1' } },
          ],
        },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'First item' }] }],
            },
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Second item' }] }],
            },
          ],
        },
        {
          type: 'codeBlock',
          content: [{ type: 'text', text: 'const x = 1;' }],
        },
      ],
    };

    expect(extractAdfText(adf)).toBe(
      [
        'Overview',
        'Assigned to @Aadesh — see https://example.atlassian.net/wiki/1',
        '- First item',
        '- Second item',
        'const x = 1;',
      ].join('\n')
    );
  });

  it('prefixes every line of a multiline codeBlock inside a blockquote', () => {
    const adf = {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'blockquote',
          content: [
            {
              type: 'codeBlock',
              content: [{ type: 'text', text: 'line 1\nline 2\nline 3' }],
            },
          ],
        },
      ],
    };

    expect(extractAdfText(adf)).toBe('> line 1\n> line 2\n> line 3');
  });
});

describe('normalizeJiraIssue', () => {
  it('normalizes a complete raw Jira REST v3 issue into canonical format', () => {
    const raw: RawJiraIssue = {
      id: '10042',
      key: 'DEV-42',
      fields: {
        summary: 'Implement Jira issue context panel',
        description: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Display normalized Jira metadata.' }],
            },
          ],
        },
        status: {
          name: 'In Progress',
          statusCategory: { name: 'In Progress' },
        },
        issuetype: { name: 'Story' },
        priority: { name: 'High' },
        assignee: { accountId: 'acc-1', displayName: 'Aadesh Gund' },
        reporter: { accountId: 'acc-2', displayName: 'Alex Lead' },
        project: { id: '10000', key: 'DEV', name: 'DevContext' },
        parent: {
          id: '10010',
          key: 'DEV-10',
          fields: {
            summary: 'Phase 2: Context Integration',
            status: { name: 'In Progress' },
          },
        },
      },
    };

    expect(normalizeJiraIssue(raw)).toEqual({
      id: '10042',
      key: 'DEV-42',
      summary: 'Implement Jira issue context panel',
      description: 'Display normalized Jira metadata.',
      status: { name: 'In Progress', category: 'In Progress' },
      issueType: { name: 'Story' },
      priority: { name: 'High' },
      assignee: { accountId: 'acc-1', displayName: 'Aadesh Gund' },
      reporter: { accountId: 'acc-2', displayName: 'Alex Lead' },
      project: { id: '10000', key: 'DEV', name: 'DevContext' },
      parent: {
        id: '10010',
        key: 'DEV-10',
        summary: 'Phase 2: Context Integration',
        status: 'In Progress',
      },
      subtasks: [],
      issueLinks: [],
      references: [],
      createdAt: null,
      updatedAt: null,
      statusTransitions: [],
      changelogCompleteness: 'UNAVAILABLE',
      comments: [],
      commentsCompleteness: 'UNAVAILABLE',
    });
  });

  it('normalizes subtasks, inward/outward issue links, and remote references', () => {
    const raw: RawJiraIssue = {
      id: '10050',
      key: 'DEV-50',
      fields: {
        summary: 'Release auth refactor',
        status: { name: 'In Progress' },
        issuetype: { name: 'Story' },
        subtasks: [
          {
            id: '10051',
            key: 'DEV-51',
            fields: { summary: 'Add unit tests', status: { name: 'Done' } },
          },
        ],
        issuelinks: [
          {
            id: 'link-1',
            type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
            outwardIssue: {
              id: '10060',
              key: 'DEV-60',
              fields: { summary: 'Deploy v2', status: { name: 'To Do' } },
            },
          },
          {
            id: 'link-2',
            type: { name: 'Relates', inward: 'relates to', outward: 'relates to' },
            inwardIssue: {
              id: '10061',
              key: 'OPS-5',
              fields: { summary: 'Security review' },
            },
          },
        ],
      },
    };

    const normalized = normalizeJiraIssue(raw);
    expect(normalized.subtasks).toEqual([
      { id: '10051', key: 'DEV-51', summary: 'Add unit tests', status: 'Done' },
    ]);
    expect(normalized.issueLinks).toEqual([
      {
        id: 'link-1',
        type: 'Blocks',
        direction: 'outward',
        relationshipLabel: 'blocks',
        linkedIssue: { id: '10060', key: 'DEV-60', summary: 'Deploy v2', status: 'To Do' },
      },
      {
        id: 'link-2',
        type: 'Relates',
        direction: 'inward',
        relationshipLabel: 'relates to',
        linkedIssue: { id: '10061', key: 'OPS-5', summary: 'Security review', status: undefined },
      },
    ]);
  });

  it('ignores null or malformed subtask and issue link entries without crashing', () => {
    const raw = {
      id: '10070',
      key: 'DEV-70',
      fields: {
        summary: 'Defensive link normalization',
        status: { name: 'To Do' },
        issuetype: { name: 'Task' },
        subtasks: [null, {}, { id: '10071' }, { key: 'DEV-71' }],
        issuelinks: [
          null,
          {},
          { id: 'bad-1', outwardIssue: { id: '10072' } },
          {
            id: 'ok-1',
            outwardIssue: { key: 'DEV-72' },
          },
        ],
      },
    } as unknown as RawJiraIssue;

    const normalized = normalizeJiraIssue(raw);
    expect(normalized.subtasks).toEqual([
      { id: '', key: 'DEV-71', summary: '', status: undefined },
    ]);
    expect(normalized.issueLinks).toEqual([
      {
        id: 'ok-1',
        type: 'Relates',
        direction: 'outward',
        relationshipLabel: 'relates to',
        linkedIssue: { id: '', key: 'DEV-72', summary: '', status: undefined },
      },
    ]);
  });

  it('handles missing optional fields cleanly', () => {
    const raw: RawJiraIssue = {
      id: '10043',
      key: 'DEV-43',
      fields: {
        summary: 'Minimal task',
        description: null,
        status: { name: 'To Do' },
        issuetype: { name: 'Task' },
        priority: null,
        assignee: null,
        reporter: null,
        project: null,
        parent: null,
      },
    };

    expect(normalizeJiraIssue(raw)).toEqual({
      id: '10043',
      key: 'DEV-43',
      summary: 'Minimal task',
      description: null,
      status: { name: 'To Do', category: undefined },
      issueType: { name: 'Task' },
      priority: null,
      assignee: null,
      reporter: null,
      project: null,
      parent: null,
      subtasks: [],
      issueLinks: [],
      references: [],
      createdAt: null,
      updatedAt: null,
      statusTransitions: [],
      changelogCompleteness: 'UNAVAILABLE',
      comments: [],
      commentsCompleteness: 'UNAVAILABLE',
    });
  });
});
