// What streaming one reply costs web in markdown work: the chat route re-renders the whole reply
// through remark-gfm and rehype-highlight on every delta. Server-renders with the same plugins, so
// it measures parse and highlight, not DOM updates.
//
//   node apps/web/bench/chat-markdown.mjs
import { realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const web = createRequire(new URL('../package.json', import.meta.url));
const assistant = createRequire(
  realpathSync(
    new URL('../node_modules/@assistant-ui/react-markdown/package.json', import.meta.url),
  ),
);
const load = async (require, name) => (await import(pathToFileURL(require.resolve(name)))).default;

const React = await load(web, 'react');
const { renderToString } = await load(web, 'react-dom/server');
const Markdown = await load(assistant, 'react-markdown');
const gfm = await load(web, 'remark-gfm');
const highlight = await load(web, 'rehype-highlight');

const section = `## Plan

Here is **what changed** and why it matters, with a [link](https://example.com).

- first item with \`inline code\`
- second item

| name | total |
| --- | --- |
| rent | 1200 |

\`\`\`ts
export function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}
\`\`\`

`;

const render = (text) =>
  renderToString(
    React.createElement(Markdown, { remarkPlugins: [gfm], rehypePlugins: [highlight] }, text),
  );
const DELTA_CHARS = 16;

for (let i = 0; i < 300; i++) render(section);

const rows = [1, 2, 4, 8].map((kb) => {
  const reply = section.repeat(Math.ceil((kb * 1024) / section.length)).slice(0, kb * 1024);
  let slowest = 0;
  const startedAt = performance.now();
  for (let end = DELTA_CHARS; end <= reply.length; end += DELTA_CHARS) {
    const from = performance.now();
    render(reply.slice(0, end));
    slowest = Math.max(slowest, performance.now() - from);
  }
  return {
    replyKB: kb,
    deltas: Math.floor(reply.length / DELTA_CHARS),
    totalMs: Math.round(performance.now() - startedAt),
    slowestRenderMs: Number(slowest.toFixed(1)),
  };
});
console.table(rows);
if (process.env.BENCH_OUT) writeFileSync(process.env.BENCH_OUT, JSON.stringify(rows));
