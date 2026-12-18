import { useEffect } from 'react';

import type { InboxStreamItemData } from '~/components/inbox/InboxStreamItem.types';
import { stripPreviewMarkdown } from '~/components/inbox/strip-preview-markdown';
import OmiroSystem, { type SpotlightItem, type SpotlightItemKind } from '~/modules/omiro-system';

const indexed = new Map<string, string>();

const spotlightIdentifier = (kind: SpotlightItemKind, entityId: string) => `${kind}:${entityId}`;

export function getSpotlightUpdates(
  items: InboxStreamItemData[],
  known: ReadonlyMap<string, string>,
): SpotlightItem[] {
  return items.flatMap((item) => {
    const title = item.title?.trim();
    const preview = item.preview ? stripPreviewMarkdown(item.preview) : '';
    if (
      (!title && !preview) ||
      known.get(spotlightIdentifier(item.kind, item.entityId)) === item.updatedAt
    ) {
      return [];
    }
    return [
      {
        body: title ? preview : null,
        id: item.entityId,
        kind: item.kind,
        title: title || preview,
        updatedAt: item.updatedAt,
      },
    ];
  });
}

export function useSpotlightIndex(items: InboxStreamItemData[]) {
  useEffect(() => {
    const updates = getSpotlightUpdates(items, indexed);
    if (updates.length === 0) {
      return;
    }
    for (const update of updates) {
      indexed.set(spotlightIdentifier(update.kind, update.id), update.updatedAt ?? '');
    }
    OmiroSystem.indexSpotlightItems(updates).catch(() => {
      for (const update of updates) {
        indexed.delete(spotlightIdentifier(update.kind, update.id));
      }
    });
  }, [items]);
}

export function removeFromSpotlight(kind: SpotlightItemKind, entityId: string) {
  const identifier = spotlightIdentifier(kind, entityId);
  indexed.delete(identifier);
  void OmiroSystem.removeSpotlightItems([identifier]).catch(() => undefined);
}

export async function clearSpotlight() {
  indexed.clear();
  await OmiroSystem.clearSpotlight().catch(() => undefined);
}
