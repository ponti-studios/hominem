// Checks Linear issue descriptions against the template in AGENTS.md. Needs LINEAR_API_KEY, which
// only needs read access.
//
//   node scripts/check-linear-issue.mjs           the issue in PR_TITLE, as of PR_COMMITTED_AT
//   node scripts/check-linear-issue.mjs --audit   every open or recently finished Hominem issue
import { auditProblems, issueLinks, pullRequestProblems } from './lib/linear-issue.mjs';

// Archived sub-issues still make their parent a group.
const ISSUE_FIELDS = `identifier url description state { type }
  children(first: 1, includeArchived: true) { nodes { id } }
  openChildren: children(
    first: 1
    filter: { state: { type: { in: ["triage", "backlog", "unstarted", "started"] } } }
  ) { nodes { id } }`;

function fail(message) {
  console.error(message);
  process.exit(1);
}

async function linear(query, variables) {
  const key = process.env.LINEAR_API_KEY;
  if (!key) fail('Set LINEAR_API_KEY to a read-only Linear API key.');
  const response = await fetch('https://api.linear.app/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: key },
    body: JSON.stringify({ query, variables }),
  });
  const { data, errors } = await response.json().catch(() => ({}));
  if (!response.ok || errors || !data) fail(`Linear request failed (HTTP ${response.status}).`);
  return data;
}

const toIssue = (node) => ({
  id: node.identifier,
  description: node.description ?? '',
  state: node.state.type,
  isGroup: node.children.nodes.length > 0,
  hasOpenSubIssues: node.openChildren.nodes.length > 0,
  workspace: new URL(node.url).pathname.split('/')[1],
});

async function list(filter) {
  const issues = [];
  let after = null;
  do {
    const { issues: page } = await linear(
      `query($filter: IssueFilter, $after: String) {
        issues(filter: $filter, first: 50, after: $after) {
          pageInfo { hasNextPage endCursor }
          nodes { ${ISSUE_FIELDS} }
        }
      }`,
      { filter, after },
    );
    issues.push(...page.nodes.map(toIssue));
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return issues;
}

/** Which of these issue IDs still exist. Archived ones count, deleted ones don't. */
async function existingIssues(ids) {
  const teams = new Map();
  for (const id of new Set(ids)) {
    const [key, number] = id.split('-');
    teams.set(key, [...(teams.get(key) ?? []), Number(number)]);
  }
  const found = new Set();
  for (const [key, numbers] of teams) {
    for (let start = 0; start < numbers.length; start += 50) {
      const { issues } = await linear(
        `query($filter: IssueFilter) {
          issues(filter: $filter, first: 50, includeArchived: true) {
            nodes { identifier trashed }
          }
        }`,
        {
          filter: {
            team: { key: { eq: key } },
            number: { in: numbers.slice(start, start + 50) },
          },
        },
      );
      for (const node of issues.nodes) if (!node.trashed) found.add(node.identifier);
    }
  }
  return found;
}

async function audit(today) {
  const project = { name: { eq: 'Hominem' } };
  const issues = [
    ...(await list({
      project,
      state: { type: { in: ['triage', 'backlog', 'unstarted', 'started'] } },
    })),
    ...(await list({ project, completedAt: { gt: '-P30D' } })),
  ];
  const links = issues.flatMap((issue) => issueLinks(issue.description));
  const existing = await existingIssues(links.map((link) => link.id));
  const stale = issues
    .map((issue) => ({ id: issue.id, problems: auditProblems(issue, { today, existing }) }))
    .filter(({ problems }) => problems.length > 0);
  for (const { id, problems } of stale) console.log(`${id}\n  ${problems.join('\n  ')}`);
  console.log(`${stale.length} of ${issues.length} issues need attention.`);
  process.exitCode = stale.length > 0 ? 1 : 0;
}

async function pullRequest(today) {
  const { PR_TITLE: title, PR_COMMITTED_AT: committedAt } = process.env;
  const id = /^\[([A-Z]+-\d+)\] /.exec(title ?? '')?.[1];
  if (!id) fail('Start the pull request title with the Linear issue, like "[PON-123] ".');
  if (!committedAt) fail('Set PR_COMMITTED_AT to the latest commit date.');
  const { issue } = await linear(`query($id: String!) { issue(id: $id) { ${ISSUE_FIELDS} } }`, {
    id,
  });
  const problems = pullRequestProblems(toIssue(issue), { committedAt, today });
  if (problems.length > 0) {
    fail(`${id} needs an update:\n  ${problems.join('\n  ')}\nThen re-run this check.`);
  }
  console.log(`${id} is current.`);
}

const today = new Date().toISOString().slice(0, 10);
await (process.argv.includes('--audit') ? audit(today) : pullRequest(today));
