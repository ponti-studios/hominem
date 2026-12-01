// The Linear issue template from AGENTS.md, as rules a script can check. Problems never quote the
// description: the repository is public, so CI logs must not carry issue text.

const MAX_WORDS = 150;
const MAX_NOW_BULLETS = 3;
const AGENT_NOTES = /^(\+\+\+|>>>) Agent notes[ \t]*$/m;
const BULLET = /^\s*[-*] /;
const CHECKBOX = /^\s*[-*] \[[ xX]\] /;
const NOW_HEADING = /^Now \((\d{4}-\d{2}-\d{2})\)$/;
const GOAL_HEADING = /^(\*\*)?Goal(\*\*)?$/;
const REQUIREMENTS = /^## Requirements[ \t]*$/m;
const ISSUE_LINK = /linear\.app\/([\w-]+)\/issue\/([A-Z][A-Z0-9]*-\d+)/g;

/** Splits off the closing "Agent notes" block, which the limits don't apply to. */
function splitNotes(description) {
  const start = AGENT_NOTES.exec(description);
  if (!start) return { body: description, trailing: '' };
  const rest = description.slice(start.index + start[0].length);
  const end = new RegExp(`^${start[1].replaceAll('+', '\\+')}[ \\t]*$`, 'm').exec(rest);
  return {
    body: description.slice(0, start.index),
    trailing: end ? rest.slice(end.index + end[0].length).trim() : '',
  };
}

function parse(body) {
  const [intro, ...parts] = body.split(/^## /m);
  const sections = parts.map((part) => {
    const [heading, ...lines] = part.split('\n');
    return { heading: heading.trim(), lines: lines.filter((line) => line.trim()) };
  });
  return { intro: intro.trim(), sections };
}

function kindOf(heading) {
  if (NOW_HEADING.test(heading)) return 'Now';
  return ['Done when', 'Decisions', 'Requirements', 'Steps to reproduce'].includes(heading)
    ? heading
    : null;
}

/** The words the limit covers. A group's requirements can run as long as they need to. */
function countWords(body, isGroup) {
  return body
    .split(/^(?=## )/m)
    .filter((part) => !(isGroup && REQUIREMENTS.test(part)))
    .join('')
    .replace(/\]\([^)]*\)/g, ']')
    .replace(/<[^>]*>/g, ' issue ')
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

/** The date on the "Now" heading, or null when there is none. */
export function nowDate(description) {
  const { sections } = parse(splitNotes(description ?? '').body);
  return sections.map(({ heading }) => NOW_HEADING.exec(heading)?.[1]).find(Boolean) ?? null;
}

/** What breaks the template. A group is an issue with sub-issues. */
export function templateProblems(description, { isGroup }) {
  const { body, trailing } = splitNotes(description ?? '');
  const { intro, sections } = parse(body);
  const problems = [];
  // A group may give its goal a heading of its own.
  const goalHeading = isGroup && !intro && GOAL_HEADING.test(sections[0]?.heading ?? '');
  if (goalHeading) {
    if (sections[0].lines.length === 0) problems.push('Fill in "Goal".');
  } else if (!intro.startsWith('**Goal:**')) problems.push('Start with "**Goal:**".');
  else if (intro.includes('\n\n')) problems.push('Keep only the goal above the first heading.');
  if (trailing) problems.push('Put "Agent notes" last.');

  const seen = new Set();
  for (const { heading, lines } of goalHeading ? sections.slice(1) : sections) {
    const kind = kindOf(heading);
    if (!kind) {
      problems.push('Remove headings that are not in the template ("Now" needs a date).');
      continue;
    }
    if (seen.has(kind)) problems.push(`Keep one "${kind}" section.`);
    seen.add(kind);
    if (lines.length === 0) problems.push(`Fill in "${kind}" or remove it.`);
    if (isGroup && kind !== 'Decisions' && kind !== 'Requirements') {
      problems.push(`A group issue has no "${kind}" section.`);
    }
    if (!isGroup && kind === 'Requirements') {
      problems.push('Only a group issue has "Requirements".');
    }
    if (kind === 'Now' && lines.filter((line) => BULLET.test(line)).length > MAX_NOW_BULLETS) {
      problems.push(`Keep "Now" to ${MAX_NOW_BULLETS} bullets.`);
    }
    if (kind === 'Done when' && !lines.some((line) => CHECKBOX.test(line))) {
      problems.push('Write "Done when" as checkboxes.');
    }
  }
  if (!isGroup && !seen.has('Done when')) problems.push('Add "Done when".');

  const words = countWords(body, isGroup);
  if (words > MAX_WORDS) {
    problems.push(`Cut ${words - MAX_WORDS} words: the limit above the notes is ${MAX_WORDS}.`);
  }
  return [...new Set(problems)];
}

/** Whether a pull request's issue describes the work as of its latest commit. Dates are UTC. */
export function pullRequestProblems(issue, { committedAt, today }) {
  const problems = templateProblems(issue.description, issue);
  if (issue.isGroup) return [...problems, 'Link a sub-issue, not a group issue.'];
  const date = nowDate(issue.description);
  const committed = new Date(committedAt).toISOString().slice(0, 10);
  const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
  if (!date) problems.push('Add "## Now (YYYY-MM-DD)" saying what is left.');
  else if (date < committed) {
    problems.push(`"Now" is dated ${date}, before the latest commit on ${committed}. Update it.`);
  } else if (date > tomorrow) problems.push(`"Now" is dated ${date}, which is in the future.`);
  return problems;
}

/** The Linear issues a description links to, in any workspace. */
export function issueLinks(description) {
  return [...(description ?? '').matchAll(ISSUE_LINK)].map(([, workspace, id]) => ({
    workspace,
    id,
  }));
}

function linkProblems({ description, workspace }, existing) {
  return issueLinks(description).flatMap((link) => {
    if (link.workspace !== workspace) return [`Links to ${link.id} in another workspace.`];
    return existing.has(link.id) ? [] : [`Links to ${link.id}, which no longer exists.`];
  });
}

function freshnessProblems({ description, state, isGroup }, today) {
  if (state !== 'started' || isGroup) return [];
  const date = nowDate(description);
  if (!date) return ['Started, so add a dated "Now".'];
  const age = Math.floor((Date.parse(today) - Date.parse(date)) / 86_400_000);
  return age > 7 ? [`"Now" is ${age} days old.`] : [];
}

/**
 * Problems for an issue outside a pull request: format, group state, dead links and a "Now" that
 * fell behind. `existing` holds the linked issue IDs that still exist.
 */
export function auditProblems(issue, { today, existing }) {
  if (issue.state === 'completed') {
    return [
      ...(nowDate(issue.description) ? ['Finished, so delete "Now".'] : []),
      ...(issue.hasOpenSubIssues ? ['Finished, but a sub-issue is still open.'] : []),
    ];
  }
  const emptied = issue.isGroup && !issue.hasOpenSubIssues;
  return [
    ...new Set([
      ...templateProblems(issue.description, issue),
      ...(emptied ? ['No sub-issue is open: close the group or add one.'] : []),
      ...freshnessProblems(issue, today),
      ...linkProblems(issue, existing),
    ]),
  ];
}
