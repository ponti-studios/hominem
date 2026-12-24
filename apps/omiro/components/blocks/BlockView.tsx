import { parseBlock, type Block } from '@hominem/chat';
import { Text } from 'react-native';

import { useStyles } from '~/components/theme';

import { ChartBlockView } from './ChartBlockView';
import { ListBlockView } from './ListBlockView';
import { StatsBlockView } from './StatsBlockView';
import { TimelineBlockView } from './TimelineBlockView';

type DrawableBlock = Exclude<Block, { type: 'capture' }>;

// Adding a type to the catalog fails typecheck here until it can be drawn.
function renderBlock(block: DrawableBlock): React.ReactNode {
  switch (block.type) {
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
  const styles = useStyles((theme) => ({
    fallback: { ...theme.textVariants.body, color: theme.colors.foreground },
  }));
  const parsed = parseBlock(input);

  if (parsed.status === 'invalid') {
    return null;
  }
  if (parsed.status === 'fallback') {
    return (
      <Text style={styles.fallback} testID="block-fallback">
        {parsed.fallback}
      </Text>
    );
  }
  // Capture proposals are reviewed on the web; the phone reads the server fallback until it
  // has its own review flow.
  if (parsed.block.type === 'capture') {
    return (
      <Text style={styles.fallback} testID="block-fallback">
        {parsed.block.fallback}
      </Text>
    );
  }
  return renderBlock(parsed.block);
}
