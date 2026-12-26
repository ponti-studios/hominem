import { describeChange, type ChangeLine } from '@hominem/rpc/task-change';
import { useCallback, type ReactNode } from 'react';
import { FlatList, Text, View } from 'react-native';

import { hairline, useStyles, withAlpha } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { PressableScale } from '~/components/ui/pressable-scale';

import type { CommandReply, CommandResult } from './task-command-reply';

interface CardButtonProps {
  disabled?: boolean;
  label: string;
  onPress: () => void;
  primary?: boolean;
}

function CardButton({ disabled, label, onPress, primary }: CardButtonProps) {
  const styles = useStyles((theme) => ({
    button: {
      alignItems: 'center',
      borderColor: primary ? theme.colors.background : withAlpha(theme.colors.background, 0.4),
      borderRadius: theme.borderRadii.pill,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 44,
      paddingHorizontal: 20,
    },
    primary: { backgroundColor: theme.colors.background },
    label: {
      color: primary ? theme.colors.foreground : theme.colors.background,
      fontWeight: primary ? '600' : '400',
    },
  }));
  return (
    <PressableScale
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, primary ? styles.primary : null]}
      testID={`task-reply-${label}`}
    >
      <AppText variant="subhead" style={styles.label}>
        {label}
      </AppText>
    </PressableScale>
  );
}

function useChangeLineStyles() {
  return useStyles((theme) => ({
    list: { flexGrow: 0, maxHeight: 192 },
    line: {
      alignItems: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      columnGap: 12,
      rowGap: 4,
      paddingVertical: 8,
    },
    divided: { borderTopColor: withAlpha(theme.colors.background, 0.2), borderTopWidth: hairline },
    what: { ...theme.textVariants.subhead, color: theme.colors.background, flex: 1, minWidth: 160 },
    from: {
      ...theme.textVariants.subhead,
      color: theme.colors.background,
      opacity: 0.6,
      textDecorationLine: 'line-through',
    },
    to: { ...theme.textVariants.subhead, color: theme.colors.background, fontWeight: '600' },
  }));
}

function ChangeLineRow({
  index,
  line,
  styles,
}: {
  index: number;
  line: ChangeLine;
  styles: ReturnType<typeof useChangeLineStyles>;
}) {
  return (
    <View style={[styles.line, index > 0 && styles.divided]}>
      <Text style={styles.what}>{line.what}</Text>
      {line.from ? <Text style={styles.from}>{line.from}</Text> : null}
      {line.to ? <Text style={styles.to}>{line.to}</Text> : null}
    </View>
  );
}

function Lines({ lines }: { lines: ChangeLine[] }) {
  const styles = useChangeLineStyles();
  const renderItem = useCallback(
    ({ item, index }: { item: ChangeLine; index: number }) => (
      <ChangeLineRow index={index} line={item} styles={styles} />
    ),
    [styles],
  );
  return (
    <FlatList
      data={lines}
      keyExtractor={(line, index) => `${line.what}-${line.to}-${index}`}
      nestedScrollEnabled
      renderItem={renderItem}
      style={styles.list}
    />
  );
}

interface TaskReplyCardProps {
  busy: boolean;
  onAddPlain: (text: string) => void;
  onChoose: (text: string, taskId: string) => void;
  onConfirmDelete: (result: CommandResult) => void;
  onDismiss: () => void;
  onUndo: (reply: CommandReply) => void;
  reply: CommandReply;
}

function useTaskReplyCardStyles() {
  return useStyles((theme) => ({
    card: {
      backgroundColor: theme.colors.foreground,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii['2xl'],
      boxShadow: theme.shadows.float,
      gap: 12,
      padding: 20,
    },
    question: { ...theme.textVariants.subhead, color: theme.colors.background, fontWeight: '600' },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  }));
}

type CardStyles = ReturnType<typeof useTaskReplyCardStyles>;

function ReplyCardShell({ children, styles }: { children: ReactNode; styles: CardStyles }) {
  return (
    <View accessibilityLiveRegion="polite" style={styles.card} testID="task-reply">
      {children}
    </View>
  );
}

function FailedReply({
  busy,
  onAddPlain,
  onDismiss,
  reply,
  styles,
}: {
  busy: boolean;
  onAddPlain: (text: string) => void;
  onDismiss: () => void;
  reply: Extract<CommandReply, { type: 'failed' }>;
  styles: CardStyles;
}) {
  return (
    <ReplyCardShell styles={styles}>
      <AppText variant="callout" tone="background">
        {reply.message}
      </AppText>
      <View style={styles.actions}>
        {reply.text ? (
          <CardButton
            disabled={busy}
            label="Add as a plain task"
            onPress={() => onAddPlain(reply.text)}
            primary
          />
        ) : null}
        <CardButton label="Okay" onPress={onDismiss} />
      </View>
    </ReplyCardShell>
  );
}

function ReceiptReply({
  busy,
  onDismiss,
  onUndo,
  reply,
  styles,
}: {
  busy: boolean;
  onDismiss: () => void;
  onUndo: (reply: CommandReply) => void;
  reply: Extract<CommandReply, { type: 'receipt' }>;
  styles: CardStyles;
}) {
  const canUndo = reply.undo.length > 0 || reply.plainTaskId;
  return (
    <ReplyCardShell styles={styles}>
      <AppText variant="callout" tone="background">
        {reply.message}
      </AppText>
      <Lines lines={reply.lines} />
      <View style={styles.actions}>
        {canUndo ? <CardButton disabled={busy} label="Undo" onPress={() => onUndo(reply)} /> : null}
        <CardButton label="Okay" onPress={onDismiss} />
      </View>
    </ReplyCardShell>
  );
}

function ResultReply({
  busy,
  onChoose,
  onConfirmDelete,
  onDismiss,
  onUndo,
  reply,
  styles,
}: {
  busy: boolean;
  onChoose: (text: string, taskId: string) => void;
  onConfirmDelete: (result: CommandResult) => void;
  onDismiss: () => void;
  onUndo: (reply: CommandReply) => void;
  reply: Extract<CommandReply, { type: 'result' }>;
  styles: CardStyles;
}) {
  const { result, text } = reply;
  const asking = result.deletes.length > 0;
  const showMessage = !asking || result.changes.length > 0;
  const changes = result.changes.flatMap(describeChange);
  const matches = result.matches.map((task) => ({ what: task.title, from: '', to: '' }));
  const showUndo = result.changes.length > 0;
  const label = asking ? 'Keep it' : result.choices.length > 0 ? 'Never mind' : 'Okay';

  return (
    <ReplyCardShell styles={styles}>
      {showMessage ? (
        <AppText variant="callout" tone="background">
          {result.reply}
        </AppText>
      ) : null}
      {result.changes.length > 0 ? <Lines lines={changes} /> : null}
      {result.matches.length > 0 ? <Lines lines={matches} /> : null}
      {result.deletes.map((task) => (
        <Text key={task.id} style={styles.question}>
          {`Delete “${task.title}”${
            task.subtaskCount > 0
              ? ` and its ${task.subtaskCount} ${task.subtaskCount === 1 ? 'sub-task' : 'sub-tasks'}`
              : ''
          }?`}
        </Text>
      ))}
      <View style={styles.actions}>
        {asking ? (
          <CardButton
            disabled={busy}
            label="Delete"
            onPress={() => onConfirmDelete(result)}
            primary
          />
        ) : null}
        {result.choices.map((choice) => (
          <CardButton
            disabled={busy}
            key={choice.id}
            label={choice.title}
            onPress={() => onChoose(text, choice.id)}
            primary
          />
        ))}
        {showUndo ? (
          <CardButton disabled={busy} label="Undo" onPress={() => onUndo(reply)} />
        ) : null}
        <CardButton label={label} onPress={onDismiss} />
      </View>
    </ReplyCardShell>
  );
}

export function TaskReplyCard({
  busy,
  onAddPlain,
  onChoose,
  onConfirmDelete,
  onDismiss,
  onUndo,
  reply,
}: TaskReplyCardProps) {
  const styles = useTaskReplyCardStyles();
  if (reply.type === 'failed') {
    return (
      <FailedReply
        busy={busy}
        onAddPlain={onAddPlain}
        onDismiss={onDismiss}
        reply={reply}
        styles={styles}
      />
    );
  }
  if (reply.type === 'receipt') {
    return (
      <ReceiptReply
        busy={busy}
        onDismiss={onDismiss}
        onUndo={onUndo}
        reply={reply}
        styles={styles}
      />
    );
  }
  return (
    <ResultReply
      busy={busy}
      onChoose={onChoose}
      onConfirmDelete={onConfirmDelete}
      onDismiss={onDismiss}
      onUndo={onUndo}
      reply={reply}
      styles={styles}
    />
  );
}
