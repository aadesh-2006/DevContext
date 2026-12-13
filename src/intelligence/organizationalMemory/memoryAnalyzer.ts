import type {
  DecisionCueMatch,
  MemoryCitationHit,
  OrganizationalMemoryResult,
  StalenessSignal,
} from '../../../shared/types';
import { buildUnifiedContextIndex, searchContextChunks } from '../../knowledge/contextIndex';
import type { QueryOrganizationalMemoryInput } from './types';

const DEFAULT_MEMORY_LIMIT = 8;
const MAX_SNIPPET_CHARS = 280;

const DECISION_CUE_PATTERNS: Array<{ term: string; regex: RegExp }> = [
  { term: 'decided', regex: /\bdecided\b/i },
  { term: 'decision', regex: /\bdecision\b/i },
  { term: 'because', regex: /\bbecause\b/i },
  { term: 'rationale', regex: /\brationale\b/i },
  { term: 'trade-off', regex: /\btrade-?offs?\b/i },
  { term: 'instead of', regex: /\binstead of\b/i },
  { term: 'chosen', regex: /\bchosen\b/i },
  { term: 'ADR', regex: /\badr\b/i },
];

function truncateText(text: string, maxChars: number = MAX_SNIPPET_CHARS): string {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= maxChars) {
    return collapsed;
  }
  return `${collapsed.slice(0, maxChars).trimEnd()}…`;
}

function detectDecisionCues(text: string): string[] {
  const matched: string[] = [];
  for (const cue of DECISION_CUE_PATTERNS) {
    if (cue.regex.test(text)) {
      matched.push(cue.term);
    }
  }
  return matched;
}

/**
 * Purely retrieves citation-backed organizational memory evidence from Jira issue,
 * Jira comment threads, and linked Confluence documentation, alongside deterministic
 * decision-cue indicators and configurable documentation-staleness signals.
 */
export function queryOrganizationalMemory(
  input: QueryOrganizationalMemoryInput
): OrganizationalMemoryResult {
  const { issue, confluencePages, question } = input;
  const trimmedQuestion = question.trim();
  const limit = input.limit ?? DEFAULT_MEMORY_LIMIT;
  const generatedAt = (input.now ? input.now() : new Date()).toISOString();

  const index = buildUnifiedContextIndex({
    issue,
    confluencePages,
  });

  const hits = searchContextChunks(index, trimmedQuestion, {
    limit,
    sources: ['jira_issue', 'jira_comment', 'confluence_page'],
  });

  const citations: MemoryCitationHit[] = hits.map((hit) => {
    const source = hit.chunk.source as MemoryCitationHit['source'];
    const meta = hit.entity?.metadata ?? {};
    const authorDisplayName =
      typeof meta.authorDisplayName === 'string' ? meta.authorDisplayName : undefined;
    const timestamp =
      typeof meta.createdAt === 'string'
        ? meta.createdAt
        : typeof meta.lastUpdatedAt === 'string'
          ? meta.lastUpdatedAt
          : undefined;

    return {
      chunkId: hit.chunk.id,
      entityId: hit.chunk.entityId,
      source,
      title: hit.chunk.title,
      snippet: truncateText(hit.chunk.text),
      authorDisplayName,
      timestamp,
      url: hit.entity?.url,
      score: hit.score,
      matchedTokens: hit.matchedTokens,
    };
  });

  // Extract deterministic decision cues from matched chunks (or all issue/comment/doc chunks)
  const decisionCues: DecisionCueMatch[] = [];
  for (const chunk of index.chunks) {
    if (
      chunk.source !== 'jira_issue' &&
      chunk.source !== 'jira_comment' &&
      chunk.source !== 'confluence_page'
    ) {
      continue;
    }
    const cueTerms = detectDecisionCues(chunk.text);
    if (cueTerms.length === 0) {
      continue;
    }
    const entity = index.entities[chunk.entityId];
    const timestamp =
      typeof entity?.metadata.createdAt === 'string'
        ? entity.metadata.createdAt
        : typeof entity?.metadata.lastUpdatedAt === 'string'
          ? entity.metadata.lastUpdatedAt
          : undefined;

    decisionCues.push({
      entityId: chunk.entityId,
      source: chunk.source,
      title: chunk.title,
      cueTerms,
      excerpt: truncateText(chunk.text, 220),
      timestamp,
    });
  }

  // Deterministic documentation-staleness heuristic (only when threshold is explicitly provided)
  const stalenessSignals: StalenessSignal[] = [];
  if (
    typeof input.stalenessThresholdDays === 'number' &&
    Number.isFinite(input.stalenessThresholdDays) &&
    input.stalenessThresholdDays > 0 &&
    issue.updatedAt
  ) {
    const issueUpdatedMs = Date.parse(issue.updatedAt);
    if (!Number.isNaN(issueUpdatedMs)) {
      for (const entry of confluencePages) {
        if (!entry.ok || !entry.page.lastUpdatedAt) {
          continue;
        }
        const pageUpdatedMs = Date.parse(entry.page.lastUpdatedAt);
        if (Number.isNaN(pageUpdatedMs) || issueUpdatedMs <= pageUpdatedMs) {
          continue;
        }
        const elapsedDays = Number(
          ((issueUpdatedMs - pageUpdatedMs) / (1000 * 60 * 60 * 24)).toFixed(1)
        );
        if (elapsedDays >= input.stalenessThresholdDays) {
          stalenessSignals.push({
            pageId: entry.page.id,
            pageTitle: entry.page.title,
            pageUpdatedAt: entry.page.lastUpdatedAt,
            issueUpdatedAt: issue.updatedAt,
            elapsedDays,
            thresholdDays: input.stalenessThresholdDays,
            url: entry.page.url,
            note: `Confluence page was last updated ${elapsedDays} days before the latest Jira issue update (heuristic staleness indicator, not proof of contradiction).`,
          });
        }
      }
    }
  }

  const unavailableCapabilities: string[] = [
    'Historical Bitbucket PR review discussions are unavailable (no Bitbucket provider connected).',
    'Results are deterministic extractive citations (no LLM synthesis).',
  ];
  if (issue.commentsCompleteness === 'INCOMPLETE') {
    unavailableCapabilities.push(
      'Jira comments exceeded 25 results; older discussion threads are omitted.'
    );
  } else if (issue.commentsCompleteness === 'UNAVAILABLE') {
    unavailableCapabilities.push(
      'Jira comment threads could not be retrieved; discussion rationale may be missing.'
    );
  }

  const hasRelevantEvidence = citations.length > 0;
  const message = hasRelevantEvidence
    ? `Found ${citations.length} matching evidence snippet${citations.length > 1 ? 's' : ''} across indexed Atlassian sources.`
    : `No relevant evidence found for "${trimmedQuestion}" in the available Jira issue, comments, or linked Confluence docs.`;

  return {
    issueKey: issue.key,
    question: trimmedQuestion,
    generatedAt,
    hasRelevantEvidence,
    message,
    citations,
    decisionCues,
    stalenessSignals,
    evidenceCompleteness: {
      comments: issue.commentsCompleteness,
      changelog: issue.changelogCompleteness,
      confluenceDocsAccessible: confluencePages.filter((p) => p.ok).length,
      confluenceDocsFailed: index.failedConfluencePages.length,
    },
    unavailableCapabilities,
  };
}
