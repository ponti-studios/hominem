import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { FlatList, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { GroupSegment } from '~/components/ui/group-segment';
import AppIcon from '~/components/ui/icon';
import { PageSheet } from '~/components/ui/page-sheet';
import { PressableRow } from '~/components/ui/pressable-row';
import { SearchField } from '~/components/ui/search-field';
import type { FinanceOption } from '~/services/finance/finance-schema';

const SEARCHABLE_LENGTH = 9;

interface OptionSheetProps {
  /** What the button that takes several choices says. Leave it out to close on the first choice. */
  doneLabel?: string;
  onChoose: (ids: string[]) => void;
  onClose: () => void;
  options: readonly FinanceOption[];
  selected: readonly string[];
  /** Shown first, as the likely choice. */
  suggestedId?: string;
  testID: string;
  title: string;
  visible: boolean;
}

/** Picks from a list too long for a system action sheet. */
export function OptionSheet({
  doneLabel,
  onChoose,
  onClose,
  options,
  selected,
  suggestedId,
  testID,
  title,
  visible,
}: OptionSheetProps) {
  const { primary, primaryText } = useAppTheme().colors;
  const [chosen, setChosen] = useState(() => new Set(selected));
  const [search, setSearch] = useState('');
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    // Starts over on opening, not on closing, so nothing changes while it slides away.
    if (visible) {
      setChosen(new Set(selected));
      setSearch('');
    }
  }
  const styles = useStyles((theme) => ({
    search: { flexDirection: 'row', paddingBottom: 12, paddingHorizontal: theme.spacing['2xl'] },
    content: { paddingBottom: 40, paddingHorizontal: theme.spacing['2xl'] },
  }));
  const words = search.trim().toLowerCase();
  const matches = options.filter(({ name }) => name.toLowerCase().includes(words));
  const suggested = matches.find(({ id }) => id === suggestedId);
  const shown = suggested
    ? [suggested, ...matches.filter((option) => option !== suggested)]
    : matches;

  function choose(id: string) {
    void Haptics.selectionAsync();
    if (!doneLabel) {
      onClose();
      onChoose([id]);
      return;
    }
    const next = new Set(chosen);
    if (!next.delete(id)) {
      next.add(id);
    }
    setChosen(next);
  }

  return (
    <PageSheet
      action={
        doneLabel
          ? {
              label: doneLabel,
              onPress: () => {
                onClose();
                onChoose([...chosen]);
              },
            }
          : undefined
      }
      onClose={onClose}
      testID={testID}
      title={title}
      visible={visible}
    >
      {options.length >= SEARCHABLE_LENGTH ? (
        <View style={styles.search}>
          <SearchField
            label="Search"
            onChange={setSearch}
            testID={`${testID}-search`}
            value={search}
          />
        </View>
      ) : null}
      <FlatList
        contentContainerStyle={styles.content}
        data={shown}
        extraData={chosen}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        keyExtractor={({ id }) => id}
        ListEmptyComponent={
          <AppText paddingVertical={24} textAlign="center" tone="mutedForeground">
            {words ? 'No matches' : 'Nothing here yet'}
          </AppText>
        }
        renderItem={({ index, item }) => (
          <GroupSegment first={index === 0} last={index === shown.length - 1}>
            <PressableRow
              accessibilityLabel={item === suggested ? `${item.name}, suggested` : item.name}
              accessibilityState={{ selected: chosen.has(item.id) }}
              align="center"
              gap={12}
              minHeight={50}
              onPress={() => choose(item.id)}
              paddingHorizontal={14}
              paddingVertical={8}
              row
              testID={`${testID}-option-${item.id}`}
            >
              <AppText fill>{item.name}</AppText>
              {item === suggested ? (
                <AppIcon name="sparkles" size={16} tintColor={primaryText} />
              ) : null}
              {chosen.has(item.id) ? (
                <AppIcon name="checkmark" size={18} tintColor={primary} />
              ) : null}
            </PressableRow>
          </GroupSegment>
        )}
      />
    </PageSheet>
  );
}
