import * as z from 'zod';

import { createSavedValue } from '~/services/storage/saved-value';

// Sound cues are saved. The file keeps the name it had when walk mode shared it, so a saved choice
// survives the removal of walk mode.
const cues = createSavedValue({
  key: 'thames_cues_enabled',
  schema: z.boolean(),
  fallback: true,
});
/** Whether status sounds are on. Waits for the saved choice to load first. */
export const areCuesEnabled = cues.get;
export const setCuesEnabled = cues.set;
export const useCuesEnabled = cues.use;
