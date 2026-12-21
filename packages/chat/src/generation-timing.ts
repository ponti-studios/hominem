export const GENERATION_TIMING = {
  providerIdleMs: 10_000,
  usageTrailerGraceMs: 500,
  effectMs: {
    persist: 15_000,
    executeTool: 60_000,
    previewTool: 15_000,
    saveGeneration: 15_000,
  },
  heartbeatMs: 15_000,
  // How often a streaming reply looks for a cancel. Reading it per chunk costs a query each time.
  cancelPollMs: 250,
  get clientIdleMs() {
    return GENERATION_TIMING.heartbeatMs * 2 + 5_000;
  },
} as const;
