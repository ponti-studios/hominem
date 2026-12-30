import { db } from '@hominem/db/core';
import { NotFoundError, ValidationError } from '@hominem/db/errors';
import { FileRepository } from '@hominem/db/files';
import {
  ContainerRepository,
  PossessionImageRepository,
  PossessionRepository,
  VesselConfigRepository,
  type ContainerRecord,
  type PossessionImageRecord,
  type Json,
  type PossessionEvent,
  type PossessionEventKind,
  type PossessionRecord,
  type PossessionSummary,
} from '@hominem/db/possessions';
import { runInTransaction } from '@hominem/db/transaction';
import { chatFileCleanupQueue } from '@hominem/queues';
import { logger } from '@hominem/telemetry';

import type {
  ContainerCreateInput,
  ContainerSearchInput,
  ContainerUpdateInput,
  PossessionCreateInput,
  PossessionListQuery,
  PossessionSearchInput,
  PossessionUpdateInput,
} from '../schemas/possessions.schema';
import { signFileUrl } from './file-urls';
import { buildVesselLookup, normalizeVesselToken, type VesselLookup } from './vessel-config';

// The single implementation behind the possessions routes. Writes that validate a reference
// (container ownership, nesting cycles) run in a transaction so a rejection leaves nothing behind.

// Every possession write records one history event in the same transaction, so the audit log
// can never drift from the rows. Hard deletes cascade their events away, so DELETE emits nothing.
const toJson = (value: unknown): Json => JSON.parse(JSON.stringify(value ?? null));

const definedFields = (input: Record<string, unknown>): Record<string, Json> => {
  const fields: Record<string, Json> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) fields[key] = toJson(value);
  }
  return fields;
};

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const changedFields = (
  before: PossessionRecord,
  after: PossessionRecord,
  keys: string[],
): Record<string, Json> => {
  const beforeMap = new Map(Object.entries(before));
  const afterMap = new Map(Object.entries(after));
  const diff: Record<string, Json> = {};
  for (const key of keys) {
    const pair = { before: toJson(beforeMap.get(key)), after: toJson(afterMap.get(key)) };
    if (!sameJson(pair.before, pair.after)) diff[key] = pair;
  }
  return diff;
};

const classifyUpdate = (
  before: PossessionRecord,
  after: PossessionRecord,
  input: PossessionUpdateInput,
): PossessionEventKind => {
  if (!before.isArchived && after.isArchived) return 'archived';
  if (input.status !== undefined && before.status !== after.status) return 'status_changed';
  if (input.containerId !== undefined && before.containerId !== after.containerId) return 'moved';
  return 'updated';
};

const POSSESSIONS_PAGE_DEFAULT = 100;

/** One page, newest first. Ask for the next with `offset`; a short page is the last one. */
export async function listPossessions(
  userId: string,
  query: PossessionListQuery,
): Promise<PossessionRecord[]> {
  return PossessionRepository.list(db, {
    userId,
    ...(query.status.length ? { statuses: query.status } : {}),
    ...(query.archived ? { archived: query.archived === 'true' } : {}),
    ...(query.containerId ? { containerId: query.containerId } : {}),
    limit: query.limit ?? POSSESSIONS_PAGE_DEFAULT,
    ...(query.offset ? { offset: query.offset } : {}),
  });
}

export const createPossession = (
  userId: string,
  input: PossessionCreateInput,
): Promise<PossessionRecord> =>
  runInTransaction(async (trx) => {
    const saved = await PossessionRepository.create(trx, userId, input);
    await PossessionRepository.recordEvent(trx, userId, saved.id, 'created', {
      after: definedFields(input),
    });
    return saved;
  });

export const updatePossession = (
  userId: string,
  id: string,
  input: PossessionUpdateInput,
): Promise<PossessionRecord> =>
  runInTransaction(async (trx) => {
    const before =
      (await PossessionRepository.get(trx, userId, id, { forUpdate: true })) ??
      (() => {
        throw new NotFoundError('Possession');
      })();
    const after = await PossessionRepository.update(trx, userId, id, input);
    const diff = changedFields(before, after, Object.keys(input));
    await PossessionRepository.recordEvent(
      trx,
      userId,
      id,
      classifyUpdate(before, after, input),
      diff,
    );
    return after;
  });

// A photo's file goes away with its last link. This runs after commit, because deleted bytes can't
// be rolled back. The rows are already gone, so a failed enqueue is logged (with the ids, so the
// objects can be swept) instead of failing a request that already worked.
const queueStoredFileDeletion = async (userId: string, fileIds: string[]): Promise<void> => {
  await Promise.all(
    fileIds.map(async (fileId) => {
      try {
        await chatFileCleanupQueue.add(
          'delete-possession-file',
          { userId, fileIds: [fileId] },
          {
            attempts: 5,
            backoff: { type: 'exponential', delay: 1_000 },
            removeOnComplete: true,
            removeOnFail: false,
          },
        );
      } catch (error) {
        logger.error('possession_file_cleanup_enqueue_failed', {
          operation: 'possessions.file_cleanup',
          fileId,
          error,
        });
      }
    }),
  );
};

export async function removePossession(userId: string, id: string): Promise<void> {
  const orphaned = await runInTransaction(async (trx) => {
    await requirePossession(trx, userId, id);
    const fileIds = await PossessionImageRepository.listFileIds(trx, userId, id);
    await PossessionRepository.remove(trx, userId, id);
    return FileRepository.deleteUnreferenced(trx, userId, fileIds);
  });
  await queueStoredFileDeletion(userId, orphaned);
}

export const listContainers = (userId: string): Promise<ContainerRecord[]> =>
  ContainerRepository.list(db, userId);

export const createContainer = (
  userId: string,
  input: ContainerCreateInput,
): Promise<ContainerRecord> =>
  runInTransaction((trx) => ContainerRepository.create(trx, userId, input));

export const updateContainer = (
  userId: string,
  id: string,
  input: ContainerUpdateInput,
): Promise<ContainerRecord> =>
  runInTransaction((trx) => ContainerRepository.update(trx, userId, id, input));

export const removeContainer = (userId: string, id: string): Promise<void> =>
  ContainerRepository.remove(db, userId, id);

// MCP-facing variants. A missing row is an expected outcome for a tool, so these return null/false
// instead of throwing; the REST routes keep using the throwing functions above.
// `missing` is the exact message of the target row's NotFoundError, so a missing *reference*
// (e.g. "Container not found" while updating a possession) still surfaces as a real error.
const orNull = async <T>(missing: string, run: () => Promise<T>): Promise<T | null> => {
  try {
    return await run();
  } catch (error) {
    if (error instanceof NotFoundError && error.message === missing) return null;
    throw error;
  }
};

export const searchPossessions = (
  userId: string,
  input: PossessionSearchInput,
): Promise<PossessionRecord[]> =>
  PossessionRepository.list(db, {
    userId,
    ...(input.status?.length ? { statuses: input.status } : {}),
    ...(input.archived !== undefined ? { archived: input.archived } : {}),
    ...(input.containerId ? { containerId: input.containerId } : {}),
    ...(input.category ? { category: input.category } : {}),
    ...(input.query ? { query: input.query } : {}),
    limit: input.limit,
    offset: input.offset,
  });

export const getPossession = (userId: string, id: string): Promise<PossessionRecord | null> =>
  PossessionRepository.get(db, userId, id);

export const summarizePossessions = (userId: string): Promise<PossessionSummary> =>
  PossessionRepository.summarize(db, userId);

export const movePossessions = (
  userId: string,
  ids: string[],
  containerId: string | null,
): Promise<{ moved: string[]; missing: string[] }> =>
  runInTransaction(async (trx) => {
    const unique = [...new Set(ids)];
    const before = new Map(
      (await PossessionRepository.listByIds(trx, userId, unique, { forUpdate: true })).map((p) => [
        p.id,
        p,
      ]),
    );
    const moved = await PossessionRepository.move(trx, userId, unique, containerId);
    let movedIndex = 0;
    while (movedIndex < moved.length) {
      const id = moved[movedIndex]!;
      movedIndex += 1;
      const was = before.get(id)?.containerId ?? null;
      if (was !== containerId) {
        await PossessionRepository.recordEvent(trx, userId, id, 'moved', {
          before: { containerId: was },
          after: { containerId },
        });
      }
    }
    const movedSet = new Set(moved);
    return { moved, missing: unique.filter((id) => !movedSet.has(id)) };
  });

export const getPossessionHistory = (
  userId: string,
  id: string,
  limit: number,
): Promise<PossessionEvent[]> => PossessionRepository.history(db, userId, id, limit);

interface VesselWeightRow {
  vessel: string;
  contentsKg: number;
  tareKg: number;
  totalKg: number;
  limitKg: number | null;
  notes: string | null;
  group: string | null;
  overLimit: boolean;
  unknownVessel: boolean;
}

export interface VesselWeightReport {
  vessels: VesselWeightRow[];
  groups: Array<{
    group: string;
    contentsKg: number;
    tareKg: number;
    totalKg: number;
    limitKg: number;
    overLimit: boolean;
  }>;
  unassigned: { count: number; weightKg: number };
  markers: { count: number; weightKg: number };
  truncated: boolean;
}

const roundKg = (value: number) => Math.round(value * 1000) / 1000;

interface VesselGraph {
  containers: ContainerRecord[];
  lookup: VesselLookup;
  byName: Map<string, ContainerRecord>;
  outermostName: (containerId: string) => string | null;
}

async function loadVesselGraph(userId: string): Promise<VesselGraph> {
  const containers = await ContainerRepository.list(db, userId);
  const byId = new Map(containers.map((c) => [c.id, c]));
  const lookup = buildVesselLookup(containers);
  const outermostName = (containerId: string): string | null => {
    let current = byId.get(containerId);
    if (!current) return null;
    const seen = new Set<string>();
    while (
      current.parentContainerId &&
      byId.get(current.parentContainerId) &&
      !seen.has(current.id)
    ) {
      seen.add(current.id);
      current = byId.get(current.parentContainerId)!;
    }
    return current.name;
  };
  return { containers, lookup, byName: lookup.byName, outermostName };
}

// The weights-tab replacement (plan §6.5): every live item's weight rolls up to exactly one
// vessel. moveAction wins when set (the sheet's Q column); otherwise the item follows its
// innermost container up to the outermost ancestor. A token matching no container is still
// summed under its own row but flagged unknownVessel — the vacuum_shirts_tees ghost class —
// so a typo can never silently vanish from the totals.
export async function vesselWeightReport(userId: string): Promise<VesselWeightReport> {
  const [graph, items, config] = await Promise.all([
    loadVesselGraph(userId),
    PossessionRepository.weighables(db, userId),
    VesselConfigRepository.get(db, userId),
  ]);
  const { containers, lookup, outermostName } = graph;
  const markers = new Set(config.markerTokens.map(normalizeVesselToken));

  // Every live item rolls up to exactly one vessel: its moveAction token (the sheet's Q
  // column) resolved through the vessel membership, else its outermost container. Tokens
  // that are travel/disposal markers are counted separately, never as vessels. A token
  // resolving to no vessel is still summed under its own flagged row — a typo can never
  // silently vanish from the totals.
  const rows = new Map<
    string,
    { vessel: ContainerRecord | null; display: string; contentsKg: number }
  >();
  let unassignedCount = 0;
  let unassignedKg = 0;
  let markerCount = 0;
  let markerKg = 0;
  for (const item of items) {
    const token =
      item.moveAction?.trim() || (item.containerId ? outermostName(item.containerId) : null);
    if (!token) {
      unassignedCount += 1;
      unassignedKg += item.weightKg ?? 0;
      continue;
    }
    if (markers.has(token.toLowerCase())) {
      markerCount += 1;
      markerKg += item.weightKg ?? 0;
      continue;
    }
    const vessel = lookup.resolve(token);
    const key = vessel ? `id:${vessel.id}` : `token:${token.toLowerCase()}`;
    const row = rows.get(key) ?? { vessel, display: token, contentsKg: 0 };
    row.contentsKg += item.weightKg ?? 0;
    rows.set(key, row);
  }

  const vessels: VesselWeightRow[] = [];
  for (const row of rows.values()) {
    const vessel = row.vessel;
    const tareKg = vessel?.tareKg ?? 0;
    const contentsKg = roundKg(row.contentsKg);
    const totalKg = roundKg(contentsKg + tareKg);
    vessels.push({
      vessel: vessel?.name ?? row.display,
      contentsKg,
      tareKg,
      totalKg,
      limitKg: vessel?.limitKg ?? null,
      notes: vessel?.description ?? null,
      group: vessel?.vesselGroup ?? null,
      overLimit: vessel?.limitKg != null && totalKg > vessel.limitKg,
      unknownVessel: !vessel,
    });
  }
  // Declared packing vessels with nothing in them yet still count their tare.
  const keyed = new Set(vessels.map((v) => v.vessel.trim().toLowerCase()));
  for (const container of containers) {
    const declared = (container.vesselTokens?.length ?? 0) > 0 || container.vesselGroup != null;
    if (!declared || keyed.has(container.name.trim().toLowerCase())) continue;
    const tareKg = container.tareKg ?? 0;
    vessels.push({
      vessel: container.name,
      contentsKg: 0,
      tareKg,
      totalKg: roundKg(tareKg),
      limitKg: container.limitKg,
      notes: container.description,
      group: container.vesselGroup,
      overLimit: container.limitKg != null && tareKg > container.limitKg,
      unknownVessel: false,
    });
  }
  vessels.sort((a, b) => a.vessel.localeCompare(b.vessel));

  // Guardrail, not pagination: a registry this size never reaches 500 vessels, but the MCP
  // response must stay bounded however strange the tokens get. Group totals always cover the
  // full list; only the per-vessel rows truncate, and truncated says so.
  const truncated = vessels.length > 500;
  const shown = truncated ? vessels.slice(0, 500) : vessels;

  // Group allowances are shared airline limits, not the sum of member limits (the tab shows
  // cabin 12 across three bags and checked 46 across two).
  const groupTotals = new Map<string, { contentsKg: number; tareKg: number }>();
  for (const vessel of vessels) {
    if (!vessel.group) continue;
    const total = groupTotals.get(vessel.group) ?? { contentsKg: 0, tareKg: 0 };
    total.contentsKg += vessel.contentsKg;
    total.tareKg += vessel.tareKg;
    groupTotals.set(vessel.group, total);
  }
  const groups = [...groupTotals]
    .map(([group, total]) => {
      const contentsKg = roundKg(total.contentsKg);
      const tareKg = roundKg(total.tareKg);
      const totalKg = roundKg(contentsKg + tareKg);
      const limitKg = config.groupAllowances[group] ?? 0;
      return {
        group,
        contentsKg,
        tareKg,
        totalKg,
        limitKg,
        overLimit: limitKg > 0 && totalKg > limitKg,
      };
    })
    .sort((a, b) => a.group.localeCompare(b.group));

  return {
    vessels: shown,
    groups,
    unassigned: { count: unassignedCount, weightKg: roundKg(unassignedKg) },
    markers: { count: markerCount, weightKg: roundKg(markerKg) },
    truncated,
  };
}

export const updatePossessionOrNull = (userId: string, id: string, input: PossessionUpdateInput) =>
  orNull('Possession not found', () => updatePossession(userId, id, input));

export type UpsertInput = PossessionCreateInput & { externalId: string };
export interface UpsertResult {
  id: string;
  created: boolean;
}

// The migration primitive: create-or-update keyed on externalId, so re-running an import
// updates rows in place instead of duplicating them. A no-change re-run emits no event, so
// the idempotency check (re-import creates nothing new) leaves history untouched too.
export async function upsertPossession(userId: string, input: UpsertInput): Promise<UpsertResult> {
  return runInTransaction((trx) =>
    PossessionRepository.getByExternalId(trx, userId, input.externalId, {
      forUpdate: true,
    }).then(async (firstRead) => {
      const { record: saved, created } = await PossessionRepository.upsertByExternalId(
        trx,
        userId,
        input,
      );
      if (created) {
        await PossessionRepository.recordEvent(trx, userId, saved.id, 'created', {
          after: definedFields(input),
        });
        return { id: saved.id, created: true };
      }
      // A lost creation race lands here with a stale null read; re-read so the diff — and the
      // event kind — describe the row that actually won.
      const before =
        firstRead ??
        (await PossessionRepository.getByExternalId(trx, userId, input.externalId, {
          forUpdate: true,
        }));
      const diff = before ? changedFields(before, saved, Object.keys(input)) : {};
      if (before && Object.keys(diff).length > 0) {
        await PossessionRepository.recordEvent(
          trx,
          userId,
          saved.id,
          classifyUpdate(before, saved, input),
          diff,
        );
      }
      return { id: saved.id, created: false };
    }),
  );
}

export interface BulkUpsertItemResult {
  externalId: string;
  id: string | null;
  created: boolean;
  error: string | null;
}

// Up to 100 items per call. Not atomic: each item succeeds or fails on its own and the
// per-item results say which. A failed item never blocks the rest.
export async function bulkUpsertPossessions(
  userId: string,
  items: UpsertInput[],
): Promise<BulkUpsertItemResult[]> {
  return Promise.all(
    items.map(async (input): Promise<BulkUpsertItemResult> => {
      try {
        const { id, created } = await upsertPossession(userId, input);
        return { externalId: input.externalId, id, created, error: null };
      } catch (error) {
        return {
          externalId: input.externalId,
          id: null,
          created: false,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }),
  );
}

export type ContainerUpsertInput = ContainerCreateInput & { externalId: string };

export async function upsertContainer(
  userId: string,
  input: ContainerUpsertInput,
): Promise<UpsertResult> {
  return runInTransaction(async (trx) => {
    const { record: saved, created } = await ContainerRepository.upsertByExternalId(
      trx,
      userId,
      input,
    );
    return { id: saved.id, created };
  });
}

export const removePossessionIfExists = async (userId: string, id: string): Promise<boolean> =>
  (await orNull('Possession not found', () => removePossession(userId, id).then(() => true))) ??
  false;

export const searchContainers = (
  userId: string,
  input: ContainerSearchInput,
): Promise<ContainerRecord[]> =>
  ContainerRepository.list(db, userId, {
    limit: input.limit,
    offset: input.offset,
    ...(input.query ? { query: input.query } : {}),
    ...(input.parentContainerId ? { parentContainerId: input.parentContainerId } : {}),
  });

export const getContainerImpact = (userId: string, id: string) =>
  ContainerRepository.impact(db, userId, id);

export const getContainer = (userId: string, id: string): Promise<ContainerRecord | null> =>
  ContainerRepository.get(db, userId, id);

// A container with its direct child containers and the possessions sitting in it.
export async function getContainerContents(userId: string, id: string, limit: number) {
  const container = await ContainerRepository.get(db, userId, id);
  if (!container) return null;
  const [children, possessions, impact] = await Promise.all([
    ContainerRepository.list(db, userId, { parentContainerId: id, limit }),
    PossessionRepository.list(db, { userId, containerId: id, limit }),
    ContainerRepository.impact(db, userId, id),
  ]);
  return {
    container,
    children,
    possessions,
    totalChildren: impact?.childContainers ?? children.length,
    totalPossessions: impact?.possessions ?? possessions.length,
  };
}

export const updateContainerOrNull = (userId: string, id: string, input: ContainerUpdateInput) =>
  orNull('Container not found', () => updateContainer(userId, id, input));

export const removeContainerIfExists = async (userId: string, id: string): Promise<boolean> =>
  (await orNull('Container not found', () => removeContainer(userId, id).then(() => true))) ??
  false;

const VALIDATION_SEVERITIES = ['error', 'warning'] as const;
type ValidationSeverity = (typeof VALIDATION_SEVERITIES)[number];

export interface PossessionFinding {
  code: string;
  severity: ValidationSeverity;
  possessionId: string | null;
  externalId: string | null;
  message: string;
}

const RETIRED_STATUSES = new Set(['disposed', 'donated', 'sold', 'retired']);
const KNOWN_VESSEL_GROUPS = new Set(['cabin', 'checked']);

// The manual sheet-audit replacement (plan §6.6): every finding names the row and the rule.
// Orphan container refs (the CON-036 class) cannot occur here — the database foreign key
// rejects them — so that check lives in the import report (Phase 2) instead.
// Paginated: findings are deterministic (sorted by row), and total says how many exist, so an
// audit larger than one page is continued with offset, never truncated.
export async function validatePossessions(
  userId: string,
  input: { limit?: number; offset?: number } = {},
): Promise<{ findings: PossessionFinding[]; total: number }> {
  const [graph, items, config] = await Promise.all([
    loadVesselGraph(userId),
    PossessionRepository.auditables(db, userId),
    VesselConfigRepository.get(db, userId),
  ]);
  const markers = new Set(config.markerTokens.map(normalizeVesselToken));
  const findings: PossessionFinding[] = [];
  const at = (possessionId: string, externalId: string | null) => ({
    possessionId,
    externalId,
  });
  for (const item of items) {
    const token = item.moveAction?.trim() || null;
    if (!item.isArchived && !item.containerId && !token) {
      findings.push({
        code: 'unplaced_item',
        severity: 'warning',
        ...at(item.id, item.externalId),
        message: 'Live item sits in no container and names no vessel',
      });
    }
    if (!item.isArchived && item.weightKg == null) {
      findings.push({
        code: 'missing_weight',
        severity: 'warning',
        ...at(item.id, item.externalId),
        message: 'Live item has no weight, so vessel totals undercount it',
      });
    }
    if (
      !item.isArchived &&
      token &&
      !markers.has(token.toLowerCase()) &&
      !graph.lookup.resolve(token)
    ) {
      findings.push({
        code: 'unknown_vessel',
        severity: 'warning',
        ...at(item.id, item.externalId),
        message: `moveAction "${token}" matches no container — a typo would silently mis-sum`,
      });
    }
    if (item.status && RETIRED_STATUSES.has(item.status) && !item.isArchived) {
      findings.push({
        code: 'disposed_not_archived',
        severity: 'error',
        ...at(item.id, item.externalId),
        message: `Status is ${item.status} but the item is not archived`,
      });
    }
    if (item.isArchived && item.containerId) {
      findings.push({
        code: 'archived_in_container',
        severity: 'warning',
        ...at(item.id, item.externalId),
        message: 'Archived item still sits in a container',
      });
    }
    if (item.priceCents === 0) {
      findings.push({
        code: 'zero_price',
        severity: 'warning',
        ...at(item.id, item.externalId),
        message: 'Price is zero — correct for gifts, suspicious otherwise',
      });
    }
    if (item.priceCents != null && item.currencyCode == null) {
      findings.push({
        code: 'missing_currency',
        severity: 'warning',
        ...at(item.id, item.externalId),
        message: 'Price has no currency, so value rollups skip it',
      });
    }
  }
  for (const container of graph.containers) {
    if (container.vesselGroup && !KNOWN_VESSEL_GROUPS.has(container.vesselGroup)) {
      findings.push({
        code: 'unknown_vessel_group',
        severity: 'warning',
        possessionId: null,
        externalId: container.externalId,
        message: `Container "${container.name}" has vesselGroup "${container.vesselGroup}" (expected cabin or checked)`,
      });
    }
  }
  findings.sort((a, b) =>
    (a.possessionId ?? a.externalId ?? '').localeCompare(b.possessionId ?? b.externalId ?? ''),
  );
  const limit = input.limit ?? 500;
  const offset = input.offset ?? 0;
  return { findings: findings.slice(offset, offset + limit), total: findings.length };
}

// ---- Photos --------------------------------------------------------------------------------
// A photo is a ready image file (uploaded through /api/files/uploads) linked to a possession.
// Clients get a short-lived signed URL, never the stored one.

export interface PossessionImageDto {
  id: string;
  possessionId: string;
  fileId: string;
  displayOrder: number;
  altText: string | null;
  originalFilename: string | null;
  url: string;
  createdAt: string;
}

const toImageDto = async (image: PossessionImageRecord): Promise<PossessionImageDto> => ({
  id: image.id,
  possessionId: image.possessionId,
  fileId: image.fileId,
  displayOrder: image.displayOrder,
  altText: image.altText,
  originalFilename: image.originalFilename,
  url: await signFileUrl(image.fileUrl, {
    mimetype: image.mimetype,
    ...(image.originalFilename ? { originalName: image.originalFilename } : {}),
  }),
  createdAt: image.createdAt,
});

const requirePossession = async (
  trx: Parameters<Parameters<typeof runInTransaction>[0]>[0],
  userId: string,
  id: string,
) => {
  const possession = await PossessionRepository.get(trx, userId, id, { forUpdate: true });
  if (!possession) throw new NotFoundError('Possession');
};

export async function listPossessionImages(
  userId: string,
  possessionId: string,
): Promise<PossessionImageDto[]> {
  if (!(await PossessionRepository.get(db, userId, possessionId))) {
    throw new NotFoundError('Possession');
  }
  const images = await PossessionImageRepository.listByPossessionIds(db, userId, [possessionId]);
  return Promise.all(images.map(toImageDto));
}

// Photos for many possessions at once, keyed by possession id (the list endpoint embeds these).
export async function imagesByPossession(
  userId: string,
  possessionIds: string[],
): Promise<Record<string, PossessionImageDto[]>> {
  const images = await PossessionImageRepository.listByPossessionIds(db, userId, possessionIds);
  const dtos = await Promise.all(images.map(toImageDto));
  const grouped: Record<string, PossessionImageDto[]> = {};
  for (const dto of dtos) (grouped[dto.possessionId] ??= []).push(dto);
  return grouped;
}

export const attachPossessionImage = (
  userId: string,
  possessionId: string,
  input: { fileId: string; altText?: string | undefined },
): Promise<PossessionImageDto> =>
  runInTransaction(async (trx) => {
    await requirePossession(trx, userId, possessionId);
    const file = await FileRepository.getOwnedOrThrow(trx, input.fileId, userId);
    if (file.type !== 'image') throw new ValidationError('File is not an image');
    const { image, created } = await PossessionImageRepository.attach(trx, {
      userId,
      possessionId,
      fileId: input.fileId,
      altText: input.altText ?? null,
    });
    if (created) {
      await PossessionRepository.recordEvent(trx, userId, possessionId, 'updated', {
        images: { added: image.fileId },
      });
    }
    return toImageDto(image);
  });

export async function removePossessionImage(
  userId: string,
  possessionId: string,
  imageId: string,
): Promise<void> {
  const orphaned = await runInTransaction(async (trx) => {
    await requirePossession(trx, userId, possessionId);
    const { fileId } = await PossessionImageRepository.remove(trx, userId, possessionId, imageId);
    await PossessionRepository.recordEvent(trx, userId, possessionId, 'updated', {
      images: { removed: fileId },
    });
    return FileRepository.deleteUnreferenced(trx, userId, fileId ? [fileId] : []);
  });
  await queueStoredFileDeletion(userId, orphaned);
}

export const reorderPossessionImages = (
  userId: string,
  possessionId: string,
  imageIds: string[],
): Promise<void> =>
  runInTransaction(async (trx) => {
    await requirePossession(trx, userId, possessionId);
    await PossessionImageRepository.reorder(trx, userId, possessionId, imageIds);
    await PossessionRepository.recordEvent(trx, userId, possessionId, 'updated', {
      images: { reordered: imageIds },
    });
  });
