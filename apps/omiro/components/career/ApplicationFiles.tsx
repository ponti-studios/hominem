import { ActivityIndicator, Alert, View } from 'react-native';

import { confirmRemoval } from '~/components/places/prompts';
import { useAppTheme } from '~/components/theme';
import { ControlRow } from '~/components/ui/control-row';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { GroupRow, RowGroup } from '~/components/ui/screen-kit';
import { pickDocument } from '~/services/career/pick-document';
import {
  useAddApplicationFile,
  useApplicationFiles,
  useDeleteApplicationFile,
  useOpenApplicationFile,
} from '~/services/career/use-application-files';

import { formatMoment } from './application-format';

export function ApplicationFiles({ id }: { id: string }) {
  const { mutedForeground } = useAppTheme().colors;
  const { data: files = [], isError, isPending, refetch } = useApplicationFiles(id);
  const addFile = useAddApplicationFile(id);
  const openFile = useOpenApplicationFile(id);
  const deleteFile = useDeleteApplicationFile(id);
  const spinner = <ActivityIndicator color={mutedForeground} />;

  const add = async () => {
    try {
      const picked = await pickDocument('file');
      if (picked) {
        await addFile.mutateAsync(picked);
      }
    } catch (error) {
      Alert.alert('Could not add this file', error instanceof Error ? error.message : undefined);
    }
  };

  return (
    <RowGroup testID="application-files" title="Files">
      {files.map((file) => (
        <ControlRow
          hint="Opens this file"
          key={file.id}
          onPress={() =>
            openFile.mutate(file.id, {
              onError: (error) => Alert.alert('Could not open this file', error.message),
            })
          }
          subtitle={formatMoment(file.createdAt)}
          testID={`application-file-${file.id}`}
          title={file.fileName}
        >
          {openFile.isPending && openFile.variables === file.id ? (
            spinner
          ) : (
            <IconButton
              accessibilityLabel={`Delete ${file.fileName}`}
              disabled={deleteFile.isPending}
              onPress={() =>
                confirmRemoval(
                  `Delete ${file.fileName}?`,
                  () =>
                    deleteFile.mutate(file.id, {
                      onError: () => Alert.alert('Could not delete this file'),
                    }),
                  { action: 'Delete' },
                )
              }
              size="md"
              testID={`application-file-delete-${file.id}`}
              variant="plain"
            >
              <AppIcon name="trash" size={18} tintColor={mutedForeground} />
            </IconButton>
          )}
        </ControlRow>
      ))}
      {isPending ? <View style={{ paddingVertical: 14 }}>{spinner}</View> : null}
      {isError ? (
        <GroupRow
          muted
          onPress={() => {
            void refetch();
          }}
          testID="application-files-retry"
          title="Files unavailable. Try again"
        />
      ) : null}
      <GroupRow
        leading="plus"
        onPress={
          addFile.isPending
            ? undefined
            : () => {
                void add();
              }
        }
        testID="application-file-add"
        title={addFile.isPending ? 'Adding' : 'Add file'}
        trailing={addFile.isPending ? spinner : null}
      />
    </RowGroup>
  );
}
