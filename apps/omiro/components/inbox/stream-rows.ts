import type { InboxStreamItemData } from './InboxStreamItem.types';
import { stripPreviewMarkdown } from './strip-preview-markdown';

export function getEnteringItemIds(
  items: InboxStreamItemData[],
  seenIds: ReadonlySet<string>,
): Set<string> {
  const entering = new Set<string>();
  for (const item of items) {
    if (seenIds.has(item.id)) {
      break;
    }
    entering.add(item.id);
  }
  return entering;
}

export function filterStreamItems(
  items: InboxStreamItemData[],
  query: string,
): InboxStreamItemData[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return items;
  }
  return items.filter((item) => {
    const text =
      `${item.title ?? ''} ${item.preview ? stripPreviewMarkdown(item.preview) : ''}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
