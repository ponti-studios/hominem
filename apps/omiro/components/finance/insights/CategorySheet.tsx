import { FlatList, useWindowDimensions, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { BottomSheet } from '~/components/ui/bottom-sheet';
import { Column } from '~/components/ui/layout';
import { GroupRow } from '~/components/ui/screen-kit';

import { SheetHeader } from './parts';

interface Category {
  id: string;
  name: string;
}

/** Picks the category for a new cap. There can be dozens, too many for an action sheet. */
export function CategorySheet({
  categories,
  onClose,
  onPick,
  visible,
}: {
  categories: readonly Category[];
  onClose: () => void;
  onPick: (category: Category) => void;
  visible: boolean;
}) {
  const { height } = useWindowDimensions();
  const styles = useStyles((theme) => ({
    divider: { backgroundColor: theme.colors.border, height: 1, marginLeft: 14 },
  }));
  return (
    <BottomSheet onClose={onClose} testID="finance-category-sheet" visible={visible}>
      <Column gap={8}>
        <SheetHeader title="Category" />
        <FlatList
          data={categories}
          ItemSeparatorComponent={() => <View style={styles.divider} />}
          keyExtractor={({ id }) => id}
          ListEmptyComponent=<AppText tone="mutedForeground">No categories left</AppText>
          renderItem={({ item }) => (
            <GroupRow
              onPress={() => onPick(item)}
              testID={`finance-category-${item.id}`}
              title={item.name}
            />
          )}
          style={{ maxHeight: height * 0.55 }}
        />
      </Column>
    </BottomSheet>
  );
}
