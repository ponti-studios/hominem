import type { ModelsData } from '../../lib/models';
import { Answers } from './answers';
import { Scorecard } from './scorecard';

export function App({ data }: { data: ModelsData }) {
  return (
    <>
      <h1>Model bench</h1>
      <p>
        <mark>{data.results.length} models</mark> answering the app's chat checks, {data.trials}{' '}
        times each, with its reasoning settings and reply length.
      </p>
      <p className="dim">
        Reply quality is graded by {data.judgeModel} against a checklist. Time and cost are for
        turns that pick tools.
      </p>
      <h2>Scores</h2>
      <div className="scroll">
        <Scorecard results={data.results} />
      </div>
      <h2>Answers</h2>
      <Answers data={data} />
    </>
  );
}
