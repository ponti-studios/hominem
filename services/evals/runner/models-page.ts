export type Score = { passed: number; total: number };

export type ModelResult = {
  id: string;
  name: string;
  reply: Score;
  tools: Score;
  followUps: Score;
  actions: Score;
  toolP50Ms: number | null;
  usdPer1kToolTurns: number;
  errors: number;
};

export type Question = {
  name: string;
  input: string;
  criteria: string[];
  answers: Array<{ model: string; text: string; pass: boolean; reason: string }>;
};

export type ModelsData = {
  judgeModel: string;
  trials: number;
  results: ModelResult[];
  questions: Question[];
};

// Colours and type follow blood-lang.org: near-black, monospace, one red, hatched bars.
const style = `
:root{--ground:#0a0a0a;--panel:#151413;--ink:#f2f2f2;--dim:#8a8a8a;--line:#2c2b2a;--red:#dc1f3a;--hot:#ff4258}
*{box-sizing:border-box}
body{margin:0;background:var(--ground);color:var(--ink);color-scheme:dark;padding:48px clamp(16px,4vw,48px) 96px;
  font:clamp(14px,13px + .15vw,16px)/1.65 'IBM Plex Mono',ui-monospace,SFMono-Regular,Menlo,monospace}
h1{font:400 clamp(44px,8vw,76px)/1 Anton,Impact,sans-serif;color:var(--red);text-transform:uppercase;margin:0 0 16px}
h2{font-size:18px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;margin:64px 0 16px}
p{margin:0;max-width:72ch}.dim{color:var(--dim)}
mark{background:var(--red);color:var(--ground);font-weight:700;text-transform:uppercase;letter-spacing:.04em;padding:1px 4px}
.scroll{overflow-x:auto}
table{border-collapse:collapse;width:100%;min-width:760px}
th{color:var(--dim);font-weight:400;text-align:left}
th,td{padding:10px 20px 10px 0;border-bottom:1px solid var(--line);white-space:nowrap}
.bar{display:block;width:140px;height:14px;background:repeating-linear-gradient(135deg,#333 0 2px,transparent 2px 5px)}
.bar i{display:block;height:100%;background:repeating-linear-gradient(135deg,var(--red) 0 3px,#8f1426 3px 4px)}
.best{color:var(--hot)}
nav{display:flex;flex-wrap:wrap;gap:4px 20px}
button{font:inherit;color:var(--dim);background:none;border:0;border-bottom:1px solid var(--line);padding:4px 0;cursor:pointer;text-transform:uppercase;letter-spacing:.06em}
button[aria-pressed=true]{color:var(--ink);border-bottom:3px solid var(--red)}
button:focus-visible,input:focus-visible,summary:focus-visible{outline:2px solid var(--hot);outline-offset:2px}
label{color:var(--dim);cursor:pointer;margin-right:20px}input{accent-color:var(--red)}
.ask{margin:24px 0;font-size:1.15em}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(min(320px,100%),1fr));align-items:start}
article{background:var(--panel);padding:20px;min-width:0}
article header{display:flex;justify-content:space-between;gap:12px;margin-bottom:12px;text-transform:uppercase;letter-spacing:.05em}
.answer{white-space:pre-wrap;overflow-wrap:anywhere;margin-bottom:16px}
details{margin-top:12px;color:var(--dim)}summary{cursor:pointer}
`;

const script = `
const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const node = document.createElement(tag); if (text != null) node.textContent = text; if (cls) node.className = cls; return node; };
let current = 0;
const liked = new Set();
const columns = [['Reply quality','reply'],['Picks the tool','tools'],['Follow-ups','followUps'],['Saves tasks','actions']];
const rate = (s) => s.total ? s.passed / s.total : 0;
function scores() {
  const head = el('tr');
  head.append(el('th', 'model'), ...columns.map(([label]) => el('th', label)), el('th', 'time'), el('th', 'cost / 1k'), el('th', 'errors'));
  const best = Object.fromEntries(columns.map(([, key]) => [key, Math.max(...data.results.map((r) => rate(r[key])))]));
  const rows = data.results.map((r) => {
    const row = el('tr');
    row.append(el('td', r.name), ...columns.map(([, key]) => {
      const cell = el('td'), bar = el('span', null, 'bar'), fill = el('i');
      fill.style.width = rate(r[key]) * 100 + '%';
      bar.append(fill);
      cell.append(bar, el('span', r[key].passed + '/' + r[key].total, rate(r[key]) === best[key] ? 'best' : 'dim'));
      return cell;
    }), el('td', r.toolP50Ms == null ? '-' : (r.toolP50Ms / 1000).toFixed(1) + ' s'), el('td', '$' + r.usdPer1kToolTurns.toFixed(2)), el('td', r.errors, r.errors ? 'best' : 'dim'));
    return row;
  });
  $('scores').replaceChildren(head, ...rows);
}
const shuffle = (list) => list.map((a, i) => [((i + 3) * 7919 * (current + 5)) % 101, a]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
function answers() {
  const blind = $('blind').checked;
  const question = data.questions[current];
  $('tabs').replaceChildren(...data.questions.map((q, i) => {
    const tab = el('button', q.name);
    tab.setAttribute('aria-pressed', i === current);
    tab.onclick = () => { current = i; answers(); };
    return tab;
  }));
  $('ask').textContent = question.input;
  const list = blind ? shuffle(question.answers) : question.answers;
  $('grid').replaceChildren(...list.map((a, i) => {
    const card = el('article'), head = el('header'), key = current + '|' + a.model;
    const name = data.results.find((r) => r.id === a.model).name;
    const like = el('button', liked.has(key) ? 'liked' : 'like');
    like.setAttribute('aria-pressed', liked.has(key));
    like.onclick = () => { liked.has(key) ? liked.delete(key) : liked.add(key); answers(); };
    head.append(el('strong', blind ? 'Answer ' + String.fromCharCode(65 + i) : name), like);
    const verdict = el('details');
    const summary = el('summary', 'judge: ' + (a.pass ? 'pass' : 'fail'));
    verdict.append(summary, el('p', a.reason));
    card.append(head, el('div', a.text.trim() || '(empty reply)', 'answer'), verdict);
    return card;
  }));
  $('criteria').replaceChildren(...question.criteria.map((c) => el('li', c)));
}
$('blind').onchange = answers;
scores();
answers();
`;

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

export function renderModelsPage(data: ModelsData): string {
  // `<` is escaped so a reply cannot close the script tag.
  const json = JSON.stringify(data).replaceAll('<', '\\u003c');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Reply model benchmarks</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=IBM+Plex+Mono:wght@400;600;700&display=swap">
<style>${style}</style></head><body>
<h1>Model bench</h1>
<p><mark>${data.results.length} models</mark> answering the app's chat checks, ${data.trials} times each, with its reasoning settings and reply length.</p>
<p class="dim">Reply quality is graded by ${escape(data.judgeModel)} against a checklist. Time and cost are for turns that pick tools.</p>
<h2>Scores</h2>
<div class="scroll"><table id="scores"></table></div>
<h2>Answers</h2>
<nav id="tabs"></nav>
<p class="ask" id="ask"></p>
<p><label><input type="checkbox" id="blind"> hide names</label></p>
<details><summary>what the judge looks for</summary><ul id="criteria"></ul></details>
<p>&nbsp;</p>
<div class="grid" id="grid"></div>
<script>const data = ${json};${script}</script>
</body></html>
`;
}
