export type OutboxState =
  | 'queued'
  | 'in_flight'
  | 'waiting_retry'
  | 'needs_reconcile'
  | 'needs_attention'
  | 'delivered'
  | 'discarding';

export type OutboxAssetStorage = 'outbox' | 'external';

export interface OutboxAssetRef {
  id: string;
  operationId: string;
  storage: OutboxAssetStorage;
  ref: string;
  name: string;
  createdAt: number;
}

type OutboxAssetInput =
  | { storage: 'outbox'; sourceUri: string; name: string }
  | { storage: 'external'; ref: string; name: string };

export interface OutboxRecord<TPayload = unknown> {
  id: string;
  accountId: string;
  kind: string;
  idempotencyKey: string;
  orderingKey: string;
  payloadVersion: number;
  payload: TPayload;
  state: OutboxState;
  attempts: number;
  nextAttemptAt: number | null;
  leaseOwner: string | null;
  leaseExpiresAt: number | null;
  lastError: string | null;
  result: unknown | null;
  createdAt: number;
  updatedAt: number;
  deliveredAt: number | null;
  assets: readonly OutboxAssetRef[];
}

export interface OutboxEnqueueInput {
  accountId: string;
  kind: string;
  idempotencyKey: string;
  orderingKey: string;
  payload: unknown;
  assets?: readonly OutboxAssetInput[];
}

export interface OutboxAttemptContext<TPayload = unknown> {
  readonly signal: AbortSignal;
  readonly now: number;
  checkpoint(patch: Partial<TPayload>): Promise<void>;
  resolveAsset(asset: OutboxAssetRef): Promise<string>;
}

export type OutboxOutcome =
  | { status: 'delivered'; result?: unknown }
  | { status: 'retry'; error: string; retryAfterMs?: number }
  | { status: 'needs_reconcile'; error?: string }
  | { status: 'needs_attention'; error: string };

export interface OutboxPlugin<TPayload = unknown> {
  readonly kind: string;
  readonly payloadVersion: number;
  validate(raw: unknown): TPayload;
  execute(
    ctx: OutboxAttemptContext<TPayload>,
    operation: OutboxRecord<TPayload>,
  ): Promise<OutboxOutcome>;
  reconcile?(
    ctx: OutboxAttemptContext<TPayload>,
    operation: OutboxRecord<TPayload>,
  ): Promise<OutboxOutcome>;
  onDelivered?(operation: OutboxRecord<TPayload>, result: unknown): Promise<void>;
  onDiscard?(operation: OutboxRecord<TPayload>): Promise<void>;
}

export interface OutboxStore {
  getByKey(accountId: string, idempotencyKey: string): OutboxRecord | null;
  get(id: string): OutboxRecord | null;
  listAccount(accountId: string): OutboxRecord[];
  listAll(): OutboxRecord[];
  insert(record: OutboxRecord): void;
  update(record: OutboxRecord): void;
  delete(id: string): void;
  deleteAssets(operationId: string): void;
  clearAccount(accountId: string): void;
}

export interface OutboxAssetStore {
  stage(
    accountId: string,
    operationId: string,
    asset: { sourceUri: string; name: string },
  ): Promise<{ ref: string; name: string }>;
  resolve(accountId: string, ref: string): Promise<string>;
  remove(accountId: string, ref: string): Promise<void>;
  gcOrphans?(accountId: string, liveRefs: ReadonlySet<string>): Promise<void>;
}

export interface OutboxClock {
  now(): number;
}

export interface OutboxIds {
  newId(): string;
}

export interface OutboxLogger {
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}

export interface OutboxContainer {
  register<TPayload>(plugin: OutboxPlugin<TPayload>): () => void;
  enqueue(input: OutboxEnqueueInput): Promise<OutboxRecord>;
  retry(operationId: string): Promise<void>;
  discard(operationId: string): Promise<void>;
  clearAccount(accountId: string): Promise<void>;
  resume(): Promise<void>;
  dispose(): void;
  subscribe(listener: () => void): () => void;
  snapshot(accountId: string): readonly OutboxRecord[];
}

export interface OutboxContainerOptions {
  store: OutboxStore;
  assets: OutboxAssetStore;
  clock?: OutboxClock;
  ids?: OutboxIds;
  logger?: OutboxLogger;
  runtimeId?: string;
  maxAttempts?: number;
  retryBaseMs?: number;
  retryMaxMs?: number;
  leaseMs?: number;
  deliveredTtlMs?: number;
}
