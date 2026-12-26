import { describeChange, failureMessage } from '@hominem/rpc/task-change';
import type { TaskStep } from '@hominem/rpc/types';
import { useRef, useState } from 'react';
import { Pressable, View, type TextInputInstance } from 'react-native';

import { fontFamilies, useAppTheme, useStyles, withAlpha } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { FadeScrollRow } from '~/components/ui/fade-scroll-row';
import AppIcon from '~/components/ui/icon';
import { PressableScale } from '~/components/ui/pressable-scale';
import { Surface } from '~/components/ui/surface';
import { TextField } from '~/components/ui/text-field';
import { useTaskCommand, useTaskSteps } from '~/services/tasks/use-task-command';
import { useTaskCreate } from '~/services/tasks/use-task-create';
import { useTaskDelete } from '~/services/tasks/use-task-delete';

import type { CommandReply, CommandResult } from './task-command-reply';
import { TaskReplyCard } from './TaskReplyCard';

interface TaskCommandBoxProps {
  autoFocus?: boolean;
  initialDraft?: string;
  initialReply?: CommandReply;
  onCurrentDeleted?: (reply: CommandReply) => void;
  onChanged?: (taskIds: string[]) => void;
  onFound?: (reply: string, matches: CommandResult['matches']) => void;
  placeholder: string;
  suggestions: string[];
  taskId?: string;
}

export function TaskCommandBox({
  autoFocus = false,
  initialDraft = '',
  initialReply,
  onChanged,
  onCurrentDeleted,
  onFound,
  placeholder,
  suggestions,
  taskId,
}: TaskCommandBoxProps) {
  const { foreground, primaryForeground } = useAppTheme().colors;
  const [draft, setDraft] = useState(initialDraft);
  const [isFocused, setIsFocused] = useState(false);
  const [reply, setReply] = useState<CommandReply | null>(initialReply ?? null);
  const input = useRef<TextInputInstance>(null);
  const command = useTaskCommand();
  const steps = useTaskSteps();
  const create = useTaskCreate();
  const remove = useTaskDelete();
  const busy = command.isPending || steps.isPending || create.isPending;
  const styles = useStyles((theme) => ({
    stack: { gap: 12 },
    chip: {
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.border,
      borderRadius: theme.borderRadii.pill,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 44,
      paddingHorizontal: 16,
    },
    bar: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
      paddingLeft: 20,
      paddingRight: 4,
      paddingVertical: 2,
    },
    field: { flex: 1 },
    send: {
      alignItems: 'center',
      backgroundColor: theme.colors.primary,
      borderRadius: theme.borderRadii.pill,
      height: 40,
      justifyContent: 'center',
      width: 40,
    },
  }));

  const fail = (text: string, error: unknown) =>
    setReply({ type: 'failed', text, message: failureMessage(error) });

  const send = async (text: string, chosenTaskId?: string) => {
    setReply(null);
    try {
      const result = await command.mutateAsync({ text, taskId, chosenTaskId });
      setDraft((current) => (current.trim() === text ? '' : current));
      onChanged?.(result.changes.map((change) => change.task.id));
      if (result.status === 'found' && onFound) {
        onFound(result.reply, result.matches);
        return;
      }
      setReply({ type: 'result', text, result });
    } catch (error) {
      fail(text, error);
    }
  };

  const submit = () => {
    const text = draft.trim();
    if (text && !busy) {
      void send(text);
    }
  };

  const undo = async (shown: CommandReply) => {
    try {
      if (shown.type === 'receipt' && shown.plainTaskId) {
        await remove.mutateAsync(shown.plainTaskId);
      } else {
        const list: TaskStep[] =
          shown.type === 'receipt'
            ? shown.undo
            : shown.type === 'result'
              ? shown.result.changes.map((change) => change.undo).reverse()
              : [];
        await steps.mutateAsync(list);
      }
      setReply(null);
    } catch (error) {
      fail('', error);
    }
  };

  const confirmDelete = async (result: CommandResult) => {
    try {
      const { undo: restore } = await steps.mutateAsync(
        result.deletes.map((task): TaskStep => ({ type: 'delete', id: task.id })),
      );
      const done: CommandReply = {
        type: 'receipt',
        message: 'Deleted.',
        lines: [
          ...result.changes.flatMap(describeChange),
          ...result.deletes.map((task) => ({ what: task.title, from: '', to: 'deleted' })),
        ],
        undo: [...restore, ...result.changes.map((change) => change.undo).reverse()],
      };
      onChanged?.(result.deletes.map((task) => task.id));
      if (taskId && result.deletes.some((task) => task.id === taskId)) {
        onCurrentDeleted?.(done);
        return;
      }
      setReply(done);
    } catch (error) {
      fail('', error);
    }
  };

  const addPlain = async (text: string) => {
    try {
      const task = await create.mutateAsync({
        title: text.slice(0, 120),
        notes: text.length > 120 ? text.slice(0, 2000) : null,
      });
      setDraft('');
      onChanged?.([task.id]);
      setReply({
        type: 'receipt',
        message: 'Added as written.',
        lines: [{ what: task.title, from: '', to: 'added' }],
        undo: [],
        plainTaskId: task.id,
      });
    } catch {
      setReply({ type: 'failed', text, message: 'That didn’t save either. Try again shortly.' });
    }
  };

  const canSubmit = draft.trim().length > 0 && !busy;

  return (
    <View style={styles.stack} testID="task-composer">
      {reply ? (
        <TaskReplyCard
          busy={busy}
          onAddPlain={addPlain}
          onChoose={send}
          onConfirmDelete={confirmDelete}
          onDismiss={() => setReply(null)}
          onUndo={undo}
          reply={reply}
        />
      ) : null}
      {isFocused ? (
        <FadeScrollRow>
          {suggestions.map((suggestion) => (
            <PressableScale
              accessibilityLabel={suggestion}
              key={suggestion}
              onPress={() => {
                setDraft(suggestion);
                input.current?.focus();
              }}
              style={styles.chip}
            >
              <AppText variant="footnote" tone="mutedForeground">
                {suggestion}
              </AppText>
            </PressableScale>
          ))}
        </FadeScrollRow>
      ) : null}
      <Surface radius="pill" shadow={false} style={styles.bar}>
        <View style={styles.field}>
          <TextField
            accessibilityLabel="Tell Hominem what to do"
            autoFocus={autoFocus}
            cursorColor={foreground}
            focusBorder={false}
            maxLength={2000}
            onBlur={() => setIsFocused(false)}
            onChangeText={setDraft}
            onFocus={() => setIsFocused(true)}
            onSubmitEditing={submit}
            placeholder={command.isPending ? 'Working on it…' : placeholder}
            placeholderTextColor={withAlpha(foreground, 0.55)}
            ref={input}
            returnKeyType="send"
            selectionColor={withAlpha(foreground, 0.35)}
            style={{
              borderRadius: 0,
              borderWidth: 0,
              color: foreground,
              fontFamily: fontFamilies.sans,
              fontSize: 16,
              minHeight: 44,
              paddingHorizontal: 0,
              paddingVertical: 2,
            }}
            submitBehavior="submit"
            testID="task-composer-input"
            value={draft}
          />
        </View>
        <Pressable
          accessibilityLabel="Send"
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSubmit }}
          disabled={!canSubmit}
          onPress={submit}
          style={[styles.send, !canSubmit && { opacity: 0.5 }]}
          testID="task-composer-submit"
        >
          <AppIcon name="arrow.up" size={20} tintColor={primaryForeground} />
        </Pressable>
      </Surface>
    </View>
  );
}
