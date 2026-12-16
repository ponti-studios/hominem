import { REPLY_MODEL_PRICE_LABEL, replyModelPriceValue } from '@hominem/ai/reply-model-prices';
import { REPLY_MODELS } from '@hominem/ai/reply-models';
import { REPLY_LENGTHS, REPLY_STYLES } from '@hominem/ai/reply-profile';
import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';

import {
  ChatReplyPrefsSection,
  type ChatReplyPickerKind,
} from '~/components/chat/chat-reply-prefs-section';
import { useAppTheme, useStyles } from '~/components/theme';
import { IconButton, ListRow } from '~/components/ui';
import AppIcon from '~/components/ui/icon';
import {
  CHAT_REPLY_STYLES,
  setChatReplyModel,
  setChatReplyStyle,
  useChatReplyModel,
  useChatReplyStyle,
} from '~/hooks/use-chat-reply-prefs';
import {
  CHAT_RESPONSE_LENGTHS,
  setChatResponseLength,
  useChatResponseLength,
} from '~/hooks/use-chat-response-length';
import { useReplyModelPrices } from '~/hooks/use-reply-model-prices';
import {
  useAddChatSource,
  useChatSources,
  useRemoveChatSource,
} from '~/services/chat/use-chat-sources';
import { useInboxStreamItems } from '~/services/inbox/use-inbox-stream-items';
import t from '~/translations';

// The pages the chat actions sheet can show besides its menu. They render inside that one sheet.
export type ChatSheetPage = 'settings' | 'sources';

type Choice = { id: string; name: string; note?: string; value?: string };

/** Back chevron plus the page title, shown at the top of every page but the menu. */
export function ChatSheetHeader({ title, onBack }: { title: string; onBack: () => void }) {
  const { foreground } = useAppTheme().colors;
  const styles = useStyles(() => ({
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
    title: { fontSize: 24, fontWeight: '600' },
  }));
  return (
    <View style={styles.row}>
      <IconButton
        accessibilityLabel={t.chat.settings.close}
        onPress={onBack}
        testID="chat-sheet-back"
        variant="plain"
      >
        <AppIcon name="chevron.left" size={20} />
      </IconButton>
      <Text accessibilityRole="header" style={[styles.title, { color: foreground }]}>
        {title}
      </Text>
    </View>
  );
}

/** The three reply preferences. Choosing one swaps this page for its picker. */
export function ChatSettingsPage({
  onOpenPicker,
}: {
  onOpenPicker: (kind: ChatReplyPickerKind) => void;
}) {
  return <ChatReplyPrefsSection onOpen={onOpenPicker} />;
}

function useChoices(kind: ChatReplyPickerKind) {
  const responseLength = useChatResponseLength();
  const replyStyle = useChatReplyStyle();
  const replyModel = useChatReplyModel();
  const prices = useReplyModelPrices(kind === 'model');

  return useMemo(() => {
    if (kind === 'length') {
      return {
        title: t.chat.settings.responseLengthLabel,
        selected: responseLength,
        onSelect: (id: string) => {
          const match = CHAT_RESPONSE_LENGTHS.find((length) => length === id);
          if (match) {
            setChatResponseLength(match);
          }
        },
        choices: CHAT_RESPONSE_LENGTHS.map((id): Choice => ({
          id,
          name: REPLY_LENGTHS[id].name,
          note: REPLY_LENGTHS[id].note,
        })),
        valueLabel: undefined,
        testIDPrefix: 'chat-response-length',
      };
    }
    if (kind === 'style') {
      return {
        title: t.chat.settings.replyStyleLabel,
        selected: replyStyle,
        onSelect: (id: string) => {
          const match = CHAT_REPLY_STYLES.find((style) => style === id);
          if (match) {
            setChatReplyStyle(match);
          }
        },
        choices: CHAT_REPLY_STYLES.map((id): Choice => ({
          id,
          name: REPLY_STYLES[id].name,
          note: REPLY_STYLES[id].note,
        })),
        valueLabel: undefined,
        testIDPrefix: 'chat-reply-style',
      };
    }
    return {
      title: t.chat.settings.replyModelLabel,
      selected: replyModel,
      onSelect: (id: string) => {
        const match = REPLY_MODELS.find((model) => model.id === id);
        if (match) {
          setChatReplyModel(match.id);
        }
      },
      choices: REPLY_MODELS.map((model): Choice => {
        const price = prices[model.id];
        return {
          id: model.id,
          name: model.name,
          note: model.note,
          value: price ? replyModelPriceValue(price) : undefined,
        };
      }),
      valueLabel: REPLY_MODEL_PRICE_LABEL,
      testIDPrefix: 'chat-reply-model',
    };
  }, [kind, prices, replyModel, replyStyle, responseLength]);
}

/** Title for a picker page, so the sheet header can show it. */
export function useChatPickerTitle(kind: ChatReplyPickerKind) {
  return useChoices(kind).title;
}

/** One reply preference's options, in place of the settings rows. Picking one saves and goes back. */
export function ChatPickerPage({
  kind,
  onDone,
}: {
  kind: ChatReplyPickerKind;
  onDone: () => void;
}) {
  const { foreground, mutedForeground } = useAppTheme().colors;
  const { choices, selected, onSelect, valueLabel, testIDPrefix } = useChoices(kind);
  const styles = useStyles((theme) => ({
    row: {
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 8,
    },
    pressed: { backgroundColor: theme.colors.secondary },
    text: { flex: 1, gap: 2 },
    name: { fontSize: 17, fontWeight: '600' },
    note: { ...theme.textVariants.footnote },
    valueLabel: { ...theme.textVariants.overline, paddingTop: 4 },
  }));

  return (
    <View>
      {valueLabel ? (
        <Text style={[styles.valueLabel, { color: mutedForeground }]}>{valueLabel}</Text>
      ) : null}
      {choices.map((choice) => (
        <Pressable
          accessibilityLabel={choice.name}
          accessibilityRole="button"
          accessibilityState={{ selected: choice.id === selected }}
          key={choice.id}
          onPress={() => {
            onSelect(choice.id);
            onDone();
          }}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          testID={`${testIDPrefix}-${choice.id}`}
        >
          <View style={styles.text}>
            <Text style={[styles.name, { color: foreground }]}>{choice.name}</Text>
            {choice.note ? (
              <Text style={[styles.note, { color: mutedForeground }]}>{choice.note}</Text>
            ) : null}
          </View>
          {choice.value ? (
            <Text style={{ color: mutedForeground, fontSize: 15 }}>{choice.value}</Text>
          ) : null}
          {choice.id === selected ? <AppIcon name="checkmark" size={18} /> : null}
        </Pressable>
      ))}
    </View>
  );
}

/** The notes attached to this chat, and the ones that can still be added. */
export function ChatSourcesPage({ chatId }: { chatId: string }) {
  const { mutedForeground: textSecondary, destructive } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    stack: { gap: 16 },
    description: { ...theme.textVariants.footnote },
    section: { gap: 4 },
    sectionLabel: { ...theme.textVariants.overline },
    empty: { ...theme.textVariants.footnote, paddingVertical: 8 },
  }));

  const { data: sources = [] } = useChatSources(chatId);
  const { mutate: addSource } = useAddChatSource();
  const { mutate: removeSource, isPending: isRemoving } = useRemoveChatSource(chatId);
  const inbox = useInboxStreamItems({ enabled: true });

  const attachedNoteIds = useMemo(() => new Set(sources.map((source) => source.noteId)), [sources]);
  const availableNotes = useMemo(
    () => inbox.items.filter((item) => item.kind === 'note' && !attachedNoteIds.has(item.entityId)),
    [attachedNoteIds, inbox.items],
  );

  return (
    <View style={styles.stack}>
      <Text style={[styles.description, { color: textSecondary }]}>
        {t.chat.sources.description}
      </Text>

      <View style={styles.section}>
        {sources.length === 0 ? (
          <Text style={[styles.empty, { color: textSecondary }]}>{t.chat.sources.empty}</Text>
        ) : (
          sources.map((source) => (
            <ListRow
              accessibilityLabel={source.title ?? t.notes.editor.titleFallback}
              key={source.id}
              leading=<AppIcon name="doc.text" size={18} tintColor={textSecondary} />
              onPress={() => {}}
              title={source.title ?? t.notes.editor.titleFallback}
              trailing={
                <IconButton
                  accessibilityLabel={t.chat.sources.removeA11y}
                  disabled={isRemoving}
                  onPress={() => removeSource(source.noteId)}
                  variant="plain"
                >
                  <AppIcon name="xmark.circle.fill" size={18} tintColor={destructive} />
                </IconButton>
              }
            />
          ))
        )}
      </View>

      {availableNotes.length > 0 ? (
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: textSecondary }]}>
            {t.chat.sources.addNote}
          </Text>
          {availableNotes.slice(0, 10).map((note) => (
            <ListRow
              accessibilityLabel={note.title ?? t.notes.editor.titleFallback}
              key={note.entityId}
              leading=<AppIcon name="plus.circle" size={18} tintColor={textSecondary} />
              onPress={() => addSource({ chatId, noteId: note.entityId })}
              title={note.title ?? t.notes.editor.titleFallback}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
