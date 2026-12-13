import type { CrossSystemReference } from '../../shared/types';
import type { RawJiraRemoteLink } from '../integrations/jira/jiraClient';

const JIRA_KEY_PATTERN = /\b([A-Z][A-Z0-9]+-\d+)\b/g;
const URL_PATTERN = /https?:\/\/[^\s<>"')\]]+/gi;
const NON_JIRA_KEY_PREFIXES = new Set([
  'UTF',
  'SHA',
  'AES',
  'ISO',
  'RFC',
  'HTTP',
  'TLS',
  'SSL',
  'CVE',
  'ERR',
]);

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function classifyUrlReference(
  rawUrl: string,
  source: 'description' | 'remote_link',
  title?: string
): CrossSystemReference | null {
  if (!isSafeHttpUrl(rawUrl)) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname;

  // Confluence Cloud / Server wiki URLs
  if (host.endsWith('.atlassian.net') && path.startsWith('/wiki/')) {
    const pageIdMatch = path.match(/\/pages\/(\d+)/);
    const identifier = pageIdMatch ? `confluence:${pageIdMatch[1]}` : `${parsed.origin}${path}`;
    return {
      kind: 'confluence_page',
      identifier,
      title: title || 'Confluence Page',
      url: rawUrl,
      source,
    };
  }

  // Bitbucket Cloud PR URLs: https://bitbucket.org/<workspace>/<repo>/pull-requests/<id>
  if (host === 'bitbucket.org') {
    const prMatch = path.match(/^\/([^/]+)\/([^/]+)\/pull-requests\/(\d+)/);
    if (prMatch) {
      const [, workspace, repo, prId] = prMatch;
      return {
        kind: 'bitbucket_pr',
        identifier: `${workspace}/${repo}#${prId}`,
        title: title || `Bitbucket PR #${prId} (${workspace}/${repo})`,
        url: rawUrl,
        source,
      };
    }

    const repoMatch = path.match(/^\/([^/]+)\/([^/]+)(?:\/|$)/);
    if (repoMatch) {
      const [, workspace, repo] = repoMatch;
      return {
        kind: 'bitbucket_repo',
        identifier: `${workspace}/${repo}`,
        title: title || `Bitbucket Repo (${workspace}/${repo})`,
        url: rawUrl,
        source,
      };
    }
  }

  if (source === 'remote_link') {
    return {
      kind: 'external_link',
      identifier: rawUrl,
      title: title || parsed.hostname,
      url: rawUrl,
      source,
    };
  }

  return null;
}

/**
 * Purely extracts and deduplicates cross-system references (Jira keys, Confluence pages,
 * Bitbucket PRs/repos, and remote links) from issue text and Jira remote links.
 */
export function extractCrossSystemReferences(params: {
  selfIssueKey: string;
  descriptionText: string | null;
  remoteLinks?: RawJiraRemoteLink[];
}): CrossSystemReference[] {
  const results: CrossSystemReference[] = [];
  const seen = new Set<string>();
  const normalizedSelfKey = params.selfIssueKey.trim().toUpperCase();

  const addRef = (ref: CrossSystemReference | null) => {
    if (!ref) {
      return;
    }
    const dedupeKey = `${ref.kind}:${ref.identifier}`;
    if (seen.has(dedupeKey)) {
      return;
    }
    seen.add(dedupeKey);
    results.push(ref);
  };

  // 1. Remote links (explicitly attached to the Jira issue)
  for (const link of params.remoteLinks ?? []) {
    const url = link.object?.url?.trim();
    if (!url) {
      continue;
    }
    const title = link.object?.title?.trim() || undefined;
    addRef(classifyUrlReference(url, 'remote_link', title));
  }

  // 2. URLs and Jira keys mentioned in normalized description text
  if (params.descriptionText) {
    const urls = params.descriptionText.match(URL_PATTERN) ?? [];
    for (const rawUrl of urls) {
      const cleanedUrl = rawUrl.replace(/[.,;:!?]+$/, '');
      if (cleanedUrl) {
        addRef(classifyUrlReference(cleanedUrl, 'description'));
      }
    }

    const keys = params.descriptionText.match(JIRA_KEY_PATTERN) ?? [];
    for (const rawKey of keys) {
      const upperKey = rawKey.toUpperCase();
      const prefix = upperKey.split('-')[0];
      if (upperKey === normalizedSelfKey || NON_JIRA_KEY_PREFIXES.has(prefix)) {
        continue;
      }
      addRef({
        kind: 'jira_issue',
        identifier: upperKey,
        source: 'description',
      });
    }
  }

  return results;
}
