import { ActionSheetIOS, Pressable, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
} from '~/services/career/applications-schema';

import { STATUS_LABELS } from './application-format';

/** The system sheet of every other status. */
export function chooseStatus(
  current: ApplicationStatus,
  onChoose: (status: ApplicationStatus) => void,
) {
  const others = APPLICATION_STATUSES.filter((status) => status !== current);
  ActionSheetIOS.showActionSheetWithOptions(
    {
      cancelButtonIndex: others.length,
      options: [...others.map((status) => STATUS_LABELS[status]), 'Cancel'],
    },
    (index) => {
      const chosen = others[index];
      if (chosen) {
        onChoose(chosen);
      }
    },
  );
}

function useStatusColors(status: ApplicationStatus) {
  const { colors } = useAppTheme();
  switch (status) {
    case 'OFFER':
    case 'ACCEPTED':
      return { backgroundColor: colors.accent, color: colors.accentForeground };
    case 'REJECTED':
      return { backgroundColor: colors.destructiveSubtle, color: colors.destructiveText };
    case 'APPLIED':
    case 'SCREENING':
      return { backgroundColor: colors.secondary, color: colors.foreground };
    case 'WISHLIST':
    case 'WITHDRAWN':
      return { backgroundColor: colors.secondary, color: colors.mutedForeground };
  }
}

export function StatusPill({
  busy,
  onChange,
  status,
  testID,
}: {
  busy: boolean;
  onChange: (status: ApplicationStatus) => void;
  status: ApplicationStatus;
  testID: string;
}) {
  const { backgroundColor, color } = useStatusColors(status);
  const styles = useStyles((theme) => ({
    target: { justifyContent: 'center', minHeight: 44 },
    pill: {
      borderRadius: theme.borderRadii.pill,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
  }));
  return (
    <Pressable
      accessibilityHint="Changes the status"
      accessibilityLabel={`Status, ${STATUS_LABELS[status]}`}
      accessibilityRole="button"
      accessibilityState={{ busy }}
      disabled={busy}
      onPress={() => chooseStatus(status, onChange)}
      style={styles.target}
      testID={testID}
    >
      <View style={[styles.pill, { backgroundColor }]}>
        <AppText variant="label" style={{ color }}>
          {STATUS_LABELS[status]}
        </AppText>
      </View>
    </Pressable>
  );
}
