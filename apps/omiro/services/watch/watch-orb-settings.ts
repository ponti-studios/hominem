import * as z from 'zod';

import { createSavedValue } from '~/services/storage/saved-value';

// The Watch shows this orb for about a second while it asks the iPhone what is happening.
const colors = createSavedValue({
  key: 'thames_watch_checking_style',
  schema: z.enum(['blue', 'rainbow']),
  fallback: 'blue',
});

/** The colours of the Watch's "checking iPhone" orb: blue, or the six flag stripes. */
export const useWatchOrbColors = colors.use;
export const getWatchOrbColors = colors.get;
export const setWatchOrbColors = colors.set;
