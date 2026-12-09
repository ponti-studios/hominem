import { describeChange, failureMessage, type ChangeLine } from '@hominem/rpc/task-change';
import type { TasksCommandOutput, TaskStep } from '@hominem/rpc/types';
import { ScrollArea } from '@ponti-studios/ui/layout';
import { ArrowUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { useTaskCommand, useTaskSteps } from '~/hooks/use-task-command';
import { useCreateTask } from '~/hooks/use-tasks';

type Result = TasksCommandOutput;

/** What the card above the box is showing. */
export type ComposerReply =
  | { type: 'result'; text: string; result: Result }
  | { type: 'receipt'; message: string; lines: ChangeLine[]; undo: TaskStep[] }
  | { type: 'failed'; text: string; message: string };

function receipt(message: string, lines: ChangeLine[], undo: TaskStep[]): ComposerReply {
  return { type: 'receipt', message, lines, undo };
}

/** A receipt handed over by the screen that was just left, shown once. */
export function useCarriedReply() {
  const location = useLocation();
  const navigate = useNavigate();
  const state: { reply?: ComposerReply } | null = location.state;
  const [reply] = useState(state?.reply);

  // Cleared so going back or reloading doesn't offer a stale Undo.
  useEffect(() => {
    if (state?.reply) {
      navigate(location, { replace: true, state: null, preventScrollReset: true });
    }
  }, [location, navigate, state]);

  return reply;
}

function CardButton({
  primary,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      className={
        primary
          ? 'focus-visible:outline-ring min-h-11 rounded-full bg-background px-5 text-sm font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50'
          : 'focus-visible:outline-ring min-h-11 rounded-full border border-background/40 px-5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50'
      }
      type="button"
      {...props}
    />
  );
}

function Lines({ lines }: { lines: ChangeLine[] }) {
  return (
    <ul className="max-h-48 overflow-y-auto">
      {lines.map((line) => (
        <li
          className="flex flex-wrap gap-x-3 gap-y-1 border-t border-background/20 py-2 text-sm first:border-t-0"
          key={`${line.what}${line.to}`}
        >
          <span className="min-w-0 flex-[1_1_12rem] break-words">{line.what}</span>
          {line.from ? <span className="line-through opacity-60">{line.from}</span> : null}
          <span className="font-medium">{line.to}</span>
        </li>
      ))}
    </ul>
  );
}

interface TaskComposerProps {
  /** Set on a single task's screen: sentences are about this task. */
  taskId?: string;
  placeholder: string;
  suggestions: string[];
  /** A receipt carried over from the screen that was just left. */
  initialReply?: ComposerReply;
  /** A question about the list was answered; show these. */
  onFound?: (reply: string, matches: Result['matches']) => void;
  onChanged?: (taskIds: string[]) => void;
  /** This screen's task is gone. */
  onCurrentDeleted?: (reply: ComposerReply) => void;
}

export function TaskComposer({
  taskId,
  placeholder,
  suggestions,
  initialReply,
  onFound,
  onChanged,
  onCurrentDeleted,
}: TaskComposerProps) {
  const [draft, setDraft] = useState('');
  const [reply, setReply] = useState<ComposerReply | null>(initialReply ?? null);
  const [inUse, setInUse] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const command = useTaskCommand();
  const steps = useTaskSteps();
  const createTask = useCreateTask();
  const busy = command.isPending || steps.isPending || createTask.isPending;

  async function send(text: string, chosenTaskId?: string) {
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
      setReply({ type: 'failed', text, message: failureMessage(error) });
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (text && !busy) send(text);
  }

  function fill(suggestion: string) {
    setDraft(suggestion);
    input.current?.focus();
  }

  async function run(list: TaskStep[], then: (undo: TaskStep[]) => void, text: string) {
    try {
      then((await steps.mutateAsync(list)).undo);
    } catch (error) {
      setReply({ type: 'failed', text, message: failureMessage(error) });
    }
  }

  function confirmDelete(result: Result) {
    const deletes = result.deletes.map((task): TaskStep => ({ type: 'delete', id: task.id }));
    run(
      deletes,
      (undo) => {
        const done = receipt(
          'Deleted.',
          [
            ...result.changes.flatMap(describeChange),
            ...result.deletes.map((task) => ({ what: task.title, from: '', to: 'deleted' })),
          ],
          // Newest first, so the deletes come back before earlier edits are reversed.
          [...undo, ...result.changes.map((change) => change.undo).reverse()],
        );
        // So a list of found tasks doesn't keep showing the ones that just went.
        onChanged?.(result.deletes.map((task) => task.id));
        if (taskId && result.deletes.some((task) => task.id === taskId)) {
          onCurrentDeleted?.(done);
        }
        setReply(done);
      },
      '',
    );
  }

  /** The model couldn't help, so what they typed becomes the title. */
  async function addPlain(text: string) {
    try {
      const task = await createTask.mutateAsync({
        title: text.slice(0, 120),
        description: text.length > 120 ? text.slice(0, 2000) : undefined,
        artifactType: 'task',
        parentTaskId: taskId,
      });
      setDraft('');
      onChanged?.([task.id]);
      setReply(
        receipt(
          'Added as written.',
          [{ what: task.title, from: '', to: 'added' }],
          [{ type: 'delete', id: task.id }],
        ),
      );
    } catch {
      setReply({ type: 'failed', text, message: 'That didn’t save either. Try again shortly.' });
    }
  }

  function card() {
    if (!reply) return null;
    const dismiss = () => setReply(null);

    if (reply.type === 'failed') {
      return (
        <>
          <p>{reply.message}</p>
          <div className="flex flex-wrap gap-2">
            {reply.text ? (
              <CardButton disabled={busy} onClick={() => addPlain(reply.text)} primary>
                Add as a plain task
              </CardButton>
            ) : null}
            <CardButton onClick={dismiss}>Okay</CardButton>
          </div>
        </>
      );
    }

    if (reply.type === 'receipt') {
      return (
        <>
          <p>{reply.message}</p>
          <Lines lines={reply.lines} />
          <div className="flex flex-wrap gap-2">
            {reply.undo.length > 0 ? (
              <CardButton disabled={busy} onClick={() => run(reply.undo, () => setReply(null), '')}>
                Undo
              </CardButton>
            ) : null}
            <CardButton onClick={dismiss}>Okay</CardButton>
          </div>
        </>
      );
    }

    const { result, text } = reply;
    const undo = result.changes.map((change) => change.undo).reverse();
    const asking = result.deletes.length > 0;
    return (
      <>
        {/* A delete with nothing else done is just the question: the model tends to word it
            as already happening. */}
        {asking && result.changes.length === 0 ? null : <p>{result.reply}</p>}
        {result.changes.length > 0 ? (
          <Lines lines={result.changes.flatMap(describeChange)} />
        ) : null}
        {result.matches.length > 0 ? (
          <Lines lines={result.matches.map((task) => ({ what: task.title, from: '', to: '' }))} />
        ) : null}
        {result.deletes.map((task) => (
          <p className="text-sm font-medium" key={task.id}>
            Delete “{task.title}”
            {task.subtaskCount > 0
              ? ` and its ${task.subtaskCount} ${task.subtaskCount === 1 ? 'sub-task' : 'sub-tasks'}`
              : ''}
            ?
          </p>
        ))}
        <div className="flex flex-wrap gap-2">
          {asking ? (
            <CardButton disabled={busy} onClick={() => confirmDelete(result)} primary>
              Delete
            </CardButton>
          ) : null}
          {result.choices.map((choice) => (
            <CardButton
              disabled={busy}
              key={choice.id}
              onClick={() => send(text, choice.id)}
              primary
            >
              {choice.title}
            </CardButton>
          ))}
          {undo.length > 0 ? (
            <CardButton disabled={busy} onClick={() => run(undo, () => setReply(null), '')}>
              Undo
            </CardButton>
          ) : null}
          <CardButton onClick={dismiss}>
            {asking ? 'Keep it' : result.choices.length > 0 ? 'Never mind' : 'Okay'}
          </CardButton>
        </div>
      </>
    );
  }

  // Ideas only help someone about to type; otherwise they cost a row of the screen.
  const showSuggestions = inUse && !draft && suggestions.length > 0;

  return (
    // Glued to the top of the floating dock (58px pill + its bottom inset + a 12px gap).
    // The negative margin cancels the page's bottom padding, so it sits at
    // the same spot whether the list is short or long.
    <div
      className="sticky bottom-[calc(max(0.5rem,env(safe-area-inset-bottom))+4.375rem)] z-10 mt-auto -mb-[calc(7rem-max(0.5rem,env(safe-area-inset-bottom))-4.375rem)] flex flex-col gap-3 pt-6 sm:-mb-[calc(8rem-max(0.5rem,env(safe-area-inset-bottom))-4.375rem)]"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setInUse(false);
      }}
      onFocus={() => setInUse(true)}
    >
      <div aria-live="polite">
        {reply ? (
          <div className="flex flex-col gap-3 rounded-3xl bg-foreground p-5 text-background shadow-lg">
            {card()}
          </div>
        ) : null}
      </div>

      {showSuggestions ? (
        <ScrollArea aria-label="Suggestions" role="group">
          {suggestions.map((suggestion) => (
            <button
              className="focus-visible:outline-ring mr-2 min-h-11 shrink-0 rounded-full border border-border bg-card px-4 text-[13px] whitespace-nowrap text-muted-foreground focus-visible:-outline-offset-2 focus-visible:outline-2"
              key={suggestion}
              onClick={() => fill(suggestion)}
              // Pressing a chip must not blur the box, or the row goes before the click lands.
              onMouseDown={(event) => event.preventDefault()}
              type="button"
            >
              {suggestion}
            </button>
          ))}
        </ScrollArea>
      ) : null}

      <form
        className="flex items-center gap-2 rounded-full border border-border bg-card py-1.5 pr-1.5 pl-5 shadow-lg focus-within:border-ring"
        onSubmit={submit}
      >
        <input
          aria-label="Tell Hominem what to do"
          className="min-h-11 min-w-0 flex-1 bg-transparent text-base outline-none"
          maxLength={2000}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={command.isPending ? 'Working on it…' : placeholder}
          ref={input}
          value={draft}
        />
        <button
          aria-label="Send"
          className="focus-visible:outline-ring flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50"
          disabled={busy || !draft.trim()}
          type="submit"
        >
          <ArrowUp aria-hidden className="size-5" />
        </button>
      </form>
    </div>
  );
}
