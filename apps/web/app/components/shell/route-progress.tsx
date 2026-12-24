import { useNavigation } from 'react-router';

/** A slim loading indicator while the next route loads. */
export function RouteProgress() {
  const navigation = useNavigation();
  const loading = navigation.state !== 'idle';

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-[var(--safe-top)] z-[60] h-[2px] overflow-hidden"
    >
      {loading ? <div className="route-bar h-full w-1/3" /> : null}
    </div>
  );
}
