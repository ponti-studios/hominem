import { z } from 'zod';

import { importReferenceRulebook } from '../../../../application/finance.rulings.service';
import { rulingRulebookImportInputSchema } from '../../../../schemas/finance.rulings.schema';
import { defineMcpSlice, defineMcpTool } from '../../../tool-registry';

export const financeRulingsSlice = defineMcpSlice({
  name: 'finance.rulings',
  tools: [
    defineMcpTool(
      {
        name: 'finance_rulings_import_reference_rulebook',
        title: 'Import finance reference rulebook',
        description:
          'Import a versioned finance rulebook for transaction category and tag suggestions.',
        inputSchema: rulingRulebookImportInputSchema,
        outputSchema: z.object({ id: z.string(), fingerprint: z.string() }),
        readOnly: false,
        scopes: ['finance:write'],
        resultCap: 1,
        guidance: {
          whenToUse:
            'Import a reviewed reference rulebook so transactions get category suggestions.',
          whenNotToUse: 'Do not use to update ledger transactions.',
        },
      },
      (userId, input) => importReferenceRulebook(userId, input),
    ),
  ],
});
