import { View } from 'react-native';

import { EmptyState } from '~/components/ui/EmptyState';
import t from '~/translations';

export function StreamSearchEmpty({ query }: { query: string }) {
  return (
    <View style={{ paddingTop: 48 }} testID="stream-search-empty">
      <EmptyState
        description={t.stream.search.emptyDescription}
        icon="magnifyingglass"
        title={t.stream.search.emptyTitle(query)}
      />
    </View>
  );
}
