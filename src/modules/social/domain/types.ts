export interface CursorPaginationParams {
  readonly cursorCreatedAt?: string;
  readonly cursorId?: string;
  readonly limit: number;
}

export interface CursorPaginatedResult<TItem> {
  readonly items: readonly TItem[];
  readonly nextCursor: {
    readonly createdAt: string;
    readonly id: string;
  } | null;
}

export interface LookPostSummary {
  readonly id: string;
  readonly authorId: string;
  readonly caption: string;
  readonly imageUrls: readonly string[];
  readonly tags: readonly string[];
  readonly reaction?: {total:number;liked:boolean};
  readonly commentsCount: number;
  readonly createdAt: string;
}
