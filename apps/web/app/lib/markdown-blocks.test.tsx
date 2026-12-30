import { TextMessagePartProvider } from '@assistant-ui/react';
import { MarkdownTextPrimitive } from '@assistant-ui/react-markdown';
import { renderToStaticMarkup } from 'react-dom/server';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';
import { describe, expect, it } from 'vitest';

import { CodeHeader } from '~/components/chat/code-header';
import { MarkdownReply } from '~/components/chat/markdown-reply';

import { splitMarkdownBlocks } from './markdown-blocks';

const plugins = [remarkGfm];

function render(text: string): string {
  return renderToStaticMarkup(
    <TextMessagePartProvider text={text}>
      <MarkdownTextPrimitive
        containerComponent={({ children }) => <>{children}</>}
        remarkPlugins={plugins}
        smooth={false}
      />
    </TextMessagePartProvider>,
  ).replaceAll(/>\n+</g, '><');
}

const renderInBlocks = (text: string) => splitMarkdownBlocks(text).map(render).join('');

const replies = {
  prose: '# Title\n\nOne **bold** line.\nStill one.\n\nAnother.\n\n---\n\nSetext\n===\n',
  fences:
    'Before\n\n```ts\nconst a = 1;\n\nconst b = 2;\n```\n\nBetween\n\n~~~~\n```\n\nx\n~~~~\nAfter\n',
  inlineTicks: '``` not a fence ```\n\nNext\n\nLast\n',
  looseList: '- one\n\n- two\n\n  still two\n\n- three\n\nDone\n\n1. a\n\n2. b\n',
  fenceInList: '- item\n\n  ```\n  code\n\nout\n\n```\nfenced\n\nstill fenced\n```\n\ntail\n',
  indentedCode: 'Text\n\n    code\n\n    more code\n\nText\n',
  quotesAndTables: '> a\n\n> b\n\n| x | y |\n| - | - |\n| 1 | 2 |\n\nAfter the table\n',
  references: 'See [the docs][d].\n\nMore.\n\n[d]: https://example.com\n',
  footnotes: 'Claim.[^1]\n\nMore.\n\n[^1]: Source.\n',
  indentedFence: '  ```js\nconst a = 1;\n\nconst b = 2;\n  ```\n\nAfter\n',
  fenceOnItemLine: '- ```\n  a\n  ```\n\n```\nb\n\nc\n```\n',
  overIndentedTicks: '```\n    ```\n\nstill code\n```\n\nAfter\n',
  htmlInList: '- <!--\n\n`c\n',
  deepClosingTicks: '  ```\n    ```\n\nstill code\n  ```\n\nAfter\n',
  nestedReference: '- item\n\n    [d]: https://example.com\n\nSee [d].\n',
  quotedReference: '> [d]: https://example.com\n\nSee [d].\n',
  html: '<!-- a\n\nb -->\n\nafter\n',
};

describe('splitMarkdownBlocks', () => {
  it.each(Object.entries(replies))(
    'renders %s the same in blocks as whole, at every point of the stream',
    (_name, reply) => {
      for (let end = 1; end <= reply.length; end += 1) {
        const text = reply.slice(0, end);
        expect(renderInBlocks(text), JSON.stringify(text)).toBe(render(text));
      }
    },
  );

  it('keeps finished blocks unchanged as more arrives', () => {
    const before = splitMarkdownBlocks('First.\n\n```\ncode\n```\n\nSec');
    const after = splitMarkdownBlocks('First.\n\n```\ncode\n```\n\nSecond.\n\nThird');

    expect(before).toHaveLength(3);
    expect(after.slice(0, 2)).toEqual(before.slice(0, 2));
  });
});

describe('MarkdownReply', () => {
  it('produces the markup the reply had when it was rendered whole', () => {
    for (const reply of Object.values(replies)) {
      const whole = renderToStaticMarkup(
        <TextMessagePartProvider text={reply}>
          <MarkdownTextPrimitive
            className="chat-markdown"
            components={{ CodeHeader }}
            rehypePlugins={[rehypeHighlight]}
            remarkPlugins={plugins}
            smooth={false}
          />
        </TextMessagePartProvider>,
      ).replace(' data-status="complete"', '');
      const inBlocks = renderToStaticMarkup(
        <TextMessagePartProvider text={reply}>
          <MarkdownReply />
        </TextMessagePartProvider>,
      );
      expect(inBlocks.replaceAll(/>\n+</g, '><')).toBe(whole.replaceAll(/>\n+</g, '><'));
    }
  });
});
