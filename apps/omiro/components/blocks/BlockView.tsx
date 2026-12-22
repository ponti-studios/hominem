import { parseBlock, type Block } from '@hominem/chat';
import { Text } from 'react-native';

import { useStyles } from '~/components/theme';

import { ListBlockView } from './ListBlockView';

// One entry per block type: adding a type to the catalog fails typecheck until it can be drawn.
const renderers: {
  [Type in Block['type']]: (block: Extract<Block, { type: Type }>) => React.ReactNode;
} = {
  list: (block) => <ListBlockView block={block} />,
};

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
  return renderers[parsed.block.type](parsed.block);
}
