export type ReasoningConfig = { effort: 'none' | 'minimal' | 'low' } | undefined;

export type ModelCapabilityProfile = {
  structuredPlanning: boolean;
  reasoning: ReasoningConfig;
};

export function getModelCapabilityProfile(model: string): ModelCapabilityProfile {
  if (model === 'openai/gpt-5-mini') {
    return { structuredPlanning: true, reasoning: { effort: 'minimal' } };
  }
  if (model === 'z-ai/glm-5.3-flash') {
    return { structuredPlanning: true, reasoning: { effort: 'low' } };
  }
  // These refuse a request with reasoning turned off.
  if (model.startsWith('meta/muse-glimmer') || model.startsWith('meta/muse-ember')) {
    return { structuredPlanning: true, reasoning: { effort: 'low' } };
  }
  if (model.startsWith('meta/muse-spark-1.3')) {
    return { structuredPlanning: false, reasoning: undefined };
  }
  return { structuredPlanning: true, reasoning: { effort: 'none' } };
}
