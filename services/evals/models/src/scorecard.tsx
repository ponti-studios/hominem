import type { ModelResult, Score } from '../../lib/models';

const COLUMNS = [
  { label: 'Reply quality', key: 'reply' },
  { label: 'Picks the tool', key: 'tools' },
  { label: 'Follow-ups', key: 'followUps' },
  { label: 'Saves tasks', key: 'actions' },
] as const;

type ScoreKey = (typeof COLUMNS)[number]['key'];

export const rateOf = (score: Score): number => (score.total ? score.passed / score.total : 0);

export function Scorecard({ results }: { results: readonly ModelResult[] }) {
  const best: Record<ScoreKey, number> = {
    reply: Math.max(0, ...results.map((result) => rateOf(result.reply))),
    tools: Math.max(0, ...results.map((result) => rateOf(result.tools))),
    followUps: Math.max(0, ...results.map((result) => rateOf(result.followUps))),
    actions: Math.max(0, ...results.map((result) => rateOf(result.actions))),
  };

  return (
    <table id="scores">
      <thead>
        <tr>
          <th>model</th>
          {COLUMNS.map((column) => (
            <th key={column.key}>{column.label}</th>
          ))}
          <th>time</th>
          <th>cost / 1k</th>
          <th>errors</th>
        </tr>
      </thead>
      <tbody>
        {results.map((result) => (
          <tr key={result.id}>
            <td>{result.name}</td>
            {COLUMNS.map(({ key }) => {
              const score = result[key];
              const rate = rateOf(score);
              return (
                <td key={key}>
                  <span className="bar">
                    <i style={{ width: `${rate * 100}%` }} />
                  </span>{' '}
                  <span className={rate === best[key] ? 'best' : 'dim'}>
                    {score.passed}/{score.total}
                  </span>
                </td>
              );
            })}
            <td>{result.toolP50Ms == null ? '-' : `${(result.toolP50Ms / 1000).toFixed(1)} s`}</td>
            <td>{`$${result.usdPer1kToolTurns.toFixed(2)}`}</td>
            <td className={result.errors ? 'best' : 'dim'}>{result.errors}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
