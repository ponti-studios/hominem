import { PlayIcon, StopIcon } from '../primitives/icons';

/** The play button's glyph: stop while the sample plays, play otherwise. */
export function PreviewGlyph({ previewing, color }: { previewing: boolean; color: string }) {
  if (!previewing) return <PlayIcon size={18} color={color} />;
  return <StopIcon size={18} color={color} />;
}
