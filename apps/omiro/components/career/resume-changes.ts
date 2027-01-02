import type { ResumeDiff } from '~/services/career/resume-analysis';

export interface ResumeChange {
  id: string;
  kind: 'list' | 'scalar';
  label: string | null;
  old: string | null;
  value: string;
}

const show = (value: string | boolean | null) =>
  typeof value === 'boolean' ? (value ? 'Yes' : 'No') : value?.trim() || null;

const scalars = (diff: ResumeDiff, group: ResumeDiff['scalarChanges'][number]['group']) =>
  diff.scalarChanges
    .filter((change) => change.group === group)
    .map(({ current, field, label, proposed }): ResumeChange => ({
      // The import route names a field by its group and name.
      id: `${group}.${field}`,
      kind: 'scalar',
      label,
      old: show(current),
      value: show(proposed) ?? 'Removed',
    }));

const items = (diff: ResumeDiff, group: ResumeDiff['listChanges'][number]['group']) =>
  diff.listChanges
    .filter((change) => change.group === group)
    .map(({ key, summary }): ResumeChange => ({
      id: key,
      kind: 'list',
      label: null,
      old: null,
      value: summary,
    }));

/** The proposed changes in reading order, without the groups that have none. */
export function changeGroups(diff: ResumeDiff) {
  return [
    { changes: scalars(diff, 'basics'), title: 'Basics' },
    { changes: scalars(diff, 'social'), title: 'Links' },
    { changes: items(diff, 'workExperience'), title: 'Work' },
    { changes: items(diff, 'skills'), title: 'Skills' },
    { changes: items(diff, 'projects'), title: 'Projects' },
  ].filter(({ changes }) => changes.length > 0);
}

export function formatFileSize(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
