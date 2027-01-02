import type { CollectionSummary } from '@hominem/rpc/types';

import { promptForText } from '~/components/ui/prompts';
import { useCreateCollection } from '~/services/collections/use-collections';

/** Asks for a name and makes the collection. After a failure it asks again with the name kept. */
export function useNewCollection(onCreated: (collection: CollectionSummary) => void) {
  const { mutate } = useCreateCollection();
  return function ask(name?: string) {
    promptForText(
      'New collection',
      'Create',
      (next) =>
        mutate(
          { name: next, visibility: 'private' },
          { onError: () => ask(next), onSuccess: onCreated },
        ),
      name ? { message: 'Couldn’t create it. Try again', value: name } : {},
    );
  };
}
