// The single source of truth for capability domains and the scopes built from them.
// A tool's `scopes` are always `${capability}:${action}` — narrowing to this template
// type (rather than `string[]`) turns a typo'd scope into a compile error instead of a
// tool that silently drops out of chat-tool routing at runtime.
export const CAPABILITIES = [
  'career',
  'collections',
  'finance',
  'health',
  'media',
  'memory',
  'notes',
  'people',
  'places',
  'possessions',
  'social',
  'tags',
  'task',
  'travel',
] as const;

export type Capability = (typeof CAPABILITIES)[number];
