import { parseBlock, type Block } from '@hominem/chat';

import { AppText } from '~/components/ui/app-text';

import { CaptureBlockView } from './CaptureBlockView';
import { ChartBlockView } from './ChartBlockView';
import { ListBlockView } from './ListBlockView';
import { StatsBlockView } from './StatsBlockView';
import { TimelineBlockView } from './TimelineBlockView';

// Adding a type to the catalog fails typecheck here until it can be drawn.
function renderBlock(block: Block): React.ReactNode {
  switch (block.type) {
    case 'capture':
      return <CaptureBlockView block={block} key={block.id} />;
    case 'chart':
      return <ChartBlockView block={block} />;
    case 'list':
      return <ListBlockView block={block} />;
    case 'stats':
      return <StatsBlockView block={block} />;
    case 'timeline':
      return <TimelineBlockView block={block} />;
    default: {
      const unknown: never = block;
      return unknown;
    }
  }
}

/** Draws one block from untrusted JSON. */
export function BlockView({ input }: { input: unknown }) {
  const parsed = parseBlock(input);

  if (parsed.status === 'invalid') {
    return null;
  }
  if (parsed.status === 'fallback') {
    return (
      <AppText variant="body" testID="block-fallback">
        {parsed.fallback}
      </AppText>
    );
  }
  return renderBlock(parsed.block);
}
