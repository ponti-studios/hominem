import { describeChange, type ChangeLine } from '@hominem/rpc/task-change';
import type { ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { hairline, useStyles, withAlpha } from '~/components/theme';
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
      ...theme.textVariants.subhead,
      color: primary ? theme.colors.foreground : theme.colors.background,
      fontWeight: primary ? '600' : '400',
    },
  }));
  return (
    <PressableScale
      accessibilityLabel={label}
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, primary ? styles.primary : null, disabled ? { opacity: 0.5 } : null]}
      testID={`task-reply-${label}`}
    >
      <Text style={styles.label}>{label}</Text>
    </PressableScale>
  );
}

function Lines({ lines }: { lines: ChangeLine[] }) {
  const styles = useStyles((theme) => ({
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
  return (
    <ScrollView nestedScrollEnabled style={styles.list}>
      {lines.map((line, index) => (
        <View key={`${line.what}${line.to}`} style={[styles.line, index > 0 && styles.divided]}>
          <Text style={styles.what}>{line.what}</Text>
          {line.from ? <Text style={styles.from}>{line.from}</Text> : null}
          {line.to ? <Text style={styles.to}>{line.to}</Text> : null}
        </View>
      ))}
    </ScrollView>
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

// Web's dark answer card: what happened, one line per change, and what can be done about it.
export function TaskReplyCard({
  busy,
  onAddPlain,
  onChoose,
  onConfirmDelete,
  onDismiss,
  onUndo,
  reply,
}: TaskReplyCardProps) {
  const styles = useStyles((theme) => ({
    card: {
      backgroundColor: theme.colors.foreground,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii['2xl'],
      boxShadow: theme.shadows.float,
      gap: 12,
      padding: 20,
    },
    message: { ...theme.textVariants.callout, color: theme.colors.background },
    question: { ...theme.textVariants.subhead, color: theme.colors.background, fontWeight: '600' },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  }));
  const card = (children: ReactNode) => (
    <View accessibilityLiveRegion="polite" style={styles.card} testID="task-reply">
      {children}
    </View>
  );

  if (reply.type === 'failed') {
    return card(
      <>
        <Text style={styles.message}>{reply.message}</Text>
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
      </>,
    );
  }

  if (reply.type === 'receipt') {
    return card(
      <>
        <Text style={styles.message}>{reply.message}</Text>
        <Lines lines={reply.lines} />
        <View style={styles.actions}>
          {reply.undo.length > 0 || reply.plainTaskId ? (
            <CardButton disabled={busy} label="Undo" onPress={() => onUndo(reply)} />
          ) : null}
          <CardButton label="Okay" onPress={onDismiss} />
        </View>
      </>,
    );
  }

  const { result, text } = reply;
  const asking = result.deletes.length > 0;
  return card(
    <>
      {/* A delete with nothing else done is just the question: the model tends to word it
          as already happening. */}
      {asking && result.changes.length === 0 ? null : (
        <Text style={styles.message}>{result.reply}</Text>
      )}
      {result.changes.length > 0 ? <Lines lines={result.changes.flatMap(describeChange)} /> : null}
      {result.matches.length > 0 ? (
        <Lines lines={result.matches.map((task) => ({ what: task.title, from: '', to: '' }))} />
      ) : null}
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
        {result.changes.length > 0 ? (
          <CardButton disabled={busy} label="Undo" onPress={() => onUndo(reply)} />
        ) : null}
        <CardButton
          label={asking ? 'Keep it' : result.choices.length > 0 ? 'Never mind' : 'Okay'}
          onPress={onDismiss}
        />
      </View>
    </>,
  );
}
