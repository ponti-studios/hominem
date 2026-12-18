import type {
  OutboxAssetRef,
  OutboxAttemptContext,
  OutboxContainer,
  OutboxContainerOptions,
  OutboxEnqueueInput,
  OutboxLogger,
  OutboxOutcome,
  OutboxPlugin,
  OutboxRecord,
} from './types';

interface CoreAttemptContext {
  readonly signal: AbortSignal;
  readonly now: number;
  checkpoint(patch: unknown): Promise<void>;
  resolveAsset(asset: OutboxAssetRef): Promise<string>;
}

interface RegisteredPlugin {
  readonly kind: string;
  readonly payloadVersion: number;
  validate(raw: unknown): unknown;
  execute(ctx: CoreAttemptContext, operation: OutboxRecord): Promise<OutboxOutcome>;
  reconcile?(ctx: CoreAttemptContext, operation: OutboxRecord): Promise<OutboxOutcome>;
  onDelivered?(operation: OutboxRecord, result: unknown): Promise<void>;
  onDiscard?(operation: OutboxRecord): Promise<void>;
}

interface ActiveAttempt {
  operationId: string;
  accountId: string;
  controller: AbortController;
  promise: Promise<void>;
}

const NOOP_LOGGER: OutboxLogger = {
  warn: () => undefined,
  error: () => undefined,
};

function defaultId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `outbox-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function mergePayload(payload: unknown, patch: unknown): unknown {
  return isRecord(payload) && isRecord(patch) ? { ...payload, ...patch } : patch;
}

function adaptPlugin<TPayload>(plugin: OutboxPlugin<TPayload>): RegisteredPlugin {
  const toContext = (ctx: CoreAttemptContext): OutboxAttemptContext<TPayload> => ({
    signal: ctx.signal,
    now: ctx.now,
    checkpoint: (patch) => ctx.checkpoint(patch),
    resolveAsset: ctx.resolveAsset,
  });
  const toRecord = (operation: OutboxRecord): OutboxRecord<TPayload> => ({
    ...operation,
    payload: plugin.validate(operation.payload),
  });
  const adapted: RegisteredPlugin = {
    kind: plugin.kind,
    payloadVersion: plugin.payloadVersion,
    validate: (raw) => plugin.validate(raw),
    execute: (ctx, operation) => plugin.execute(toContext(ctx), toRecord(operation)),
  };
  if (plugin.reconcile) {
    adapted.reconcile = (ctx, operation) =>
      plugin.reconcile?.(toContext(ctx), toRecord(operation)) ??
      Promise.resolve({ status: 'needs_attention', error: 'Missing reconcile handler.' });
  }
  if (plugin.onDelivered) {
    adapted.onDelivered = (operation, result) =>
      plugin.onDelivered?.(toRecord(operation), result) ?? Promise.resolve();
  }
  if (plugin.onDiscard) {
    adapted.onDiscard = (operation) => plugin.onDiscard?.(toRecord(operation)) ?? Promise.resolve();
  }
  return adapted;
}

export function createOutboxContainer(options: OutboxContainerOptions): OutboxContainer {
  const {
    store,
    assets,
    clock = { now: () => Date.now() },
    ids = { newId: defaultId },
    logger = NOOP_LOGGER,
  } = options;
  const runtimeId = options.runtimeId ?? ids.newId();
  const maxAttempts = options.maxAttempts ?? 5;
  const retryBaseMs = options.retryBaseMs ?? 1_000;
  const retryMaxMs = options.retryMaxMs ?? 30_000;
  const leaseMs = options.leaseMs ?? 60_000;
  const deliveredTtlMs = options.deliveredTtlMs ?? 7 * 24 * 60 * 60_000;

  const plugins = new Map<string, RegisteredPlugin>();
  const listeners = new Set<() => void>();
  const snapshots = new Map<string, readonly OutboxRecord[]>();
  let active: ActiveAttempt | null = null;
  let drainPromise: Promise<void> | null = null;
  let wakeRequested = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;
  let booted = false;

  const clearTimer = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const notify = (accountIds?: Iterable<string>) => {
    if (accountIds) {
      for (const accountId of accountIds) {
        snapshots.delete(accountId);
      }
    } else {
      snapshots.clear();
    }
    for (const listener of listeners) {
      listener();
    }
  };

  const backoff = (attempts: number) =>
    Math.min(retryBaseMs * 2 ** Math.max(0, attempts - 1), retryMaxMs);

  const updateRecord = (record: OutboxRecord) => {
    store.update(record);
    notify([record.accountId]);
  };

  const removeManagedAssets = async (record: OutboxRecord): Promise<void> => {
    const managed = record.assets.filter((asset) => asset.storage === 'outbox');
    await Promise.all(managed.map((asset) => assets.remove(record.accountId, asset.ref)));
  };

  const cleanupDiscard = async (record: OutboxRecord): Promise<void> => {
    const plugin = plugins.get(record.kind);
    if (plugin?.onDiscard) {
      try {
        await plugin.onDiscard(record);
      } catch (error) {
        logger.warn('outbox plugin discard cleanup failed', {
          operationId: record.id,
          error: errorMessage(error),
        });
      }
    }
    try {
      await removeManagedAssets(record);
    } catch (error) {
      logger.warn('outbox discard asset cleanup failed', {
        operationId: record.id,
        error: errorMessage(error),
      });
    }
    store.delete(record.id);
    notify([record.accountId]);
  };

  const processDiscard = async (record: OutboxRecord): Promise<void> => {
    await cleanupDiscard(record);
  };

  const completeDelivery = async (
    plugin: RegisteredPlugin,
    record: OutboxRecord,
    result: unknown,
  ): Promise<void> => {
    const now = clock.now();
    try {
      if (plugin.onDelivered) {
        await plugin.onDelivered(record, result);
      }
      await removeManagedAssets(record);
      store.deleteAssets(record.id);
      updateRecord({
        ...record,
        state: 'delivered',
        result: result ?? null,
        nextAttemptAt: null,
        leaseOwner: null,
        leaseExpiresAt: null,
        lastError: null,
        updatedAt: now,
        deliveredAt: now,
        assets: [],
      });
    } catch (error) {
      const message = `Delivery cleanup failed: ${errorMessage(error)}`;
      updateRecord({
        ...record,
        state: 'needs_reconcile',
        nextAttemptAt: now + backoff(record.attempts),
        leaseOwner: null,
        leaseExpiresAt: null,
        lastError: message,
        updatedAt: now,
      });
    }
  };

  const handleOutcome = async (
    plugin: RegisteredPlugin,
    record: OutboxRecord,
    outcome: OutboxOutcome,
  ): Promise<void> => {
    const now = clock.now();
    switch (outcome.status) {
      case 'delivered':
        await completeDelivery(plugin, record, outcome.result);
        return;
      case 'retry': {
        if (record.attempts >= maxAttempts) {
          updateRecord({
            ...record,
            state: 'needs_attention',
            nextAttemptAt: null,
            leaseOwner: null,
            leaseExpiresAt: null,
            lastError: outcome.error,
            updatedAt: now,
          });
          return;
        }
        updateRecord({
          ...record,
          state: 'waiting_retry',
          nextAttemptAt: now + (outcome.retryAfterMs ?? backoff(record.attempts)),
          leaseOwner: null,
          leaseExpiresAt: null,
          lastError: outcome.error,
          updatedAt: now,
        });
        return;
      }
      case 'needs_reconcile': {
        if (!plugin.reconcile || record.attempts >= maxAttempts) {
          updateRecord({
            ...record,
            state: 'needs_attention',
            nextAttemptAt: null,
            leaseOwner: null,
            leaseExpiresAt: null,
            lastError: outcome.error ?? 'Outbox delivery needs attention.',
            updatedAt: now,
          });
          return;
        }
        updateRecord({
          ...record,
          state: 'needs_reconcile',
          nextAttemptAt: now + backoff(record.attempts),
          leaseOwner: null,
          leaseExpiresAt: null,
          lastError: outcome.error ?? null,
          updatedAt: now,
        });
        return;
      }
      case 'needs_attention':
        updateRecord({
          ...record,
          state: 'needs_attention',
          nextAttemptAt: null,
          leaseOwner: null,
          leaseExpiresAt: null,
          lastError: outcome.error,
          updatedAt: now,
        });
    }
  };

  const processAttempt = async (record: OutboxRecord): Promise<void> => {
    const plugin = plugins.get(record.kind);
    if (!plugin) {
      updateRecord({
        ...record,
        state: 'needs_attention',
        nextAttemptAt: null,
        lastError: `No outbox plug-in registered for "${record.kind}".`,
        updatedAt: clock.now(),
      });
      return;
    }

    const now = clock.now();
    const controller = new AbortController();
    const claimed: OutboxRecord = {
      ...record,
      state: 'in_flight',
      attempts: record.attempts + 1,
      leaseOwner: runtimeId,
      leaseExpiresAt: now + leaseMs,
      updatedAt: now,
    };
    updateRecord(claimed);

    const ctx: CoreAttemptContext = {
      signal: controller.signal,
      now: clock.now(),
      checkpoint: async (patch) => {
        const current = store.get(record.id);
        if (
          !current ||
          current.state !== 'in_flight' ||
          current.leaseOwner !== runtimeId ||
          disposed
        ) {
          throw new Error('Outbox operation is no longer owned by this worker.');
        }
        updateRecord({
          ...current,
          payload: mergePayload(current.payload, patch),
          updatedAt: clock.now(),
        });
      },
      resolveAsset: async (asset) =>
        asset.storage === 'outbox' ? assets.resolve(record.accountId, asset.ref) : asset.ref,
    };

    let attemptPromise: Promise<void> | null = null;
    const run = (async () => {
      let outcome: OutboxOutcome;
      try {
        if (record.state === 'needs_reconcile') {
          outcome = plugin.reconcile
            ? await plugin.reconcile(ctx, claimed)
            : {
                status: 'needs_attention',
                error: `No reconcile handler for "${record.kind}".`,
              };
        } else {
          outcome = await plugin.execute(ctx, claimed);
        }
      } catch (error) {
        outcome = { status: 'needs_attention', error: errorMessage(error) };
      }
      const current = store.get(record.id);
      if (
        !current ||
        current.state !== 'in_flight' ||
        current.leaseOwner !== runtimeId ||
        disposed
      ) {
        return;
      }
      await handleOutcome(plugin, current, outcome);
    })();

    active = {
      operationId: record.id,
      accountId: record.accountId,
      controller,
      promise: run.finally(() => {
        if (active?.operationId === record.id) {
          active = null;
        }
      }),
    };
    attemptPromise = active.promise;
    await attemptPromise;
  };

  const nextEligible = (now: number): OutboxRecord | null => {
    const records = store.listAll();
    const discarding = records.find(
      (record) =>
        record.state === 'discarding' && (record.nextAttemptAt ?? record.createdAt) <= now,
    );
    if (discarding) {
      return discarding;
    }

    const lanes = new Set<string>();
    for (const record of records) {
      if (record.state === 'delivered') {
        continue;
      }
      const lane = `${record.accountId}\u0000${record.orderingKey}`;
      if (lanes.has(lane)) {
        continue;
      }
      lanes.add(lane);
      if (
        (record.state === 'queued' ||
          record.state === 'waiting_retry' ||
          record.state === 'needs_reconcile') &&
        (record.nextAttemptAt ?? record.createdAt) <= now
      ) {
        return record;
      }
    }
    return null;
  };

  const drainDue = async (): Promise<void> => {
    if (disposed) {
      return;
    }
    const record = nextEligible(clock.now());
    if (!record) {
      return;
    }
    if (record.state === 'discarding') {
      await processDiscard(record);
    } else {
      await processAttempt(record);
    }
    return drainDue();
  };

  const recoverOnBoot = () => {
    const now = clock.now();
    const accounts = new Set<string>();
    for (const record of store.listAll()) {
      if (record.state === 'in_flight') {
        const stale =
          record.leaseOwner !== runtimeId ||
          record.leaseExpiresAt === null ||
          record.leaseExpiresAt <= now;
        if (stale) {
          store.update({
            ...record,
            state: 'needs_reconcile',
            nextAttemptAt: now,
            leaseOwner: null,
            leaseExpiresAt: null,
            lastError: record.lastError ?? 'Delivery was interrupted.',
            updatedAt: now,
          });
          accounts.add(record.accountId);
        }
      } else if (
        record.state === 'delivered' &&
        record.deliveredAt !== null &&
        record.deliveredAt <= now - deliveredTtlMs
      ) {
        store.delete(record.id);
        accounts.add(record.accountId);
      }
    }
    if (accounts.size > 0) {
      notify(accounts);
    }
  };

  const scheduleNext = () => {
    clearTimer();
    let earliest: number | null = null;
    const now = clock.now();
    for (const record of store.listAll()) {
      if (
        record.state !== 'queued' &&
        record.state !== 'waiting_retry' &&
        record.state !== 'needs_reconcile' &&
        record.state !== 'discarding'
      ) {
        continue;
      }
      const due = record.nextAttemptAt ?? record.createdAt;
      if (due <= now) {
        continue;
      }
      if (earliest === null || due < earliest) {
        earliest = due;
      }
    }
    if (earliest === null) {
      return;
    }
    timer = setTimeout(
      () => {
        timer = null;
        void resume();
      },
      Math.max(0, earliest - clock.now()),
    );
  };

  const drainLoop = async (): Promise<void> => {
    wakeRequested = false;
    await drainDue();
    if (wakeRequested && !disposed) {
      return drainLoop();
    }
  };

  const resume = (): Promise<void> => {
    if (disposed) {
      return Promise.resolve();
    }
    if (!booted) {
      booted = true;
      recoverOnBoot();
    }
    clearTimer();
    if (drainPromise) {
      wakeRequested = true;
      return drainPromise;
    }
    const run = drainLoop().finally(() => {
      drainPromise = null;
      if (!disposed) {
        if (wakeRequested) {
          void resume();
        } else {
          scheduleNext();
        }
      }
    });
    drainPromise = run;
    return run;
  };

  const discard = async (operationId: string): Promise<void> => {
    const record = store.get(operationId);
    if (!record || record.state === 'delivered' || record.state === 'discarding') {
      return;
    }
    const now = clock.now();
    store.update({
      ...record,
      state: 'discarding',
      nextAttemptAt: now,
      leaseOwner: null,
      leaseExpiresAt: null,
      updatedAt: now,
    });
    notify([record.accountId]);
    const currentActive = active;
    if (currentActive?.operationId === operationId) {
      currentActive.controller.abort();
      await currentActive.promise.catch(() => undefined);
    }
    await resume();
  };

  const clearAccount = async (accountId: string): Promise<void> => {
    const currentActive = active;
    if (currentActive?.accountId === accountId) {
      currentActive.controller.abort();
      await currentActive.promise.catch(() => undefined);
    }
    const records = store.listAccount(accountId);
    await Promise.all(
      records.map(async (record) => {
        if (record.state !== 'delivered') {
          const plugin = plugins.get(record.kind);
          if (plugin?.onDiscard) {
            await plugin.onDiscard(record).catch((error: unknown) => {
              logger.warn('outbox account cleanup failed', {
                operationId: record.id,
                error: errorMessage(error),
              });
            });
          }
          await removeManagedAssets(record).catch((error: unknown) => {
            logger.warn('outbox account asset cleanup failed', {
              operationId: record.id,
              error: errorMessage(error),
            });
          });
        }
      }),
    );
    store.clearAccount(accountId);
    notify([accountId]);
  };

  const clearSnapshotsFor = (accountIds?: Iterable<string>) => notify(accountIds);

  return {
    register<TPayload>(plugin: OutboxPlugin<TPayload>) {
      if (plugins.has(plugin.kind)) {
        throw new Error(`Outbox plug-in "${plugin.kind}" is already registered.`);
      }
      const adapted = adaptPlugin(plugin);
      plugins.set(plugin.kind, adapted);
      return () => {
        if (plugins.get(plugin.kind) === adapted) {
          plugins.delete(plugin.kind);
        }
      };
    },
    async enqueue(input: OutboxEnqueueInput) {
      const plugin = plugins.get(input.kind);
      if (!plugin) {
        throw new Error(`No outbox plug-in registered for "${input.kind}".`);
      }
      const payload = plugin.validate(input.payload);
      const existing = store.getByKey(input.accountId, input.idempotencyKey);
      if (existing) {
        return existing;
      }

      const operationId = ids.newId();
      const now = clock.now();
      const staged: { ref: string }[] = [];
      try {
        const assetInputs = input.assets ?? [];
        const assetRefs: OutboxAssetRef[] = await Promise.all(
          assetInputs.map(async (assetInput) => {
            if (assetInput.storage === 'external') {
              return {
                id: ids.newId(),
                operationId,
                storage: 'external' as const,
                ref: assetInput.ref,
                name: assetInput.name,
                createdAt: now,
              };
            }
            const result = await assets.stage(input.accountId, operationId, {
              sourceUri: assetInput.sourceUri,
              name: assetInput.name,
            });
            staged.push({ ref: result.ref });
            return {
              id: ids.newId(),
              operationId,
              storage: 'outbox' as const,
              ref: result.ref,
              name: result.name,
              createdAt: now,
            };
          }),
        );

        const record: OutboxRecord = {
          id: operationId,
          accountId: input.accountId,
          kind: input.kind,
          idempotencyKey: input.idempotencyKey,
          orderingKey: input.orderingKey,
          payloadVersion: plugin.payloadVersion,
          payload,
          state: 'queued',
          attempts: 0,
          nextAttemptAt: now,
          leaseOwner: null,
          leaseExpiresAt: null,
          lastError: null,
          result: null,
          createdAt: now,
          updatedAt: now,
          deliveredAt: null,
          assets: assetRefs,
        };
        try {
          store.insert(record);
        } catch (error) {
          const raced = store.getByKey(input.accountId, input.idempotencyKey);
          if (raced) {
            await Promise.all(
              staged.map((asset) =>
                assets.remove(input.accountId, asset.ref).catch(() => undefined),
              ),
            );
            return raced;
          }
          throw error;
        }
        clearSnapshotsFor([input.accountId]);
        void resume();
        return record;
      } catch (error) {
        await Promise.all(
          staged.map((asset) => assets.remove(input.accountId, asset.ref).catch(() => undefined)),
        );
        throw error;
      }
    },
    async retry(operationId: string) {
      const record = store.get(operationId);
      if (
        !record ||
        record.state === 'delivered' ||
        record.state === 'discarding' ||
        record.state === 'in_flight'
      ) {
        return;
      }
      const now = clock.now();
      updateRecord({
        ...record,
        state: 'queued',
        attempts: 0,
        nextAttemptAt: now,
        leaseOwner: null,
        leaseExpiresAt: null,
        lastError: null,
        result: null,
        updatedAt: now,
      });
      void resume();
    },
    discard,
    clearAccount,
    resume,
    dispose() {
      disposed = true;
      clearTimer();
      active?.controller.abort();
      listeners.clear();
      snapshots.clear();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot(accountId: string) {
      const cached = snapshots.get(accountId);
      if (cached) {
        return cached;
      }
      const records = store.listAccount(accountId);
      snapshots.set(accountId, records);
      return records;
    },
  };
}
