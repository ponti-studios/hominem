import { useMemo, useState } from 'react';

import type { ModelsData, Question } from '../../lib/models';

export type Answer = Question['answers'][number];

export function shuffleAnswers(answers: readonly Answer[], current: number): Answer[] {
  return answers
    .map((answer, index) => [((index + 3) * 7919 * (current + 5)) % 101, answer] as const)
    .sort(([left], [right]) => left - right)
    .map(([, answer]) => answer);
}

export function Answers({ data }: { data: ModelsData }) {
  const [current, setCurrent] = useState(0);
  const [blind, setBlind] = useState(false);
  const [liked, setLiked] = useState<ReadonlySet<string>>(() => new Set());
  const question = data.questions[current];
  const answers = useMemo(() => {
    const list = question?.answers ?? [];
    return blind ? shuffleAnswers(list, current) : list;
  }, [blind, current, question]);
  const names = new Map(data.results.map((result) => [result.id, result.name]));

  const toggleLiked = (key: string) => {
    setLiked((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <section className="block">
      <div className="section-head">
        <span className="over">02</span>
        <h2>Answers</h2>
      </div>
      <nav id="tabs" className="tabs" aria-label="Questions">
        {data.questions.map((item, index) => (
          <button
            key={item.name}
            type="button"
            aria-pressed={index === current}
            onClick={() => setCurrent(index)}
          >
            {item.name}
          </button>
        ))}
      </nav>
      {question ? (
        <>
          <div className="gl">Question</div>
          <p className="ask" id="ask">
            {question.input}
          </p>
          <details className="criteria">
            <summary>What the judge looks for</summary>
            <ul>
              {question.criteria.map((criterion, index) => (
                <li key={`${index}-${criterion}`}>{criterion}</li>
              ))}
            </ul>
          </details>
          <p className="toggle">
            <label>
              <input
                type="checkbox"
                id="blind"
                checked={blind}
                onChange={(event) => setBlind(event.target.checked)}
              />{' '}
              hide names
            </label>
          </p>
          <div className="grid" id="grid">
            {answers.map((answer, index) => {
              const key = `${current}|${answer.model}`;
              const isLiked = liked.has(key);
              return (
                <article key={answer.model}>
                  <header>
                    <strong>
                      {blind
                        ? `Answer ${String.fromCharCode(65 + index)}`
                        : (names.get(answer.model) ?? answer.model)}
                    </strong>
                    <button
                      type="button"
                      className="like"
                      aria-pressed={isLiked}
                      onClick={() => toggleLiked(key)}
                    >
                      {isLiked ? 'liked' : 'like'}
                    </button>
                  </header>
                  <div className="answer">{answer.text.trim() || '(empty reply)'}</div>
                  <details className={`verdict ${answer.pass ? 'pass' : 'fail'}`}>
                    <summary>{`judge: ${answer.pass ? 'pass' : 'fail'}`}</summary>
                    <p>{answer.reason}</p>
                  </details>
                </article>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <div className="gl">Question</div>
          <p className="ask" id="ask">
            No benchmark questions were recorded for this run.
          </p>
          <div className="grid" id="grid" />
        </>
      )}
    </section>
  );
}
