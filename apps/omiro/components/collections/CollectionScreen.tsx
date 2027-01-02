import { Stack, useRouter } from 'expo-router';
import { useMemo, useRef } from 'react';
import { Alert, Pressable, View } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { EmptyState } from '~/components/ui/EmptyState';
import { GroupedList } from '~/components/ui/grouped-list';
import AppIcon from '~/components/ui/icon';
import { Column, Row } from '~/components/ui/layout';
import { PressableRow } from '~/components/ui/pressable-row';
import { confirmRemoval } from '~/components/ui/prompts';
import { HeaderAction, ScreenStatus } from '~/components/ui/screen-kit';
import { useCollection, useSetCollectionItem } from '~/services/collections/use-collections';
import { getCollectionAddRoute, getCollectionDetailsRoute } from '~/services/navigation/routes';

import { kindOf, routeOf, type CollectionItem } from './collection-model';

const keyOf = (item: CollectionItem) => item.id;

function ItemRow({
  item,
  onOpen,
  onRemove,
}: {
  item: CollectionItem;
  onOpen: (() => void) | undefined;
  onRemove: (() => void) | undefined;
}) {
  const { mutedForeground, tertiary } = useAppTheme().colors;
  const swipe = useRef<SwipeableMethods>(null);
  const styles = useStyles((theme) => ({
    row: { backgroundColor: theme.colors.card },
    tile: {
      alignItems: 'center',
      backgroundColor: theme.colors.secondary,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.sm,
      height: 30,
      justifyContent: 'center',
      width: 30,
    },
    remove: {
      alignItems: 'center',
      backgroundColor: theme.colors.destructive,
      justifyContent: 'center',
      width: 88,
    },
  }));
  const kind = kindOf(item);
  const title = item.entityName ?? kind.label;
  const subtitle = [item.entityName ? kind.label : null, item.note].filter(Boolean).join(' · ');
  const row = (
    <View style={styles.row}>
      <PressableRow
        // VoiceOver cannot swipe a row, so removing is offered as an action on it.
        accessibilityActions={onRemove ? [{ label: 'Remove', name: 'remove' }] : undefined}
        accessibilityLabel={[title, subtitle].filter(Boolean).join(', ')}
        accessibilityRole={onOpen ? 'button' : 'text'}
        align="center"
        gap={12}
        minHeight={56}
        onAccessibilityAction={onRemove}
        onPress={onOpen}
        paddingHorizontal={14}
        paddingVertical={8}
        row
        testID={`collection-item-${item.entityId}`}
      >
        <View style={styles.tile}>
          <AppIcon name={kind.icon} size={16} tintColor={mutedForeground} />
        </View>
        <Column fill gap={1} minWidth={0}>
          <AppText numberOfLines={1} tone={item.entityName ? 'foreground' : 'mutedForeground'}>
            {title}
          </AppText>
          {subtitle ? (
            <AppText numberOfLines={1} tone="mutedForeground" variant="footnote">
              {subtitle}
            </AppText>
          ) : null}
        </Column>
        {onOpen ? <AppIcon name="chevron.right" size={13} tintColor={tertiary} /> : null}
      </PressableRow>
    </View>
  );
  if (!onRemove) {
    return row;
  }
  return (
    <ReanimatedSwipeable
      friction={2}
      overshootRight={false}
      ref={swipe}
      renderRightActions={() => (
        <Pressable
          accessibilityLabel={`Remove ${title}`}
          accessibilityRole="button"
          onPress={() => {
            swipe.current?.close();
            onRemove();
          }}
          style={styles.remove}
          testID={`collection-item-remove-${item.entityId}`}
        >
          <AppText tone="destructiveForeground" variant="chip">
            Remove
          </AppText>
        </Pressable>
      )}
      rightThreshold={40}
    >
      {row}
    </ReanimatedSwipeable>
  );
}

/** What is in a collection. Who it is shared with and how it is set up sit behind the header. */
export function CollectionScreen({ id }: { id: string }) {
  const router = useRouter();
  const { data, isError, isPending, refetch } = useCollection(id);
  const setItem = useSetCollectionItem();
  const collection = data?.collection;
  const canEdit = data?.viewerRole === 'owner' || data?.viewerRole === 'editor';
  const items = data?.items;
  const sections = useMemo(() => [{ data: items ?? [], key: 'items' }], [items]);
  const add = () => router.push(getCollectionAddRoute(id));
  function remove(item: CollectionItem) {
    confirmRemoval(`Remove ${item.entityName ?? 'this item'}?`, () =>
      setItem.mutate(
        {
          collectionId: id,
          entityId: item.entityId,
          entityType: item.entityType,
          included: false,
        },
        { onError: () => Alert.alert('Couldn’t remove it') },
      ),
    );
  }

  if (!collection) {
    return (
      <>
        <Stack.Screen options={{ title: '' }} />
        {isPending || isError ? (
          <ScreenStatus error={isError} onRetry={refetch} title="Collection unavailable" />
        ) : (
          <EmptyState icon="square.stack" title="Collection not found" />
        )}
      </>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: collection.name,
          headerRight: () => (
            <Row align="center" gap={6}>
              {canEdit ? (
                <HeaderAction label="Add items" onPress={add} testID="collection-add" />
              ) : null}
              <HeaderAction
                icon="ellipsis.circle"
                label="Details"
                onPress={() => router.push(getCollectionDetailsRoute(id))}
                testID="collection-details"
              />
            </Row>
          ),
        }}
      />
      <GroupedList
        empty=<EmptyState
          action={canEdit ? { label: 'Add items', onPress: add } : undefined}
          icon="square.stack"
          title="Nothing here yet"
        />
        header={
          collection.description ? (
            <AppText
              paddingBottom={14}
              paddingHorizontal={6}
              testID="collection-description"
              tone="mutedForeground"
              variant="subhead"
            >
              {collection.description}
            </AppText>
          ) : undefined
        }
        keyOf={keyOf}
        onRefresh={refetch}
        renderRow={(item) => {
          const route = routeOf(item);
          return (
            <ItemRow
              item={item}
              onOpen={route ? () => router.push(route) : undefined}
              onRemove={canEdit ? () => remove(item) : undefined}
            />
          );
        }}
        sections={sections}
        testID="collection-screen"
      />
    </>
  );
}
