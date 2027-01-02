import { Alert, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { Button } from '~/components/ui/button';
import { ControlRow } from '~/components/ui/control-row';
import type { SuggestionAction } from '~/services/proactivity/proactivity-schema';
import { useUndoSuggestion } from '~/services/proactivity/use-suggestions';

import { actionTitle } from './suggestions-model';

/** What was done about a finding, with the way back. */
export function HandledRow({
  action,
  goalTitle,
  onPress,
}: {
  action: SuggestionAction;
  goalTitle: string;
  onPress?: () => void;
}) {
  const undo = useUndoSuggestion();
  const styles = useStyles(() => ({ button: { alignSelf: 'center' } }));
  return (
    <ControlRow
      onPress={onPress}
      subtitle={goalTitle}
      testID={`suggestion-handled-${action.goalId}`}
      title={actionTitle(action)}
    >
      <View style={styles.button}>
        <Button
          label={action.kind === 'goal.pause' ? 'Resume' : 'Undo'}
          loading={undo.isPending}
          onPress={() =>
            undo.mutate(action.id, {
              onError: (error) => Alert.alert('Could not undo', error.message),
            })
          }
          size="sm"
          testID={`suggestion-undo-${action.goalId}`}
          variant="secondary"
        />
      </View>
    </ControlRow>
  );
}
