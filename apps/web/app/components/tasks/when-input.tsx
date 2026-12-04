import { Input, Label } from '@ponti-studios/ui/forms';
import { Button } from '@ponti-studios/ui/primitives';
import { Sparkles } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import type { TaskFormDraft, TaskFormPatch } from '~/hooks/use-task-form-draft';
import { useTaskWhenParser, mapParsedBlockToDraftPatch } from '~/hooks/use-task-when-parser';

function DateTimeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        onChange={(event) => onChange(event.target.value)}
        type="datetime-local"
        value={value}
      />
    </div>
  );
}

export function WhenInput({
  dueAt,
  scheduledStartAt,
  scheduledEndAt,
  setField,
  applyParsedWhen,
}: {
  dueAt: TaskFormDraft['dueAt'];
  scheduledStartAt: TaskFormDraft['scheduledStartAt'];
  scheduledEndAt: TaskFormDraft['scheduledEndAt'];
  setField: <K extends keyof TaskFormDraft>(field: K, value: TaskFormDraft[K]) => void;
  applyParsedWhen: (patch: TaskFormPatch) => void;
}) {
  const parser = useTaskWhenParser();
  const lastParsed = useRef('');
  const pendingText = useRef<string | null>(null);
  const phraseId = useId();
  const [whenText, setWhenText] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  async function parse() {
    const text = whenText.trim();
    if (!text || text === lastParsed.current || pendingText.current === text) return;
    pendingText.current = text;
    setMessage(null);
    try {
      const result = await parser.mutateAsync(text);
      if (whenText.trim() !== text) return;
      const mapped = mapParsedBlockToDraftPatch(result.block);
      applyParsedWhen(mapped.patch);
      setMessage(mapped.note ?? 'Updated the schedule from that phrase.');
      lastParsed.current = text;
    } catch {
      if (whenText.trim() !== text) return;
      setMessage("Couldn't parse that — try rephrasing or set the date and time below.");
    } finally {
      pendingText.current = null;
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Label className="sr-only" htmlFor={phraseId}>
            Describe when
          </Label>
          <Input
            id={phraseId}
            onBlur={() => {
              void parse();
            }}
            onChange={(event) => setWhenText(event.target.value)}
            placeholder="Tomorrow at 2pm for an hour"
            value={whenText}
          />
        </div>
        <Button
          disabled={parser.isPending || !whenText.trim()}
          isLoading={parser.isPending}
          onClick={() => {
            void parse();
          }}
          type="button"
          variant="secondary"
        >
          {parser.isPending ? null : <Sparkles aria-hidden />}
          Parse
        </Button>
      </div>
      {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}
      <div className="grid grid-cols-2 gap-3">
        <DateTimeField label="Due" onChange={(value) => setField('dueAt', value)} value={dueAt} />
        <DateTimeField
          label="Start"
          onChange={(value) => setField('scheduledStartAt', value)}
          value={scheduledStartAt}
        />
      </div>
      <DateTimeField
        label="End"
        onChange={(value) => setField('scheduledEndAt', value)}
        value={scheduledEndAt}
      />
    </div>
  );
}
