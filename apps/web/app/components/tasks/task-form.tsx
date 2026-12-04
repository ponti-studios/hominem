import type { Task, TasksCreateInput, TasksUpdateInput } from '@hominem/rpc/types';
import { Input, Label, Textarea, TextField } from '@ponti-studios/ui/forms';
import { Button } from '@ponti-studios/ui/primitives';
import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '~/components/ui/collapsible';
import {
  hasDetails,
  useTaskFormDraft,
  validateTaskDraft,
  type TaskFormDraft,
} from '~/hooks/use-task-form-draft';
import { cn } from '~/lib/utils';

import { DurationPicker } from './duration-picker';
import { PriorityPicker } from './priority-picker';
import { WhenInput } from './when-input';

interface TaskFormBase {
  initialTask?: Task;
  variant?: 'compact' | 'spacious';
  submitLabel: string;
  pending?: boolean;
  serverError?: string | null;
  hideSubmitUntilDirty?: boolean;
  showPreview?: (draft: TaskFormDraft) => React.ReactNode;
}

type TaskFormProps =
  | (TaskFormBase & { mode: 'create'; onSubmit: (input: TasksCreateInput) => void })
  | (TaskFormBase & { mode: 'edit'; onSubmit: (input: TasksUpdateInput) => void });

function FieldLabel({
  htmlFor,
  children,
  hint,
}: {
  htmlFor: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <Label className="flex items-baseline gap-1.5" htmlFor={htmlFor}>
      {children}
      {hint ? <span className="text-xs font-normal text-muted-foreground">{hint}</span> : null}
    </Label>
  );
}

/**
 * The single owner of task form state. Accordion open/closed is local UI
 * state (`useState` + `onOpenChange`) — never form data — so toggling it
 * can't dirty the draft, clobber parse metadata, or get wiped by refetches.
 */
export function TaskForm(props: TaskFormProps) {
  const {
    initialTask,
    mode,
    variant = 'compact',
    submitLabel,
    pending = false,
    serverError = null,
    hideSubmitUntilDirty = false,
    showPreview,
    onSubmit,
  } = props;
  const form = useTaskFormDraft(initialTask);
  const { draft, setField, applyParsedWhen, isDirty } = form;
  const [detailsOpen, setDetailsOpen] = useState(() =>
    initialTask ? hasDetails(initialTask) : false,
  );
  const [formError, setFormError] = useState<string | null>(null);
  const descriptionId = useId();
  const locationId = useId();
  const spacing = variant === 'spacious' ? 'space-y-6' : 'space-y-4';

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const error = validateTaskDraft(draft);
    setFormError(error);
    if (error) return;
    if (mode === 'create') {
      onSubmit(form.toCreateInput());
    } else {
      onSubmit(form.toUpdateInput());
    }
  }

  const showSubmit = hideSubmitUntilDirty ? isDirty : true;

  return (
    <form className={spacing} noValidate onSubmit={handleSubmit}>
      <TextField
        autoFocus={mode === 'create'}
        label="Title"
        onChange={(event) => setField('title', event.target.value)}
        placeholder="Call the plumber"
        required
        value={draft.title}
      />

      <div className="flex flex-col gap-1.5">
        <FieldLabel hint="optional" htmlFor={descriptionId}>
          Description
        </FieldLabel>
        <Textarea
          id={descriptionId}
          onChange={(event) => setField('description', event.target.value)}
          rows={variant === 'spacious' ? 4 : 3}
          value={draft.description}
        />
      </div>

      <Collapsible onOpenChange={setDetailsOpen} open={detailsOpen}>
        <CollapsibleTrigger asChild>
          <button
            className="flex w-full items-center justify-between rounded-xl border border-dashed border-control-border px-3 py-2.5 text-left text-sm font-medium text-foreground transition-colors hover:border-primary hover:bg-muted/40"
            type="button"
          >
            <span>{detailsOpen ? 'Hide details' : 'Add details'}</span>
            <ChevronDown
              aria-hidden
              className={cn(
                'size-4 text-muted-foreground transition-transform',
                detailsOpen && 'rotate-180',
              )}
            />
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
          <div className="space-y-5 pt-4">
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium text-foreground">Priority</legend>
              <PriorityPicker
                onChange={(value) => setField('priority', value)}
                value={draft.priority}
              />
            </fieldset>
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium text-foreground">When</legend>
              <WhenInput
                applyParsedWhen={applyParsedWhen}
                dueAt={draft.dueAt}
                scheduledEndAt={draft.scheduledEndAt}
                scheduledStartAt={draft.scheduledStartAt}
                setField={setField}
              />
            </fieldset>
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium text-foreground">Duration</legend>
              <DurationPicker
                onChange={(value) => setField('durationMinutes', value)}
                value={draft.durationMinutes}
              />
            </fieldset>
            <div className="flex flex-col gap-1.5">
              <FieldLabel hint="optional" htmlFor={locationId}>
                Location
              </FieldLabel>
              <Input
                id={locationId}
                onChange={(event) => setField('location', event.target.value)}
                placeholder="Where it happens"
                value={draft.location}
              />
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>

      {showPreview ? showPreview(draft) : null}
      {formError ? (
        <p className="text-sm text-destructive-text" role="alert">
          {formError}
        </p>
      ) : null}
      {serverError ? (
        <p className="text-sm text-destructive-text" role="alert">
          {serverError}
        </p>
      ) : null}

      {showSubmit ? (
        <div className="flex justify-end">
          <Button
            disabled={pending || !draft.title.trim()}
            isLoading={pending}
            type="submit"
            variant="default"
          >
            {submitLabel}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
