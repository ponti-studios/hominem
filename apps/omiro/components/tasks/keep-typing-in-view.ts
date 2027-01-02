import type { ScrollViewInstance } from 'react-native';

interface LayoutEvent {
  nativeEvent: { layout: { height: number; y: number } };
}

/**
 * The sheet shrinks when the keyboard opens, which would leave a field near its end out of sight.
 * Fields sit last in their block, so the end of the block being typed in is kept in view.
 */
export function createTypingView() {
  const bottoms = new Map<string, number>();
  let scroll: ScrollViewInstance | null = null;
  let viewport = 0;
  let typingIn: string | null = null;

  function reveal() {
    const bottom = typingIn === null ? undefined : bottoms.get(typingIn);
    if (bottom !== undefined) {
      scroll?.scrollTo({ y: Math.max(0, bottom - viewport) });
    }
  }

  return {
    block: (key: string) => ({
      onBlur: () => {
        if (typingIn === key) {
          typingIn = null;
        }
      },
      onFocus: () => {
        typingIn = key;
        reveal();
      },
      onLayout: ({ nativeEvent: { layout } }: LayoutEvent) => {
        bottoms.set(key, layout.y + layout.height);
        reveal();
      },
    }),
    onLayout: ({ nativeEvent: { layout } }: LayoutEvent) => {
      viewport = layout.height;
      reveal();
    },
    setScroll: (view: ScrollViewInstance | null) => {
      scroll = view;
    },
  };
}
