import * as z from 'zod';

import { createSavedValue } from '~/services/storage/saved-value';

const webSearch = createSavedValue({
  key: 'thames_web_search_enabled',
  schema: z.boolean(),
  fallback: false,
});

/** Whether explicit web search is enabled. New installs start with search off. */
export const useWebSearchEnabled = webSearch.use;
export const setWebSearchEnabled = webSearch.set;
