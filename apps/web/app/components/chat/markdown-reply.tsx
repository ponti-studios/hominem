import { TextMessagePartProvider, useMessagePartText } from '@assistant-ui/react';
import { MarkdownTextPrimitive } from '@assistant-ui/react-markdown';
import { memo, type ReactNode } from 'react';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';

import { CodeHeader } from '~/components/chat/code-header';
import { splitMarkdownBlocks } from '~/lib/markdown-blocks';

const remarkPlugins = [remarkGfm];
const rehypePlugins = [rehypeHighlight];
const components = { CodeHeader };

// Blocks sit directly in the reply's container, so its spacing rules apply between them.
const Unwrapped = ({ children }: { children?: ReactNode }) => children;

const MarkdownBlock = memo(({ text }: { text: string }) => (
  <TextMessagePartProvider text={text}>
    <MarkdownTextPrimitive
      components={components}
      containerComponent={Unwrapped}
      rehypePlugins={rehypePlugins}
      remarkPlugins={remarkPlugins}
      smooth={false}
    />
  </TextMessagePartProvider>
));
MarkdownBlock.displayName = 'MarkdownBlock';

/** An assistant reply's text. While it streams, only the block still being written re-renders. */
export function MarkdownReply() {
  const { text } = useMessagePartText();
  return (
    <div className="chat-markdown">
      {splitMarkdownBlocks(text).map((block, index) => (
        // Blocks only ever grow at the end, so their position identifies them.
        <MarkdownBlock key={index} text={block} />
      ))}
    </div>
  );
}
