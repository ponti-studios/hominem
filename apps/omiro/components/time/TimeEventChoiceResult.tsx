import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { PressableScale } from '~/components/ui/pressable-scale';

import { formatDateTime } from './time-result-formatters';
import type { TimeInteractionState } from './time-types';
import { CancelRow } from './TimeResultActions';

interface TimeEventChoiceResultProps {
  candidates: Extract<TimeInteractionState, { kind: 'event-choice' }>['candidates'];
  onCancel?: () => void;
  onChooseEvent?: (id: string) => void;
}

export function TimeEventChoiceResult({
  candidates,
  onCancel,
  onChooseEvent,
}: TimeEventChoiceResultProps) {
  const styles = useStyles((theme) => ({
    choice: {
      backgroundColor: theme.colors.background,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.xl,
      gap: 2,
      minHeight: 64,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
  }));

  return (
    <>
      <AppText variant="title1">Which event did you mean?</AppText>
      {candidates.map((event) => (
        <PressableScale
          accessibilityLabel={`${event.title}, ${new Date(event.startDate).toLocaleString()}`}
          key={`${event.id}:${event.startDate}`}
          onPress={() => onChooseEvent?.(event.id)}
          style={styles.choice}
          testID="time-event-choice"
        >
          <AppText variant="headline">{event.title}</AppText>
          <AppText variant="subhead" tone="mutedForeground">
            {formatDateTime(event.startDate)}
          </AppText>
        </PressableScale>
      ))}
      <CancelRow onCancel={onCancel} testID="time-event-choice-cancel" />
    </>
  );
}
