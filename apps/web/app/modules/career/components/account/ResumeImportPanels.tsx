import { Collapsible } from '@base-ui/react/collapsible';
import { List } from '@ponti-studios/ui/data-display';
import { Meter, PanelState } from '@ponti-studios/ui/feedback';
import { type DropZoneProps, DropZone } from '@ponti-studios/ui/forms';
import { SectionCard } from '@ponti-studios/ui/layout';
import { Button, buttonVariants } from '@ponti-studios/ui/primitives';
import { ChevronDown, FileTextIcon, Loader2Icon, RefreshCwIcon } from 'lucide-react';
import { useMemo } from 'react';

import { DeleteButton } from '~/components/design/delete-button';
import { cn } from '~/lib/utils';
import type { AccountDocumentFile } from '~/modules/career/lib/account/types';
import { RESUME_STAGE_INFO } from '~/modules/career/lib/resume-import/stages';
import type {
  ResumeAnalysisStage,
  ResumeImportDiff,
  ResumeListItemChange,
  ResumeScalarFieldChange,
} from '~/modules/career/lib/resume-import/types';

import { groupListChanges, groupScalarChanges, scalarKey } from './resume-import.reducer';

export type DropZoneStatus = DropZoneProps['status'];

const GROUP_LABELS: Record<ResumeListItemChange['group'], string> = {
  workExperience: 'Work experience',
  skills: 'Skills',
  projects: 'Projects',
};

const SCALAR_GROUP_LABELS: Record<ResumeScalarFieldChange['group'], string> = {
  basics: 'Basic info',
  social: 'Social links',
};

function formatBytes(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

interface ResumeUploadPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedFile: File | null;
  dropzoneStatus: DropZoneStatus;
  dropzoneError: string | null;
  onFiles: (files: File[]) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

export function ResumeUploadPanel({
  open,
  onOpenChange,
  selectedFile,
  dropzoneStatus,
  dropzoneError,
  onFiles,
  onSubmit,
  onCancel,
}: ResumeUploadPanelProps) {
  return (
    <Collapsible.Root open={open} onOpenChange={onOpenChange}>
      <Collapsible.Trigger
        className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-2')}
      >
        <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} />
        Upload new resume
      </Collapsible.Trigger>
      <Collapsible.Panel className="animate-accordion-down overflow-hidden">
        <div className="pt-4">
          <DropZone
            status={dropzoneStatus}
            file={selectedFile ? { name: selectedFile.name, size: selectedFile.size } : null}
            error={dropzoneError}
            accept=".pdf,application/pdf"
            emptyLabel={
              <>
                Drop a resume here, or <span className="text-primary font-medium">browse</span>
              </>
            }
            emptyHint="PDF only · max 10MB"
            busyLabel="Starting analysis"
            submitLabel="Analyze resume"
            retryLabel="Try again"
            cancelLabel="Cancel"
            onFiles={onFiles}
            onSubmit={onSubmit}
            onRetry={onSubmit}
            onCancel={onCancel}
          />
        </div>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}

export function ResumeAnalysisProgress({ stage }: { stage: ResumeAnalysisStage }) {
  const stageInfo = RESUME_STAGE_INFO[stage];
  return (
    <div className="rounded-2xl bg-muted p-4">
      <div className="flex items-center gap-2">
        <Loader2Icon className="size-4 animate-spin text-foreground" />
        <p className="text-[13px] text-foreground">{stageInfo.label}</p>
      </div>
      <Meter
        label="Analysis progress"
        valueLabel={`${stageInfo.percent}%`}
        percent={stageInfo.percent}
      />
    </div>
  );
}

export function ResumeErrorPanel({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <PanelState
      title="Resume analysis failed"
      description={message}
      action={
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>
          Try again
        </Button>
      }
    />
  );
}

function ScalarChangeGroup({
  group,
  changes,
  selectedKeys,
  disabled,
  onToggle,
}: {
  group: ResumeScalarFieldChange['group'];
  changes: ResumeScalarFieldChange[];
  selectedKeys: Set<string>;
  disabled: boolean;
  onToggle: (key: string, checked: boolean) => void;
}) {
  return (
    <div className="mt-4">
      <p className="mb-2 font-mono text-[11px] tracking-[0.16em] text-muted-foreground uppercase">
        {SCALAR_GROUP_LABELS[group]}
      </p>
      <ul className="flex flex-col gap-2">
        {changes.map((change) => {
          const key = scalarKey(change);
          return (
            <li key={key} className="flex items-start gap-2">
              <input
                type="checkbox"
                id={`scalar-${key}`}
                className="mt-1 size-4 accent-primary"
                checked={selectedKeys.has(key)}
                disabled={disabled}
                onChange={(event) => onToggle(key, event.target.checked)}
              />
              <label htmlFor={`scalar-${key}`} className="flex-1 text-sm">
                <span className="font-medium text-foreground">{change.label}: </span>
                <span className="text-muted-foreground line-through">
                  {String(change.current ?? '—')}
                </span>{' '}
                <span className="text-foreground">→ {String(change.proposed ?? '—')}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ListChangeGroup({
  group,
  items,
  selectedKeys,
  disabled,
  onToggle,
}: {
  group: ResumeListItemChange['group'];
  items: ResumeListItemChange[];
  selectedKeys: Set<string>;
  disabled: boolean;
  onToggle: (key: string, checked: boolean) => void;
}) {
  return (
    <div className="mt-4">
      <p className="mb-2 font-mono text-[11px] tracking-[0.16em] text-muted-foreground uppercase">
        {GROUP_LABELS[group]}
      </p>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.key} className="flex items-start gap-2">
            <input
              type="checkbox"
              id={`list-${item.key}`}
              className="mt-1 size-4 accent-primary"
              checked={selectedKeys.has(item.key)}
              disabled={disabled}
              onChange={(event) => onToggle(item.key, event.target.checked)}
            />
            <label htmlFor={`list-${item.key}`} className="flex-1 text-sm text-foreground">
              {item.summary}
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface ResumeReviewPanelProps {
  isApplying: boolean;
  diff: ResumeImportDiff;
  applyError: string | null;
  selectedScalarKeys: Set<string>;
  selectedListKeys: Set<string>;
  onToggleScalar: (key: string, checked: boolean) => void;
  onToggleListKey: (key: string, checked: boolean) => void;
  onApply: () => void;
  onDiscard: () => void;
}

export function ResumeReviewPanel({
  isApplying,
  diff,
  applyError,
  selectedScalarKeys,
  selectedListKeys,
  onToggleScalar,
  onToggleListKey,
  onApply,
  onDiscard,
}: ResumeReviewPanelProps) {
  const groupedScalarChanges = useMemo(() => groupScalarChanges(diff.scalarChanges), [diff]);
  const groupedListChanges = useMemo(() => groupListChanges(diff.listChanges), [diff]);
  const selectionCount = selectedScalarKeys.size + selectedListKeys.size;

  return (
    <div className="hairline rounded-2xl bg-muted/50 p-5">
      <div className="mb-4">
        <h3 className="text-[15px] font-semibold text-foreground">Review changes</h3>
        <p className="mt-1 text-[13px] text-muted-foreground">
          Choose which updates from your resume to apply. Nothing changes until you apply.
        </p>
      </div>

      {applyError ? (
        <p className="text-sm text-destructive-text" role="alert">
          {applyError}
        </p>
      ) : null}

      {diff.scalarChanges.length === 0 && diff.listChanges.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nothing new was found — your profile already matches this resume.
        </p>
      ) : null}

      {Array.from(groupedScalarChanges.entries()).map(([group, changes]) => (
        <ScalarChangeGroup
          key={group}
          group={group}
          changes={changes}
          selectedKeys={selectedScalarKeys}
          disabled={isApplying}
          onToggle={onToggleScalar}
        />
      ))}

      {Array.from(groupedListChanges.entries()).map(([group, items]) => (
        <ListChangeGroup
          key={group}
          group={group}
          items={items}
          selectedKeys={selectedListKeys}
          disabled={isApplying}
          onToggle={onToggleListKey}
        />
      ))}

      <div className="flex items-center gap-2 pt-4">
        <Button
          type="button"
          size="sm"
          disabled={selectionCount === 0 || isApplying}
          isLoading={isApplying}
          loadingLabel="Applying..."
          onClick={onApply}
        >
          Apply selected updates
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDiscard} disabled={isApplying}>
          Discard
        </Button>
      </div>
    </div>
  );
}

interface UploadedResumesListProps {
  documents: AccountDocumentFile[];
  docError: string | null;
  busyDocId: string | null;
  canConvert: boolean;
  onConvert: (fileId: string) => void;
  onDelete: (doc: AccountDocumentFile) => void;
}

export function UploadedResumesList({
  documents,
  docError,
  busyDocId,
  canConvert,
  onConvert,
  onDelete,
}: UploadedResumesListProps) {
  return (
    <div className="mt-4">
      <p className="mb-2 font-mono text-[11px] tracking-[0.16em] text-muted-foreground uppercase">
        Uploaded resumes
      </p>
      {docError ? (
        <p className="text-sm text-destructive-text" role="alert">
          {docError}
        </p>
      ) : null}
      <SectionCard>
        <List.Items ariaLabel="Uploaded resumes">
          {documents.map((doc) => {
            const isBusy = busyDocId === doc.id;
            return (
              <li
                key={doc.id}
                className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <FileTextIcon
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {doc.displayName}
                    </p>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {formatBytes(doc.size)}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isBusy || !canConvert}
                    onClick={() => onConvert(doc.id)}
                  >
                    <RefreshCwIcon className="size-4" />
                    Convert
                  </Button>
                  <DeleteButton
                    itemName={doc.displayName}
                    label="Delete"
                    variant="ghost"
                    hiddenFields={{ id: doc.id }}
                    onConfirm={() => onDelete(doc)}
                  />
                </div>
              </li>
            );
          })}
        </List.Items>
      </SectionCard>
    </div>
  );
}
