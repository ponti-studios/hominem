import { View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { TextField } from '~/components/ui/text-field';

export function SearchField({
  label,
  onChange,
  testID,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  testID: string;
  value: string;
}) {
  const { mutedForeground } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    field: { flex: 1, justifyContent: 'center' },
    icon: { left: 14, position: 'absolute', zIndex: 1 },
    input: {
      backgroundColor: theme.colors.secondary,
      minHeight: 44,
      paddingLeft: 42,
      paddingRight: 44,
    },
    clear: { position: 'absolute', right: 6 },
  }));
  return (
    <View style={styles.field}>
      <View pointerEvents="none" style={styles.icon}>
        <AppIcon name="magnifyingglass" size={18} tintColor={mutedForeground} />
      </View>
      <TextField
        accessibilityLabel={label}
        autoCorrect={false}
        focusBorder={false}
        onChangeText={onChange}
        placeholder={label}
        returnKeyType="search"
        style={styles.input}
        testID={testID}
        value={value}
      />
      {value ? (
        <IconButton
          accessibilityLabel="Clear search"
          onPress={() => onChange('')}
          style={styles.clear}
          testID={`${testID}-clear`}
          variant="plain"
        >
          <AppIcon name="xmark.circle.fill" size={18} tintColor={mutedForeground} />
        </IconButton>
      ) : null}
    </View>
  );
}
