import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Column } from '~/components/ui/layout';
import { PressableScale } from '~/components/ui/pressable-scale';
import { Surface } from '~/components/ui/surface';
import { formatClockTime } from '~/services/date/format-date';

import { formatDateTime } from './time-result-formatters';
import type { TimeOpening } from './time-types';
import { CancelRow } from './TimeResultActions';

interface TimeAvailabilityResultProps {
  onCancel?: () => void;
  onChooseOpening?: (opening: TimeOpening) => void;
  openings: TimeOpening[];
}

function minutesBetween(start: string, end: string) {
  return Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60_000);
}

export function TimeAvailabilityResult({
  openings,
  onCancel,
  onChooseOpening,
}: TimeAvailabilityResultProps) {
  const styles = useStyles((theme) => ({
    option: {
      alignItems: 'center',
      backgroundColor: theme.colors.background,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.xl,
      flexDirection: 'row',
      gap: 12,
      minHeight: 64,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    pickLabel: { fontWeight: '600' },
  }));
  const shown = openings.slice(0, 3);

  return (
    <>
      <AppText variant="title1">
        {shown.length === 1 ? 'One good time' : `${shown.length} good times`}
      </AppText>
      {shown.map((opening) => (
        <PressableScale
          accessibilityLabel={`Use ${new Date(opening.start).toLocaleString()}`}
          key={opening.start}
          onPress={() => onChooseOpening?.(opening)}
          style={styles.option}
          testID="time-availability-opening"
        >
          <Column fill>
            <AppText variant="headline">{formatDateTime(opening.start)}</AppText>
            <AppText variant="subhead" tone="mutedForeground">
              {minutesBetween(opening.start, opening.end)} min · until{' '}
              {formatClockTime(opening.end)}
            </AppText>
          </Column>
          <Surface
            paddingHorizontal={16}
            paddingVertical={8}
            radius="pill"
            tone="primary"
            shadow={false}
          >
            <AppText variant="subhead" tone="primaryForeground" style={styles.pickLabel}>
              Pick
            </AppText>
          </Surface>
        </PressableScale>
      ))}
      <CancelRow onCancel={onCancel} testID="time-availability-cancel" />
    </>
  );
}
