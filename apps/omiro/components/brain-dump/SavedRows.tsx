import { GroupRow, RowGroup } from '~/components/ui/screen-kit';
import type { SavedItems } from '~/services/capture/capture-schema';
import { getContentRoute, NOTES_ROUTE, TASKS_ROUTE } from '~/services/navigation/routes';

import { countLabel } from './brain-dump-model';

/** Where the saved items went. */
export function SavedRows({
  onOpen,
  saved: { notes, tasks },
}: {
  onOpen: (route: string) => void;
  saved: SavedItems;
}) {
  const [note] = notes;
  return (
    <RowGroup testID="brain-dump-saved">
      {tasks.length > 0 ? (
        <GroupRow
          leading="checkmark.circle"
          onPress={() => onOpen(TASKS_ROUTE)}
          testID="brain-dump-open-tasks"
          title={countLabel(tasks.length, 0)}
          trailingIcon="chevron"
        />
      ) : null}
      {note ? (
        <GroupRow
          leading="note.text"
          onPress={() =>
            onOpen(notes.length === 1 ? getContentRoute('note', note.id) : NOTES_ROUTE)
          }
          testID="brain-dump-open-notes"
          title={countLabel(0, notes.length)}
          trailingIcon="chevron"
        />
      ) : null}
    </RowGroup>
  );
}
