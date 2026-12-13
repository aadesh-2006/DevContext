export { correlateChangesWithDocs, searchContextChunks, tokenizeText } from './contextQuery';
export { buildUnifiedContextIndex } from './indexBuilder';
export type {
  ChangeDocCorrelationResult,
  ChunkSearchResult,
  ContextChunk,
  ContextChunkSource,
  ContextEntity,
  ContextEntityKind,
  ContextLink,
  ContextLinkKind,
  CorrelationStatus,
  FailedConfluencePageRecord,
  FileDocCorrelation,
  SearchChunksOptions,
  UnifiedContextIndex,
  UnifiedContextIndexInput,
} from './types';
