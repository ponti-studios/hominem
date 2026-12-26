import { memo, useState } from 'react';
import { Keyboard, View } from 'react-native';
import { KeyboardStickyView } from 'react-native-keyboard-controller';

import type { FormatCommand } from '~/components/notes/note-formatting';
import { useAppTheme, useStyles } from '~/components/theme';
import AppIcon, { type IconName } from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { Column } from '~/components/ui/layout';
import t from '~/translations';

const BAR_HEIGHT = 48;

interface NoteToolbarProps {
  visible: boolean;
  onAction: (action: FormatCommand) => void;
  disabled?: boolean;
}

interface ToolbarAction {
  command: FormatCommand;
  icon: IconName;
  label: string;
}

const MAIN_ACTIONS: ToolbarAction[] = [
  { command: 'bold', icon: 'bold', label: t.notes.toolbar.bold },
  { command: 'italic', icon: 'italic', label: t.notes.toolbar.italic },
  { command: 'heading', icon: 'textformat.size.larger', label: t.notes.toolbar.heading },
  { command: 'bullet', icon: 'list.bullet', label: t.notes.toolbar.bulletList },
  { command: 'checklist', icon: 'checklist', label: t.notes.toolbar.checklist },
];

const MORE_ACTIONS: ToolbarAction[] = [
  { command: 'strikethrough', icon: 'strikethrough', label: t.notes.toolbar.strikethrough },
  { command: 'code', icon: 'curlybraces', label: t.notes.toolbar.inlineCode },
  { command: 'blockquote', icon: 'text.quote', label: t.notes.toolbar.blockquote },
  { command: 'numbered-list', icon: 'list.number', label: t.notes.toolbar.numberedList },
  { command: 'indent', icon: 'increase.indent', label: t.notes.toolbar.indent },
  { command: 'outdent', icon: 'decrease.indent', label: t.notes.toolbar.outdent },
];

function useNoteToolbarStyles() {
  return useStyles((theme) => ({
    bar: {
      alignItems: 'center',
      backgroundColor: theme.colors.background,
      borderTopColor: theme.colors.border,
      borderTopWidth: 1,
      flexDirection: 'row',
      gap: 2,
      height: BAR_HEIGHT,
      paddingHorizontal: 8,
    },
    moreRow: {
      alignItems: 'center',
      backgroundColor: theme.colors.background,
      borderTopColor: theme.colors.border,
      borderTopWidth: 1,
      flexDirection: 'row',
      gap: 2,
      height: BAR_HEIGHT,
      paddingHorizontal: 8,
    },
    container: { alignSelf: 'stretch', backgroundColor: theme.colors.background },
    divider: { backgroundColor: theme.colors.border, height: 20, marginHorizontal: 4, width: 1 },
    active: { backgroundColor: theme.colors.primary },
  }));
}

interface ToolbarButtonProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  active?: boolean;
  disabled?: boolean;
  testID?: string;
}

function ToolbarButton({
  active = false,
  disabled = false,
  icon,
  label,
  onPress,
  testID,
}: ToolbarButtonProps) {
  const styles = useNoteToolbarStyles();
  const { primaryForeground } = useAppTheme().colors;
  return (
    <IconButton
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      size="md"
      style={active ? styles.active : undefined}
      testID={testID}
      variant="plain"
    >
      <AppIcon name={icon} size={20} {...(active ? { tintColor: primaryForeground } : {})} />
    </IconButton>
  );
}

export const NoteToolbar = memo(function NoteToolbar({
  disabled = false,
  onAction,
  visible,
}: NoteToolbarProps) {
  const styles = useNoteToolbarStyles();
  const [showMore, setShowMore] = useState(false);

  if (!visible) {
    return null;
  }

  return (
    <KeyboardStickyView>
      <View style={[styles.container, { height: showMore ? BAR_HEIGHT * 2 : BAR_HEIGHT }]}>
        {showMore ? (
          <View style={styles.moreRow} testID="note-toolbar-more-row">
            {MORE_ACTIONS.map((action) => (
              <ToolbarButton
                key={action.command}
                icon={action.icon}
                label={action.label}
                onPress={() => onAction(action.command)}
              />
            ))}
          </View>
        ) : null}
        <View style={styles.bar} testID="note-toolbar">
          {MAIN_ACTIONS.map((action) => (
            <ToolbarButton
              key={action.command}
              disabled={disabled}
              icon={action.icon}
              label={action.label}
              onPress={() => onAction(action.command)}
            />
          ))}
          <Column fill />
          <ToolbarButton
            active={showMore}
            disabled={disabled}
            icon="ellipsis"
            label={t.notes.toolbar.moreFormatting}
            onPress={() => setShowMore((current) => !current)}
            testID="note-toolbar-more"
          />
          <View style={styles.divider} />
          <ToolbarButton
            icon="keyboard.chevron.compact.down"
            label={t.notes.toolbar.dismissKeyboard}
            onPress={Keyboard.dismiss}
          />
        </View>
      </View>
    </KeyboardStickyView>
  );
});
