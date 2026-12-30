// What streaming one reply costs web in markdown work, through remark-gfm and rehype-highlight:
// `totalMs` re-renders the whole reply on every delta, `blocksTotalMs` renders only the blocks
// that changed, as the chat route does. Server-renders, so it leaves out DOM updates.
//
//   node apps/web/bench/chat-markdown.mjs
import { realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const { splitMarkdownBlocks } = await import('../app/lib/markdown-blocks.ts');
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
  const reply = Array.from({ length: Math.ceil((kb * 1024) / section.length) }, (_, n) =>
    section.replaceAll('Plan', `Plan ${n}`).replaceAll('sum', `sum${n}`),
  )
    .join('')
    .slice(0, kb * 1024);
  let slowest = 0;
  const startedAt = performance.now();
  for (let end = DELTA_CHARS; end <= reply.length; end += DELTA_CHARS) {
    const from = performance.now();
    render(reply.slice(0, end));
    slowest = Math.max(slowest, performance.now() - from);
  }
  const totalMs = Math.round(performance.now() - startedAt);
  const rendered = new Set();
  const blocksStartedAt = performance.now();
  for (let end = DELTA_CHARS; end <= reply.length; end += DELTA_CHARS) {
    for (const block of splitMarkdownBlocks(reply.slice(0, end))) {
      if (rendered.has(block)) continue;
      render(block);
      rendered.add(block);
    }
  }
  const blocksTotalMs = Math.round(performance.now() - blocksStartedAt);
  return {
    replyKB: kb,
    deltas: Math.floor(reply.length / DELTA_CHARS),
    totalMs,
    blocksTotalMs,
    slowestRenderMs: Number(slowest.toFixed(1)),
  };
});
console.table(rows);
if (process.env.BENCH_OUT) writeFileSync(process.env.BENCH_OUT, JSON.stringify(rows));
