import { describe, expect, it } from 'vitest';
import { extractCrossSystemReferences } from '../src/normalization/referenceExtractor';

describe('extractCrossSystemReferences', () => {
  it('extracts Confluence, Bitbucket PR/repo, and other Jira keys while excluding self key', () => {
    const refs = extractCrossSystemReferences({
      selfIssueKey: 'DEV-42',
      descriptionText: [
        'Relates to DEV-42 and depends on AUTH-12 and CORE-7.',
        'Spec: https://acme.atlassian.net/wiki/spaces/ENG/pages/987654/Auth+Design',
        'PR: https://bitbucket.org/acme-org/backend-api/pull-requests/314',
        'Repo: https://bitbucket.org/acme-org/shared-ui',
      ].join('\n'),
      remoteLinks: [
        {
          id: 1,
          object: {
            url: 'https://acme.atlassian.net/wiki/spaces/ENG/pages/987654/Auth+Design',
            title: 'Auth Architecture Spec',
          },
        },
        {
          id: 2,
          object: {
            url: 'https://status.acme.example/incident/99',
            title: 'Incident Dashboard',
          },
        },
      ],
    });

    expect(refs).toEqual([
      {
        kind: 'confluence_page',
        identifier: 'confluence:987654',
        title: 'Auth Architecture Spec',
        url: 'https://acme.atlassian.net/wiki/spaces/ENG/pages/987654/Auth+Design',
        source: 'remote_link',
      },
      {
        kind: 'external_link',
        identifier: 'https://status.acme.example/incident/99',
        title: 'Incident Dashboard',
        url: 'https://status.acme.example/incident/99',
        source: 'remote_link',
      },
      {
        kind: 'bitbucket_pr',
        identifier: 'acme-org/backend-api#314',
        title: 'Bitbucket PR #314 (acme-org/backend-api)',
        url: 'https://bitbucket.org/acme-org/backend-api/pull-requests/314',
        source: 'description',
      },
      {
        kind: 'bitbucket_repo',
        identifier: 'acme-org/shared-ui',
        title: 'Bitbucket Repo (acme-org/shared-ui)',
        url: 'https://bitbucket.org/acme-org/shared-ui',
        source: 'description',
      },
      {
        kind: 'jira_issue',
        identifier: 'AUTH-12',
        source: 'description',
      },
      {
        kind: 'jira_issue',
        identifier: 'CORE-7',
        source: 'description',
      },
    ]);
  });

  it('ignores non-http(s) URLs in remote links', () => {
    const refs = extractCrossSystemReferences({
      selfIssueKey: 'DEV-1',
      descriptionText: null,
      remoteLinks: [
        {
          id: 1,
          object: {
            url: 'javascript:alert(1)',
            title: 'Unsafe',
          },
        },
      ],
    });

    expect(refs).toEqual([]);
  });

  it('strips trailing sentence punctuation from prose URLs and preserves query/fragment', () => {
    const refs = extractCrossSystemReferences({
      selfIssueKey: 'DEV-1',
      descriptionText: [
        'Check https://bitbucket.org/acme/repo.',
        'Also see https://acme.atlassian.net/wiki/spaces/ENG/overview?mode=edit#section!',
      ].join(' '),
    });

    expect(refs).toEqual([
      {
        kind: 'bitbucket_repo',
        identifier: 'acme/repo',
        title: 'Bitbucket Repo (acme/repo)',
        url: 'https://bitbucket.org/acme/repo',
        source: 'description',
      },
      {
        kind: 'confluence_page',
        identifier: 'https://acme.atlassian.net/wiki/spaces/ENG/overview',
        title: 'Confluence Page',
        url: 'https://acme.atlassian.net/wiki/spaces/ENG/overview?mode=edit#section',
        source: 'description',
      },
    ]);
  });

  it('ignores common technical tokens while preserving legitimate Jira issue keys', () => {
    const refs = extractCrossSystemReferences({
      selfIssueKey: 'DEV-1',
      descriptionText:
        'Uses UTF-8, SHA-256, AES-256, ISO-8601, RFC-9110, HTTP-2, TLS-1, SSL-3, CVE-2026, ERR-404; blocks AUTH-99 and CORE-12.',
    });

    expect(refs).toEqual([
      {
        kind: 'jira_issue',
        identifier: 'AUTH-99',
        source: 'description',
      },
      {
        kind: 'jira_issue',
        identifier: 'CORE-12',
        source: 'description',
      },
    ]);
  });
});
