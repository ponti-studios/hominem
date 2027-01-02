import { View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import AppIcon, { type IconName } from '~/components/ui/icon';
import { PressableScale } from '~/components/ui/pressable-scale';
import {
  CAREER_ROUTE,
  COLLECTIONS_ROUTE,
  FINANCE_ROUTE,
  HEALTH_ROUTE,
  PLACES_ROUTE,
  SUGGESTIONS_ROUTE,
  TASKS_ROUTE,
} from '~/services/navigation/routes';

interface DrawerApp {
  icon: IconName;
  id: string;
  label: string;
  route: string;
}

const APPS: readonly DrawerApp[] = [
  { icon: 'checkmark.circle', id: 'tasks', label: 'Tasks', route: TASKS_ROUTE },
  { icon: 'dollarsign.circle', id: 'finance', label: 'Finance', route: FINANCE_ROUTE },
  { icon: 'mappin.and.ellipse', id: 'places', label: 'Places', route: PLACES_ROUTE },
  { icon: 'heart', id: 'health', label: 'Health', route: HEALTH_ROUTE },
  { icon: 'briefcase', id: 'career', label: 'Career', route: CAREER_ROUTE },
  { icon: 'square.stack', id: 'collections', label: 'Collections', route: COLLECTIONS_ROUTE },
  { icon: 'sparkles', id: 'suggestions', label: 'Suggestions', route: SUGGESTIONS_ROUTE },
];

/** Everything in Omiro besides chats and notes, in rows of four at the top of the side drawer. */
export function AppsGrid({ onOpen }: { onOpen: (route: string) => void }) {
  const { foreground } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      paddingHorizontal: 10,
      paddingTop: 14,
      rowGap: 10,
    },
    app: { alignItems: 'center', gap: 5, width: '25%' },
    tile: {
      alignItems: 'center',
      backgroundColor: theme.colors.secondary,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.lg,
      height: 48,
      justifyContent: 'center',
      width: 56,
    },
  }));
  return (
    <View style={styles.grid} testID="side-drawer-apps">
      {APPS.map(({ icon, id, label, route }) => (
        <PressableScale
          accessibilityLabel={label}
          key={id}
          onPress={() => onOpen(route)}
          style={styles.app}
          testID={`side-drawer-${id}`}
        >
          <View style={styles.tile}>
            <AppIcon name={icon} size={22} tintColor={foreground} />
          </View>
          <AppText adjustsFontSizeToFit numberOfLines={1} tone="mutedForeground" variant="caption1">
            {label}
          </AppText>
        </PressableScale>
      ))}
    </View>
  );
}
