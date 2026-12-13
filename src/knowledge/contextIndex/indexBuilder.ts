import type {
  ContextChunk,
  ContextEntity,
  ContextLink,
  ContextLinkKind,
  FailedConfluencePageRecord,
  UnifiedContextIndex,
  UnifiedContextIndexInput,
} from './types';

function makeJiraEntityId(issueKey: string): string {
  return `jira:${issueKey.trim().toUpperCase()}`;
}

function makeConfluenceEntityId(pageIdOrIdentifier: string): string {
  const trimmed = pageIdOrIdentifier.trim();
  return trimmed.startsWith('confluence:') ? trimmed : `confluence:${trimmed}`;
}

function makeCodeFileEntityId(filePath: string): string {
  return `code_file:${filePath}`;
}

/**
 * Purely assembles a canonical, deduplicated UnifiedContextIndex from Jira issue context,
 * Confluence pages, CodeDependencyGraph, and ChangeSetImpactResult.
 * Never fabricates entities or relationships absent from the input data.
 */
export function buildUnifiedContextIndex(
  input: UnifiedContextIndexInput
): UnifiedContextIndex {
  const entities: Record<string, ContextEntity> = {};
  const linkMap = new Map<string, ContextLink>();
  const chunkMap = new Map<string, ContextChunk>();
  const failedConfluencePages: FailedConfluencePageRecord[] = [];

  const upsertEntity = (entity: ContextEntity) => {
    const existing = entities[entity.id];
    if (!existing) {
      entities[entity.id] = entity;
      return;
    }
    entities[entity.id] = {
      ...existing,
      title: entity.title || existing.title,
      url: entity.url ?? existing.url,
      metadata: { ...existing.metadata, ...entity.metadata },
    };
  };

  const addLink = (fromId: string, toId: string, kind: ContextLinkKind, label?: string) => {
    const id = label ? `${fromId}->${kind}:${label}->${toId}` : `${fromId}->${kind}->${toId}`;
    if (!linkMap.has(id)) {
      linkMap.set(id, { id, fromId, toId, kind, label });
    }
  };

  const addChunk = (chunk: ContextChunk) => {
    if (!chunk.text.trim()) {
      return;
    }
    if (!chunkMap.has(chunk.id)) {
      chunkMap.set(chunk.id, chunk);
    }
  };

  const primaryIssueEntityId = input.issue?.key ? makeJiraEntityId(input.issue.key) : null;

  if (input.issue && primaryIssueEntityId) {
    const { issue } = input;
    upsertEntity({
      id: primaryIssueEntityId,
      kind: 'jira_issue',
      title: issue.summary ? `${issue.key}: ${issue.summary}` : issue.key,
      metadata: {
        key: issue.key,
        status: issue.status.name,
        issueType: issue.issueType.name,
        priority: issue.priority?.name ?? null,
        projectKey: issue.project?.key ?? null,
      },
    });

    const jiraText = [issue.summary, issue.description ?? ''].filter(Boolean).join('\n');
    addChunk({
      id: `chunk:${primaryIssueEntityId}`,
      entityId: primaryIssueEntityId,
      source: 'jira_issue',
      title: `${issue.key}: ${issue.summary}`,
      text: jiraText,
    });

    if (issue.parent?.key) {
      const parentId = makeJiraEntityId(issue.parent.key);
      upsertEntity({
        id: parentId,
        kind: 'jira_issue',
        title: issue.parent.summary
          ? `${issue.parent.key}: ${issue.parent.summary}`
          : issue.parent.key,
        metadata: {
          key: issue.parent.key,
          status: issue.parent.status ?? null,
        },
      });
      addLink(parentId, primaryIssueEntityId, 'parent_of');
    }

    for (const sub of issue.subtasks) {
      if (!sub.key) {
        continue;
      }
      const subId = makeJiraEntityId(sub.key);
      upsertEntity({
        id: subId,
        kind: 'jira_issue',
        title: sub.summary ? `${sub.key}: ${sub.summary}` : sub.key,
        metadata: {
          key: sub.key,
          status: sub.status ?? null,
        },
      });
      addLink(subId, primaryIssueEntityId, 'subtask_of');
    }

    for (const link of issue.issueLinks) {
      if (!link.linkedIssue.key) {
        continue;
      }
      const linkedId = makeJiraEntityId(link.linkedIssue.key);
      upsertEntity({
        id: linkedId,
        kind: 'jira_issue',
        title: link.linkedIssue.summary
          ? `${link.linkedIssue.key}: ${link.linkedIssue.summary}`
          : link.linkedIssue.key,
        metadata: {
          key: link.linkedIssue.key,
          status: link.linkedIssue.status ?? null,
        },
      });
      addLink(primaryIssueEntityId, linkedId, 'issue_link', link.relationshipLabel);
    }

    for (const ref of issue.references) {
      if (!ref.identifier) {
        continue;
      }
      if (ref.kind === 'jira_issue') {
        const refId = makeJiraEntityId(ref.identifier);
        upsertEntity({
          id: refId,
          kind: 'jira_issue',
          title: ref.title || ref.identifier,
          url: ref.url,
          metadata: { key: ref.identifier, source: ref.source },
        });
        addLink(primaryIssueEntityId, refId, 'references');
      } else if (ref.kind === 'confluence_page') {
        const confId = makeConfluenceEntityId(ref.identifier);
        upsertEntity({
          id: confId,
          kind: 'confluence_page',
          title: ref.title || ref.identifier,
          url: ref.url,
          metadata: { source: ref.source },
        });
        addLink(primaryIssueEntityId, confId, 'documented_by');
      } else {
        const entityId = `${ref.kind}:${ref.identifier}`;
        upsertEntity({
          id: entityId,
          kind: ref.kind,
          title: ref.title || ref.identifier,
          url: ref.url,
          metadata: { identifier: ref.identifier, source: ref.source },
        });
        addLink(primaryIssueEntityId, entityId, 'references');
      }
    }

    for (const comment of issue.comments) {
      if (!comment.id || !comment.bodyText.trim()) {
        continue;
      }
      const commentEntityId = `jira_comment:${issue.key.trim().toUpperCase()}:${comment.id}`;
      const commentTitle = comment.authorDisplayName
        ? `${issue.key} comment by ${comment.authorDisplayName}`
        : `${issue.key} comment #${comment.id}`;

      upsertEntity({
        id: commentEntityId,
        kind: 'jira_comment',
        title: commentTitle,
        url: comment.url,
        metadata: {
          issueKey: issue.key,
          commentId: comment.id,
          authorDisplayName: comment.authorDisplayName,
          createdAt: comment.createdAt,
          updatedAt: comment.updatedAt,
        },
      });
      addLink(commentEntityId, primaryIssueEntityId, 'comment_on');
      addChunk({
        id: `chunk:${commentEntityId}`,
        entityId: commentEntityId,
        source: 'jira_comment',
        title: commentTitle,
        text: comment.bodyText,
      });
    }
  }

  for (const entry of input.confluencePages ?? []) {
    if (!entry.ok) {
      failedConfluencePages.push({
        pageId: entry.pageId,
        code: entry.error.code,
        message: entry.error.message,
        url: entry.url,
      });
      continue;
    }

    const { page } = entry;
    const confId = makeConfluenceEntityId(page.id);
    upsertEntity({
      id: confId,
      kind: 'confluence_page',
      title: page.title,
      url: page.url,
      metadata: {
        pageId: page.id,
        spaceId: page.spaceId,
        status: page.status,
        versionNumber: page.versionNumber,
        lastUpdatedAt: page.lastUpdatedAt,
      },
    });

    if (primaryIssueEntityId) {
      addLink(primaryIssueEntityId, confId, 'documented_by');
    }

    const confText = [page.title, page.excerpt ?? ''].filter(Boolean).join('\n');
    addChunk({
      id: `chunk:${confId}`,
      entityId: confId,
      source: 'confluence_page',
      title: page.title,
      text: confText,
    });
  }

  if (input.graph) {
    for (const node of Object.values(input.graph.nodes)) {
      const fileId = makeCodeFileEntityId(node.path);
      upsertEntity({
        id: fileId,
        kind: 'code_file',
        title: node.path,
        metadata: {
          path: node.path,
          language: node.language,
          supported: node.supported,
        },
      });
      addChunk({
        id: `chunk:${fileId}`,
        entityId: fileId,
        source: 'code_file',
        title: node.path,
        text: node.path,
      });
    }

    for (const edge of input.graph.edges) {
      addLink(makeCodeFileEntityId(edge.from), makeCodeFileEntityId(edge.to), 'depends_on');
    }
  }

  const changedFiles = input.impactResult ? [...input.impactResult.changedFiles] : [];
  const affectedFiles = input.impactResult ? [...input.impactResult.affectedFiles] : [];
  const missingSet = new Set(input.impactResult?.missingFiles ?? []);

  if (input.impactResult) {
    for (const filePath of changedFiles) {
      if (missingSet.has(filePath)) {
        continue;
      }
      const fileId = makeCodeFileEntityId(filePath);
      upsertEntity({
        id: fileId,
        kind: 'code_file',
        title: filePath,
        metadata: { path: filePath, role: 'changed' },
      });
      if (primaryIssueEntityId) {
        addLink(primaryIssueEntityId, fileId, 'modifies_file');
      }
    }

    for (const filePath of affectedFiles) {
      const fileId = makeCodeFileEntityId(filePath);
      upsertEntity({
        id: fileId,
        kind: 'code_file',
        title: filePath,
        metadata: { path: filePath, role: 'affected' },
      });
      if (primaryIssueEntityId) {
        addLink(primaryIssueEntityId, fileId, 'impacts_file');
      }
    }
  }

  const snapshotComplete =
    (input.snapshotComplete ?? true) && (input.impactResult?.snapshotComplete ?? true);
  const truncationReasons = Array.from(
    new Set([...(input.truncationReasons ?? []), ...(input.impactResult?.truncationReasons ?? [])])
  ).sort();

  const links = Array.from(linkMap.values()).sort((a, b) => a.id.localeCompare(b.id));
  const chunks = Array.from(chunkMap.values()).sort((a, b) => a.id.localeCompare(b.id));

  return {
    entities,
    links,
    chunks,
    failedConfluencePages,
    changedFiles,
    affectedFiles,
    snapshotComplete,
    truncationReasons,
  };
}
