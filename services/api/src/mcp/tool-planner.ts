import type { CapabilityDefinition } from '../application/capability';

export type ChatToolPlanStep = { tool: string; purpose: string; dependsOn: string[] };

export function describeCapability(
  definition: Pick<
    CapabilityDefinition,
    'description' | 'readOnly' | 'requiresConfirmation' | 'guidance'
  >,
): string {
  const guidance = definition.guidance;
  const dependencies = guidance?.dependencies?.length
    ? ` Prerequisites: ${guidance.dependencies
        .map((dependency) => `${dependency.tool} (${dependency.reason})`)
        .join('; ')}.`
    : '';
  const produces = guidance?.produces?.length ? ` Produces: ${guidance.produces.join(', ')}.` : '';
  return [
    definition.description,
    `Mode: ${definition.readOnly ? 'read-only' : 'write'}${definition.requiresConfirmation ? ', confirmation required' : ''}.`,
    guidance?.whenToUse ? `Use when: ${guidance.whenToUse}` : '',
    guidance?.whenNotToUse ? `Do not use when: ${guidance.whenNotToUse}` : '',
    dependencies,
    produces,
  ]
    .filter(Boolean)
    .join(' ');
}
