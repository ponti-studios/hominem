import type { ModelsData } from '../../lib/models';
import { Answers } from './answers';
import { Scorecard } from './scorecard';

export function App({ data }: { data: ModelsData }) {
  return (
    <main>
      <header>
        <div className="over">Omiro · Evals · Reply models</div>
        <h1>Model bench</h1>
        <p className="lede">
          <span className="pill">{data.results.length} models</span> answering the app's chat
          checks, {data.trials} times each, with its reasoning settings and reply length.
        </p>
        <p className="note">
          Reply quality is graded by <code>{data.judgeModel}</code> against a checklist. Time and
          cost are for turns that pick tools.
        </p>
      </header>
      <section className="block">
        <div className="section-head">
          <span className="over">01</span>
          <h2>Scores</h2>
        </div>
        <Scorecard results={data.results} />
      </section>
      <Answers data={data} />
    </main>
  );
}
